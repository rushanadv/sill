import {FlightLights} from './aircraft'
import {Satellites} from "./satellites"
import * as THREE from 'three'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import gsap from 'gsap'
import { altAz, compass, dirFrom, eqToScene, moonEq, moonLit, moonPhase, sunEq, lst } from '@/lib/astro'
import type { Conditions, Mode, Place, ShowerNow, SkyPayload, View } from '@/lib/types'
import { Garden, LANTERNS, radial } from './garden'
import { FIRE } from './life'
import type { Pass } from '@/lib/station'
import { Globe } from './globe'
import type { Lens } from '@/lib/live/types'
import { Interior, ROOM_FOV } from './interior'
import { Meteors } from './meteors'
import { noiseTexture } from './noise'
import { Precip } from './precip'
import { SKY_BASE, SKY_UNIFORMS, SKY_VOLUME } from './sky.glsl'
import { Stars } from './stars'
import { Friends, alongBulbs } from './friends'
import { rng } from './noise'
import { timeNow } from '@/lib/clock'
import type { Person } from '@/lib/together/protocol'

const V3 = THREE.Vector3
const { clamp, lerp, smoothstep: ss } = THREE.MathUtils
type RGB = [number, number, number]
// sun altitude -> zenith, mid sky, horizon, glow around the sun (linear light)
const STOPS: [number, RGB, RGB, RGB, RGB][] = [
  [-18, [0.0030, 0.0068, 0.0170], [0.0056, 0.0135, 0.0300], [0.0125, 0.0270, 0.0460], [0, 0, 0]],
  [-12, [0.0046, 0.0110, 0.0330], [0.0100, 0.0250, 0.0620], [0.0320, 0.0560, 0.0930], [0.10, 0.055, 0.045]],
  [-6, [0.0120, 0.0340, 0.1000], [0.0380, 0.0800, 0.1850], [0.1900, 0.1800, 0.2350], [0.72, 0.29, 0.12]],
  [-1, [0.0350, 0.0900, 0.2400], [0.1350, 0.2050, 0.3700], [0.5200, 0.3800, 0.3300], [1.35, 0.52, 0.17]],
  [6, [0.0560, 0.1500, 0.3700], [0.2500, 0.3300, 0.4900], [0.9000, 0.5600, 0.3000], [1.45, 0.60, 0.14]],
  [12, [0.0580, 0.1700, 0.4400], [0.2300, 0.3700, 0.6000], [0.7800, 0.6200, 0.4400], [1.15, 0.56, 0.17]],
  [22, [0.0600, 0.1950, 0.5300], [0.1800, 0.4000, 0.7600], [0.5400, 0.7000, 0.8600], [0.42, 0.38, 0.30]],
]
function palette(alt: number) {
  let i = 0
  while (i < STOPS.length - 2 && alt > STOPS[i + 1][0]) i++
  const a = STOPS[i], b = STOPS[i + 1], t = clamp((alt - a[0]) / (b[0] - a[0]), 0, 1)
  return [1, 2, 3, 4].map((k) => (a[k] as RGB).map((v, j) => lerp(v, (b[k] as RGB)[j], t)) as RGB)
}

const QUAD_V = /* glsl */ `varying vec3 vD; varying vec2 vUv; void main(){ vUv=position.xy*0.5+0.5; vec3 v=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.0); vD=transpose(mat3(viewMatrix))*v; gl_Position=vec4(position.xy,0.0,1.0);} `
const DITHER = /* glsl */ `float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }`
const quadGeo = new THREE.PlaneGeometry(2, 2)

/** Fetches a gzipped file and unpacks it, exact to the byte. */
export async function bytes(url: string) {
  const r = await fetch(url)
  if (!r.ok || !r.body) throw new Error(`${url} answered ${r.status}`)
  return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
export interface EnterOptions { place: Place; now: Conditions; time: number; mode: Mode; view: View; shower: ShowerNow | null; meteorRate: number }
export interface EngineInfo { facing: string; facingAz: number; moonUp: boolean; meteorSpeedup: number }
const placeKey = (o: EnterOptions) => `${o.place.lat.toFixed(2)},${o.place.lon.toFixed(2)}`
type State = Omit<Conditions, 'time' | 'windDir'> & { time: number }

export class Engine {
  radioPlaying=false
  realWindow = false
  renderer: THREE.WebGLRenderer
  globe!: Globe
  // the page may choose a mode before the globe has been built
  private lens: Lens = 'sky'
  garden!: Garden
  interior!: Interior
  meteors = new Meteors()
  stars!: Stars
  precip!: Precip
  scene: 'globe' | 'sky' = 'globe'
  view: View = 'garden'
  ready = false
  reduced = false
  labels = new Map<string, { el: HTMLElement; lat: number; lon: number }>()
  onQuality?: (s: number) => void

  private S: Record<string, THREE.IUniform>
  flights = new FlightLights()
  satellites = new Satellites()
  private skyScene = new THREE.Scene()
  private envScene = new THREE.Scene()
  private volScene = new THREE.Scene()
  private fsScene = new THREE.Scene()
  private fsMesh!: THREE.Mesh
  private cam = new THREE.PerspectiveCamera(60, 1, 0.08, 6000)
  private envCam = new THREE.PerspectiveCamera(84, 1.5, 1, 6000)
  private volMat!: THREE.ShaderMaterial
  private finalMat!: THREE.ShaderMaterial
  private rt!: THREE.WebGLRenderTarget
  private rtIn!: THREE.WebGLRenderTarget
  private rtVol: THREE.WebGLRenderTarget[] = []
  private rtEnv = new THREE.WebGLRenderTarget(640, 420, { type: THREE.HalfFloatType, generateMipmaps: false })
  private bloom!: UnrealBloomPass
  private outTex = { value: null as THREE.Texture | null }
  private volTex = { value: null as THREE.Texture | null }
  private prevVP = new THREE.Matrix4()
  private raf = 0
  private last = 0
  private time = 40
  private frame = 0
  private w = 1; private h = 1; private dpr = 1
  private q = 1
  private slow = 0; private fast = 0; private ema = 16
  private cur!: State
  private target!: State
  private place!: Place
  private mode: Mode = 'aurora'
  private facing = 0
  private shower: ShowerNow | null = null
  private meteorClock = 3
  private meteorRate = 0
  private lampT = 1
  /** Where the Space Station is at a given moment, and the clock it is shown on. */
  private craft: { at: (ms: number) => { alt: number; az: number; lit: boolean }; t: number; from: number; rate: number } | null = null
  private craftDot = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial(), color: 0xfff1da, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true }))
  private baseFov = 60
  look = { yaw: 0, pitch: 0.24, tYaw: 0, tPitch: 0.24, px: 0, py: 0, tpx: 0, tpy: 0 }
  fx = { veil: 0, dark: 1, adapt: 1, viewMix: 0, tilt: 0 }
  /** On the first page the visitor stands behind the sill. Sitting down brings them up to it. */
  private standing = false
  private stood = ''
  private trip = 0
  private told: EngineInfo | null = null
  private glass = { back: 0, amount: 0, everywhere: 0, ink: 0 }
  private mats: THREE.Matrix3[] = []
  private dead = false

  constructor(private canvas: HTMLCanvasElement) {
    const options = { alpha: true, premultipliedAlpha: false, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false } as const
    const context = canvas.getContext('webgl2', options) as WebGL2RenderingContext | null
    if (!context) throw Error('WebGL unavailable')
    this.renderer = new THREE.WebGLRenderer({ canvas, context, ...options })
    this.renderer.autoClear = false
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    const v = () => ({ value: new V3() })
    this.S = {
      uNoise: { value: null }, uTime: { value: 0 }, uZen: v(), uMid: v(), uHor: v(), uGlow: v(), uSunDir: v(), uMoonDir: v(), uMoonPhase: { value: 0 }, uMoonLit: { value: 0 }, uMoonUp: { value: 0 },
      uNight: { value: 1 }, uAurora: { value: 0 }, uAuroraShift: { value: 2 }, uAuroraRed: { value: 0.3 }, uCloud: { value: 0 }, uStorm: { value: 0 }, uCloudLit: v(), uCloudDark: v(), uWind: { value: new THREE.Vector2() },
      uToGal: { value: new THREE.Matrix3() }, uStarGain: { value: 1 }, uTown: v(), uAmb: v(), uKeyDir: v(), uKeyCol: v(), uFog: v(), uFogK: { value: 0.0002 }, uSnow: { value: 0 },
      uLamps: { value: [...LANTERNS, FIRE].map((l) => new THREE.Vector4(...l)) }, uLampOn: { value: 1 }, uBreeze: { value: 0.2 }, uRain: { value: 0 }, uIce: { value: 0 }, uPx: { value: 1 }, uDrift: { value: new THREE.Vector2() }, uAlpine: { value: 1 }, uFire: { value: 1 }, uMist: { value: 0 }, uFlies: { value: 0 },
    }
  }

  /** At the window the globe is out of sight, so its pictures can arrive after the first look. */
  async load(onProgress: (p: number) => void, window = false) {
    const L = new THREE.TextureLoader()
    let n = 0
    const tick = <T,>(p: Promise<T>) => p.then((x) => { onProgress(++n / 5); return x })
    const picture = (url: string) => { if (!window) return tick(L.loadAsync(url)); const t = new THREE.Texture(); setTimeout(() => L.load(url, (x) => { t.image = x.image; t.needsUpdate = true }), 1200); return Promise.resolve(t) }
    const [day, night, topo, bin] = await Promise.all([
      picture('/tex/earth-day.webp'), picture('/tex/earth-night.webp'), picture('/tex/earth-topo.webp'),
      tick(fetch('/tex/stars.bin').then((r) => r.arrayBuffer())),
    ])
    if (this.dead) return
    const noise = noiseTexture()
    this.S.uNoise.value = noise
    this.globe = new Globe(noise, { day, night, topo }); this.globe.mode = this.mode; this.globe.lens = this.lens; this.globe.group.add(this.satellites.group)
    this.stars = new Stars(new Float32Array(bin))
    this.buildPost()
    const mobile = matchMedia('(pointer: coarse)').matches
    this.q = mobile ? 0.8 : 1
    onProgress(1)
    this.resize()
    this.ready = true
    this.last = performance.now()
    this.loop(this.last)
    // The heavier scene is built once the globe is on screen.
    setTimeout(() => { if (!this.dead) this.buildSky(mobile) }, 500)
    L.loadAsync('/api/clouds').then((t) => this.globe.setClouds(t)).catch(() => {})
    bytes('/tex/regions.bin').then((b) => { if (!this.dead) this.globe.setRegions(b) }).catch(() => {})
    bytes('/tex/borders.bin').then((b) => { if (!this.dead) this.globe.setBorders(new Int16Array(b.buffer, b.byteOffset, b.byteLength / 2)) }).catch(() => {})
  }

  private buildSky(mobile = false) {
    if (this.garden) return
    this.garden = new Garden(this.S, mobile ? 0.45 : 1)
    this.interior = new Interior(this.S, this.outTex)
    this.precip = new Precip(this.S, mobile ? 2600 : 6500, mobile ? 4500 : 11000)
    this.garden.near.add(this.precip.group)
    this.interior.resize(this.rt.width, this.rt.height, this.w / this.h)
  }

  private buildPost() {
    const back = new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({ uniforms: this.S, depthTest: false, depthWrite: false, vertexShader: QUAD_V, fragmentShader: `${SKY_UNIFORMS}${SKY_BASE} varying vec3 vD; void main(){ vec3 d=normalize(vD); gl_FragColor=vec4(skyBase(d)+milkyWay(d)+moon(d),1.0);} ` }))
    back.renderOrder = 0; back.frustumCulled = false
    this.meteors.group.children.forEach((c) => (c.renderOrder = 2))
    const over = new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({ uniforms: { uVol: this.volTex }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: QUAD_V, fragmentShader: `uniform sampler2D uVol; varying vec2 vUv; void main(){ gl_FragColor=texture(uVol,vUv);} ` }))
    over.renderOrder = 3; over.frustumCulled = false
    this.craftDot.renderOrder = 2; this.craftDot.visible = false
    this.skyScene.add(this.flights.sky,this.satellites.sky,back, this.meteors.group, this.craftDot, over)

    this.volMat = new THREE.ShaderMaterial({
      uniforms: { ...this.S, uPrev: { value: null }, uPrevVP: { value: new THREE.Matrix4() }, uFrame: { value: 0 }, uKeep: { value: 0 } }, depthTest: false, depthWrite: false, vertexShader: QUAD_V,
      fragmentShader: `${SKY_UNIFORMS}${SKY_VOLUME}${DITHER} uniform sampler2D uPrev; uniform mat4 uPrevVP; uniform float uFrame,uKeep; varying vec3 vD; varying vec2 vUv;
        void main(){ vec3 d=normalize(vD); float j=fract(ign(gl_FragCoord.xy)+uFrame*0.6180339); vec4 c=volume(d,j,STEPS); vec4 p=uPrevVP*vec4(d,0.0); vec2 q=p.xy/p.w*0.5+0.5; float ok=step(0.0,p.w)*step(0.0,q.x)*step(q.x,1.0)*step(0.0,q.y)*step(q.y,1.0); gl_FragColor=mix(c,texture(uPrev,q),ok*uKeep);} `,
      defines: { STEPS: 40 },
    })
    const vm = new THREE.Mesh(quadGeo, this.volMat); vm.frustumCulled = false; this.volScene.add(vm)

    const env = new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({ uniforms: this.S, depthTest: false, depthWrite: false, vertexShader: QUAD_V, fragmentShader: `${SKY_UNIFORMS}${SKY_BASE}${SKY_VOLUME}${DITHER} varying vec3 vD; void main(){ vec3 d=normalize(vD); vec4 v=volume(d,ign(gl_FragCoord.xy),16); gl_FragColor=vec4((skyBase(d)+moon(d)*0.8)*(1.0-v.a)+v.rgb,1.0);} ` }))
    env.frustumCulled = false; this.envScene.add(env)

    this.finalMat = new THREE.ShaderMaterial({
      uniforms: { uReal: {value: false}, uT: { value: null }, uExp: { value: 1 }, uTime: { value: 0 }, uVeil: { value: 0 }, uVeilCol: { value: new THREE.Color(0.42, 0.52, 0.64) }, uDark: { value: 1 }, uNoise: this.S.uNoise, uAsp: { value: 1 }, uDesat: { value: 0 } },
      depthTest: false, depthWrite: false, vertexShader: `varying vec2 vUv; void main(){ vUv=position.xy*0.5+0.5; gl_Position=vec4(position.xy,0.0,1.0);} `,
      fragmentShader: /* glsl */ `uniform bool uReal; uniform sampler2D uT,uNoise; uniform float uExp,uTime,uVeil,uDark,uAsp,uDesat; uniform vec3 uVeilCol; varying vec2 vUv;
        vec3 film(vec3 x){ x*=0.92; return clamp((x*(2.43*x+0.06))/(x*(2.30*x+0.62)+0.115),0.0,1.0); }
        void main(){ vec2 q=(vUv-0.5)*vec2(uAsp,1.0); float r=length(q);
          vec3 c=texture(uT,vUv).rgb;
          c*=uExp; c*=1.0-0.30*smoothstep(0.42,1.15,r);
          float l=dot(c,vec3(0.2,0.7,0.1)); c=mix(c,l*vec3(0.80,0.95,1.18),uDesat);
          if(uVeil>0.001){ float a=atan(q.y,q.x); float n=texture(uNoise,vec2(a*0.3183*0.5,0.24/(r+0.16)+uTime*0.20)).r*0.6+texture(uNoise,q*0.34/(0.25+uVeil)+uTime*0.03).g*0.5; float k=smoothstep(1.0-uVeil*1.35,1.42-uVeil*1.35,n+0.32*(1.0-r)); k=mix(k,smoothstep(0.0,1.0,uVeil),0.65); c=mix(c,uVeilCol*(0.55+0.7*n),k); }
          c=film(c); c=pow(c,vec3(1.0/2.2)); c=mix(c,c*c*(3.0-2.0*c),0.42);
          float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*91.0,vec2(12.9898,78.233)))*43758.5453)-0.5; c+=g*0.016;
          c*=uDark; gl_FragColor=vec4(c,uReal ? mix(texture(uT,vUv).a,1.0,max(uVeil,1.0-uDark)) : 1.0);} `,
    })
    this.fsMesh = new THREE.Mesh(quadGeo, this.finalMat); this.fsMesh.frustumCulled = false; this.fsScene.add(this.fsMesh)
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.72, 0.62)
    // Add bloom to RGB only. Preserve the glass opacity in the multisampled room target.
    Object.assign(this.bloom.blendMaterial, {
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    })
    this.bloom.renderToScreen = false
  }

  resize() {
    if (!this.finalMat) return
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight
    this.w = w; this.h = h
    this.dpr = Math.min(devicePixelRatio || 1, 1.6) * this.q
    const maxPx = 2600000, s = Math.min(1, Math.sqrt(maxPx / (w * h * this.dpr * this.dpr)))
    this.dpr *= s
    const W = Math.max(2, Math.round(w * this.dpr)), H = Math.max(2, Math.round(h * this.dpr))
    this.renderer.setPixelRatio(1); this.renderer.setSize(W, H, false)
    this.rt?.dispose(); this.rtIn?.dispose(); this.rtVol.forEach((r) => r.dispose())
    const o = { type: THREE.HalfFloatType, samples: 4 }
    this.rt = new THREE.WebGLRenderTarget(W, H, { ...o, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    this.rtIn = new THREE.WebGLRenderTarget(W, H, o)
    const k = 0.5 / Math.max(0.75, this.dpr) * 1.05, vw = Math.max(2, Math.round(W * k)), vh = Math.max(2, Math.round(H * k))
    this.rtVol = [0, 1].map(() => new THREE.WebGLRenderTarget(vw, vh, { type: THREE.HalfFloatType, depthBuffer: false }))
    this.volMat.uniforms.uKeep.value = 0
    this.bloom.setSize(W, H)
    const a = w / h
    this.finalMat.uniforms.uAsp.value = a
    this.cam.aspect = a
    this.baseFov = a < 0.8 ? 72 : 60
    this.globe.camera.aspect = a; this.globe.camera.updateProjectionMatrix()
    this.globe.layout = a > 1.05 ? { x: Math.min(0.92, a * 0.47), y: -0.16, dist: 4.7 } : { x: 0, y: 0.52, dist: a < 0.6 ? 8.2 : 6.4 }
    this.interior?.resize(W, H, a)
    this.S.uPx.value = H / 900
    if (this.stars) this.stars.u.uPx.value = Math.max(0.8, this.dpr)
  }

  setData(d: SkyPayload) { this.globe?.setData(d) }
  setMode(m: Mode, lens: Lens) { this.mode = m; this.lens = lens; if (this.globe) { this.globe.mode = m; this.globe.lens = lens } }
  zoomBy(f: number) { const g = this.globe; if (this.scene === 'globe') g.tZoom = clamp(g.tZoom * f, 1, 3.2) }
  get lampOn() { return this.lampT > 0 }
  setLamp(on: boolean) { this.lampT = on ? 1 : 0 }
  focus(p: { lat: number; lon: number }, zoom = 1) { this.globe.face(p.lat, p.lon); this.globe.tZoom = zoom }

  /** Decide which way to sit, then build that place. */
  prepare(o: EnterOptions): EngineInfo {
    this.buildSky()
    this.place = o.place; this.mode = o.mode; this.shower = o.shower
    const { lat, lon } = o.place
    const m = moonEq(o.time), mo = altAz(m.ra, m.dec, lat, lon, o.time), s = sunEq(o.time), su = altAz(s.ra, s.dec, lat, lon, o.time)
    let az = lat >= 0 ? 0 : 180
    if ((o.mode === 'meteors' || o.mode === 'stars') && o.shower) { const r = altAz(o.shower.ra, o.shower.dec, lat, lon, o.time); if (r.alt > 5) az = r.az + 12 }
    else if (o.mode !== 'aurora') { if (su.alt > -8 && su.alt < 16) az = su.az + 20; else if (su.alt >= 16) az = su.az + 165; else if (mo.alt > 4 && mo.alt < 48 && su.alt < -8) az = mo.az - 20 }
    this.facing = (az + 360) % 360
    const seed = Math.abs(Math.round(lat * 100) * 7919 + Math.round(lon * 100) * 104729) % 2147483647
    this.garden.build(seed || 1, o.place.relief, o.place.flora, o.now.temp < 6)
    this.S.uAlpine.value = clamp(Math.max((14 - o.now.temp) / 14, (Math.abs(lat) - 35) / 25), 0, 1)
    this.cur = { ...o.now, time: o.time }; this.target = { ...this.cur }
    this.meteorRate = o.meteorRate
    this.setView(o.view, true)
    this.interior.drops?.reset(o.now.rain)
    this.look.yaw = this.look.tYaw = 0
    this.look.pitch = this.look.tPitch = o.view === 'garden' ? (this.w < this.h ? 0.29 : 0.25) : 0
    this.applySky(true)
    this.meteorClock = 1.1
    this.stood = placeKey(o)
    return (this.told = { facing: compass(this.facing), facingAz: this.facing, moonUp: mo.alt > 0, meteorSpeedup: this.speedup() })
  }

  /** How many times faster than life meteors fall when the visitor came to see meteors. */
  speedup() { return this.mode === 'meteors' && this.meteorRate > 0.5 ? Math.max(1, Math.round(900 / this.meteorRate / 10) * 10) : 1 }

  setCraft(at: ((ms: number) => { alt: number; az: number; lit: boolean }) | null, t = timeNow(), rate = 1) {
    this.craft = at ? { at, t, from: performance.now(), rate } : null
    if (rate === 1 && this.chase) { this.chase = false; this.look.tYaw = Math.round(this.look.tYaw / (2 * Math.PI)) * 2 * Math.PI; this.look.tPitch = this.homePitch(this.view) }
  }
  /** The view turns with the Station until the visitor takes over by dragging. */
  private chase = false
  private homePitch(v: string) { return v === 'garden' ? (this.w < this.h ? 0.29 : 0.25) : 0 }
  private faceHome(v: string) { this.chase = false; this.look.tYaw = this.look.yaw = 0; this.look.pitch = this.look.tPitch = this.homePitch(v) }
  /** Turn towards a pass, so the Station crosses the middle of the view. */
  lookTo(p: Pass) { const d = ((p.az - this.facing + 540) % 360) - 180, l = this.look; if (this.view === 'garden') { l.tYaw = -(d * Math.PI) / 180; l.tPitch = clamp((p.alt * 0.62 * Math.PI) / 180, 0.22, 0.66); this.chase = true } }

  setConditions(c: Conditions, rate: number) { this.target = { ...c }; this.meteorRate = rate }

  /** Stand at the sill of a place. The room stays; only what is outside changes. */
  async stand(o: EnterOptions, name: string) {
    if (!this.ready) return
    const fx = this.fx, m = this.glass, still = this.reduced, here = this.scene === 'sky' && this.standing
    if (here && this.stood === placeKey(o)) { this.setConditions(o.now, o.meteorRate); this.setView(o.view); return }
    const turn = ++this.trip, family = await this.pen(name)
    if (turn !== this.trip) return
    const first = !this.stood
    this.standing = true
    gsap.killTweensOf([fx, m, this.globe])
    fx.tilt = 0; fx.adapt = 1
    if (still) await gsap.to(fx, { dark: 0, duration: first ? 0 : 0.3 })
    else if (first) fx.dark = 0
    else if (here && this.view === 'window') { await gsap.to(m, { amount: 1, everywhere: 1, ink: 0, duration: 0.95, ease: 'sine.inOut' }) }
    else await gsap.to(fx, { veil: 1, duration: 0.9, ease: 'power2.in' })
    if (turn !== this.trip) return
    this.prepare(o)
    this.scene = 'sky'
    m.back = 1; m.ink = 1; this.globe.dive = 0
    const inside = o.view === 'window'
    this.interior.breath?.dry()
    this.interior.write(name, family, still)
    if (still) { fx.veil = 0; m.amount = 0.9; m.everywhere = 0; fx.dark = 0; gsap.to(fx, { dark: 1, duration: 0.5 }); return }
    if (first) { fx.dark = 0; gsap.to(fx, { dark: 1, duration: 1.8, ease: 'sine.out' }) }
    m.amount = 1; m.everywhere = inside ? 1 : 0
    gsap.to(fx, { veil: 0, duration: 1.4, ease: 'power2.out' })
    gsap.to(m, { everywhere: 0, amount: 0.88, duration: 3.4, delay: first ? 1.5 : 1.0, ease: 'sine.inOut' })
  }
  /** Breathes on the glass as soon as another city is asked for, while its forecast is on the way. */
  breathe() {
    if (this.scene !== 'sky' || !this.standing || this.reduced || this.view !== 'window') return
    gsap.killTweensOf(this.glass)
    gsap.to(this.glass, { amount: 1, everywhere: 1, ink: 0, duration: 0.95, ease: 'sine.inOut' })
  }
  /** Leave the ground for the globe, looking up on the way. */
  async rise() {
    this.trip++
    if (!this.standing) return
    this.standing = false
    await this.leave()
  }
  /** Something else takes over the sky, so the glass is wiped clean. */
  away() {
    this.trip++; this.standing = false
    gsap.killTweensOf([this.fx, this.glass])
    Object.assign(this.glass, { back: 0, amount: 0, everywhere: 0, ink: 0 }); Object.assign(this.fx, { veil: 0, dark: 1, tilt: 0, adapt: 1 })
  }
  private async pen(name: string) {
    const family = getComputedStyle(document.body).getPropertyValue('--hand') || 'cursive'
    await Promise.race([document.fonts.load(`400 80px ${family}`, name).catch(() => {}), new Promise((f) => setTimeout(f, 2500))])
    return family
  }
  /** How much the visitor has wiped, so the page can stop suggesting it. */
  get wiped() { return this.interior?.breath?.wiped ?? 0 }
  /** Sit down at the sill, or get up again. */
  private seat(down: boolean) {
    const m = this.glass, d = this.reduced ? 0 : 2.2
    gsap.killTweensOf(m)
    gsap.to(m, { back: down ? 0 : 1, duration: d, ease: 'power3.inOut' })
    gsap.to(m, { amount: down ? 0 : 0.88, ink: down ? 0 : 1, everywhere: 0, duration: d * 0.8, ease: 'sine.inOut' })
  }

  async enter(o: EnterOptions): Promise<EngineInfo> {
    if (this.standing && this.scene === 'sky' && this.told && this.stood === placeKey(o)) {
      this.setView(o.view); this.setConditions(o.now, o.meteorRate); this.seat(true)
      await new Promise((f) => setTimeout(f, this.reduced ? 0 : 900))
      return this.told
    }
    this.trip++; this.standing = false; Object.assign(this.glass, { back: 0, amount: 0, everywhere: 0, ink: 0 })
    const g = this.globe, fx = this.fx
    g.focus = { lat: o.place.lat, lon: o.place.lon }; g.face(o.place.lat, o.place.lon)
    const quick = this.reduced
    gsap.killTweensOf([fx, g])
    if (quick) { await gsap.to(fx, { dark: 0, duration: 0.35 }) }
    else {
      gsap.to(g, { dive: 1, duration: 2.5, ease: 'power2.in' })
      await gsap.to(fx, { veil: 1, duration: 1.15, delay: 1.35, ease: 'power2.in' })
    }
    const info = this.prepare(o)
    this.scene = 'sky'
    if (quick) { fx.veil = 0; fx.adapt = 1; fx.tilt = 0; gsap.to(fx, { dark: 1, duration: 0.5 }) }
    else {
      fx.tilt = o.view === 'garden' ? 0.62 : 0.10; fx.adapt = o.now.sunAlt < -6 ? 0.30 : 1
      gsap.to(fx, { veil: 0, duration: 1.9, delay: 0.1, ease: 'power2.out' })
      gsap.to(fx, { tilt: 0, duration: 5.2, delay: 0.5, ease: 'power3.inOut' })
      // Eyes adapting to the dark
      gsap.to(fx, { adapt: 1, duration: 6.5, delay: 0.7, ease: 'sine.inOut' })
    }
    return info
  }

  async leave() {
    if (this.standing) { this.seat(false); return }
    const fx = this.fx, g = this.globe
    gsap.killTweensOf([fx, g])
    if (this.reduced) { await gsap.to(fx, { dark: 0, duration: 0.3 }); this.scene = 'globe'; g.dive = 0; fx.veil = 0; gsap.to(fx, { dark: 1, duration: 0.4 }); return }
    gsap.to(fx, { tilt: 0.7, duration: 1.3, ease: 'power2.in' })
    await gsap.to(fx, { veil: 1, duration: 1.0, delay: 0.25, ease: 'power2.in' })
    this.scene = 'globe'; g.dive = 1; fx.tilt = 0; fx.adapt = 1
    gsap.to(g, { dive: 0, duration: 2.4, ease: 'power3.out' })
    gsap.to(fx, { veil: 0, duration: 1.3, ease: 'power2.out' })
  }

  setView(v: View, instant = false) {
    if (instant || this.reduced) { this.view = v; this.faceHome(v); this.fx.dark = 1; return }
    if (v === this.view) return
    gsap.killTweensOf(this.fx, 'dark')
    gsap.timeline()
      .to(this.fx, { dark: 0, duration: 0.42, ease: 'power2.in' })
      .add(() => { this.view = v; this.faceHome(v); this.volMat.uniforms.uKeep.value = 0; if (v === 'window') this.interior.drops?.reset(this.cur.rain) })
      .to(this.fx, { dark: 1, duration: 0.9, ease: 'power2.out' }, '+=0.08')
  }

  drag(dx: number, dy: number) {
    if (this.scene === 'sky' && this.standing && this.glass.back > 0.5 && this.view === 'window') return
    if (this.scene === 'globe') { const k = 0.0042 / Math.pow(this.globe.zoom, 0.8); this.globe.tYaw += dx * k; this.globe.tPitch = clamp(this.globe.tPitch + dy * k, -1.45, 1.45); return }
    const k = (this.view === 'garden' ? 0.0021 : 0.0007), l = this.look
    this.chase = false
    l.tYaw += dx * k; l.tPitch += dy * k
    if (this.view === 'garden') l.tPitch = clamp(l.tPitch, -0.18, 1.35)
    else { l.tYaw = clamp(l.tYaw, -0.20, 0.20); l.tPitch = clamp(l.tPitch, -0.10, 0.12) }
  }
  pointer(x: number, y: number) {
    this.look.tpx = x; this.look.tpy = y
    if (this.scene === 'sky' && this.view === 'window' && this.glass.amount > 0.3) this.interior.touch(x, y)
  }

  private applySky(snap = false) {
    const S = this.S, c = this.cur, { lat, lon } = this.place
    const night = 1 - ss(c.sunAlt, -13, -5), day = ss(c.sunAlt, -6, 14)
    const [zen, mid, hor, glow] = palette(c.sunAlt)
    const sE = sunEq(c.time), sA = altAz(sE.ra, sE.dec, lat, lon, c.time), mE = moonEq(c.time), mA = altAz(mE.ra, mE.dec, lat, lon, c.time)
    const sd = dirFrom(sA.alt, sA.az, this.facing), md = dirFrom(mA.alt, mA.az, this.facing)
    S.uSunDir.value.set(...sd); S.uMoonDir.value.set(...md)
    S.uMoonPhase.value = moonPhase(c.time)
    const lit = moonLit(c.time), up = ss(mA.alt, -1.5, 5) * (1 - ss(c.sunAlt, -9, 4) * 0.80)
    S.uMoonLit.value = lit; S.uMoonUp.value = up; S.uNight.value = night
    const storm = clamp(c.rain / 5 + c.snow / 2.2, 0, 1), over = ss(c.cloud, 0.6, 1)
    const moonK = lit * up * ss(mA.alt, 0, 30) * night
    // moonlight lifts the whole sky toward blue
    const lift = (v: RGB, k: number): RGB => [v[0] + 0.0014 * moonK * k, v[1] + 0.0042 * moonK * k, v[2] + 0.0105 * moonK * k]
    const Z = lift(zen, 1), M = lift(mid, 1.15), H = lift(hor, 1.3), dim = 1 - 0.35 * storm * day
    S.uZen.value.set(...Z).multiplyScalar(dim); S.uMid.value.set(...M).multiplyScalar(dim); S.uHor.value.set(...H).multiplyScalar(dim)
    S.uGlow.value.set(...glow).multiplyScalar(1 - 0.75 * over)
    const A = c.aurora > 0.4 ? Math.pow(clamp(c.aurora / 62, 0, 1.15), 0.52) * night : 0
    S.uAurora.value = A * (1 - 0.18 * moonK); S.uAuroraShift.value = clamp(c.auroraOffset * 1.11, 1.35, 6.2); S.uAuroraRed.value = clamp((c.aurora - 15) / 50, 0.08, 1)
    S.uCloud.value = Math.max(c.cloud, c.rain > 0.05 ? 0.93 : 0, c.snow > 0.02 ? 0.88 : 0); S.uStorm.value = storm
    const cl = S.uCloudLit.value as THREE.Vector3, cd = S.uCloudDark.value as THREE.Vector3
    cl.set(lerp(0.011 + 0.085 * moonK, 0.80, day), lerp(0.018 + 0.105 * moonK, 0.83, day), lerp(0.030 + 0.140 * moonK, 0.88, day))
    cd.set(lerp(0.0045 + 0.012 * moonK, 0.27, day), lerp(0.0085 + 0.019 * moonK, 0.32, day), lerp(0.0165 + 0.033 * moonK, 0.39, day))
    const tw = ss(c.sunAlt, -14, -3) * (1 - ss(c.sunAlt, 2, 12))
    cl.add(new V3(glow[0] * 0.34 * (1 - 0.6 * over) + mid[0], glow[1] * 0.34 + mid[1], glow[2] * 0.4 + mid[2]).multiplyScalar(tw * 0.75 * (1 - 0.72 * over))); cd.add(new V3(...mid).multiplyScalar(tw * 0.55 * (1 - 0.35 * over)))
    cl.multiplyScalar((1 - 0.52 * storm) * (1 - 0.30 * over)); cd.multiplyScalar(1 - 0.46 * storm)
    // a full deck loses its colour and most of the moon
    const grey = (v: THREE.Vector3, k: number) => { const l = v.x * 0.25 + v.y * 0.6 + v.z * 0.15; v.lerp(new V3(l * 0.93, l, l * 1.10), k) }
    grey(cl, over * 0.80); grey(cd, over * 0.80); cl.multiplyScalar(1 - 0.42 * over * night)
    // Low cloud keeps a wet night blue, and fresh snow lights its underside. Neither is ever simply black.
    const white = clamp(Math.max(c.snowDepth * 5, c.snow > 0.02 ? 0.8 : 0), 0, 1), dusk = over * night
    cl.add(new V3(0.016 + 0.034 * white, 0.024 + 0.040 * white, 0.042 + 0.052 * white).multiplyScalar(dusk)); cd.add(new V3(0.006 + 0.016 * white, 0.0105 + 0.020 * white, 0.020 + 0.028 * white).multiplyScalar(dusk))
    S.uTown.value.set(lerp(0.050, 0.026, over), lerp(0.027, 0.019, over), lerp(0.012, 0.020, over)).multiplyScalar(night * (0.35 + 0.65 * over) * (Math.abs(lat) > 75 ? 0.3 : 1))
    S.uWind.value.set(0.010 + c.wind * 0.0006, 0.004 + c.wind * 0.0002)
    // key light: sun while it is up, then the moon
    const sunK = ss(c.sunAlt, -2, 9), open = 1 - 0.88 * over
    const key = S.uKeyCol.value as THREE.Vector3
    if (sunK > 0.01) { S.uKeyDir.value.set(sd[0], Math.max(sd[1], 0.08), sd[2]).normalize(); key.set(1.25, lerp(0.62, 1.12, ss(c.sunAlt, 0, 20)), lerp(0.28, 0.95, ss(c.sunAlt, 0, 24))).multiplyScalar(sunK * open * 1.1) }
    else { S.uKeyDir.value.set(md[0], Math.max(md[1], 0.12), md[2]).normalize(); key.set(0.088, 0.122, 0.185).multiplyScalar(moonK * (1 - 0.80 * over) * 1.25) }
    const f = this.meteors.flash * 0.16 * (1 - c.cloud); key.x += f * 0.7; key.y += f; key.z += f * 0.9
    const amb = S.uAmb.value as THREE.Vector3
    amb.set(...Z).multiplyScalar(0.55).add(new V3(...M).multiplyScalar(0.50)).add(new V3(...H).multiplyScalar(0.34)).add(cl.clone().multiplyScalar(0.30 * c.cloud))
    amb.multiplyScalar(lerp(1.05, 0.72, day)).add(new V3(0.0035, 0.0055, 0.0090).multiplyScalar(night))
    amb.add(new V3(0.010, 0.066, 0.034).multiplyScalar(A * (1 - 0.8 * over)))
    amb.add(new V3(0.010 + 0.016 * white, 0.015 + 0.020 * white, 0.025 + 0.027 * white).multiplyScalar(dusk))
    const fog = S.uFog.value as THREE.Vector3
    fog.copy(S.uHor.value).multiplyScalar(0.80).lerp(cl.clone().multiplyScalar(0.45).add(cd.clone().multiplyScalar(0.5)), over * 0.85).add(S.uTown.value.clone().multiplyScalar(0.35 * over)).add(new V3(0.003, 0.020, 0.011).multiplyScalar(A * (1 - over)))
    S.uFogK.value = 1 / 4600 + clamp(c.rain, 0, 12) * 0.00020 + clamp(c.snow, 0, 3) * 0.0019 + over * 0.00012
    S.uSnow.value = clamp(Math.max(ss(c.snowDepth, 0.0, 0.12), c.snow > 0.02 ? 0.60 + c.snow * 0.3 : 0), 0, 1)
    S.uFire.value = (1 - 0.86 * ss(c.rain, 0.1, 1.6)) * (this.mode === 'stars' || this.mode === 'meteors' ? 0.55 : 1) * (1 - 0.3 * day)
    S.uMist.value = clamp((1 - ss(c.wind, 5, 22)) * (0.9 - 0.82 * ss(c.sunAlt, 6, 18)) + (c.rain > 0.05 ? 0.25 : 0), 0.05, 1)
    S.uFlies.value = ss(c.temp, 10, 15) * (1 - ss(c.sunAlt, -4, 4)) * (1 - ss(c.rain, 0, 0.1)) * (1 - ss(c.wind, 14, 26))
    S.uIce.value = ss(-c.temp, 2.5, 8); S.uRain.value = clamp(c.rain / 6, 0, 1) * (1 - S.uIce.value) + (c.rain > 0.05 ? 0.12 : 0)
    S.uBreeze.value = clamp(c.wind / 45, 0.04, 1.1); S.uDrift.value.set(clamp(c.wind / 9, 0.1, 6), clamp(c.wind / 22, 0, 3))
    const em = eqToScene(lat, lon, c.time, this.facing), m3 = this.mats[0] ?? (this.mats[0] = new THREE.Matrix3())
    m3.set(...(em as [number, number, number, number, number, number, number, number, number])); this.stars.u.uMat.value = m3
    const gal = new THREE.Matrix3().set(-0.0548755604, -0.8734370902, -0.4838350155, 0.4941094279, -0.44482963, 0.7469822445, -0.867666149, -0.1980763734, 0.4559837762)
    S.uToGal.value.copy(gal).multiply(m3.clone().transpose())
    const lamp = S.uLampOn.value as number
    S.uStarGain.value = (1 - 0.45 * moonK) * (1.45 - 0.30 * lamp) * (this.mode === 'stars' || this.mode === 'meteors' ? 1.3 : 1)
    this.stars.u.uGain.value = night * (1.35 - 0.35 * lamp) * (1 - 0.22 * moonK); this.stars.u.uLimit.value = lerp(1.5, 6.4, night) - 0.9 * moonK + 0.3 * (1 - lamp); this.stars.u.uTwinkle.value = 1
    this.precip.set(c.rain, c.snow)
    // props use three's own lights
    const G = this.garden; G.hemi.color.setRGB(amb.x, amb.y, amb.z); G.hemi.groundColor.setRGB(amb.x * 0.4 + 0.2 * S.uSnow.value * amb.x, amb.y * 0.4, amb.z * 0.4); G.hemi.intensity = 3.1
    G.key.position.copy(S.uKeyDir.value).multiplyScalar(20); G.key.color.setRGB(key.x, key.y, key.z); G.key.intensity = 3.1
    G.snowCaps.forEach((o) => { o.visible = S.uSnow.value > 0.3 })
    if (snap) this.volMat.uniforms.uKeep.value = 0
    this.exposure = lerp(1.62, 0.92, day) * (1 - 0.0 * storm)
    this.night = night
  }
  private exposure = 1
  private night = 1

  private stepState(dt: number) {
    const k = 1 - Math.exp(-dt * 2.6), a = this.cur, b = this.target
    for (const key of ['temp', 'cloud', 'rain', 'snow', 'wind', 'snowDepth', 'aurora', 'auroraOffset', 'sunAlt'] as const) a[key] += (b[key] - a[key]) * k
    a.time += (b.time - a.time) * k
  }

  private loop = (now: number) => {
    if (this.dead) return
    this.raf = requestAnimationFrame(this.loop)
    const raw = now - this.last; this.last = now
    const dt = Math.min(raw / 1000, 0.05)
    if (document.hidden) return
    this.adaptQuality(raw)
    this.time += this.reduced ? 0 : dt
    this.frame++
    this.render(dt)
  }

  private adaptQuality(ms: number) {
    if (ms > 200) return
    this.ema += (ms - this.ema) * 0.04
    if (this.ema > 24) { this.slow++; this.fast = 0 } else { this.slow = Math.max(0, this.slow - 2) }
    if (this.slow > 70 && this.q > 0.5) { this.q *= 0.84; this.slow = 0; this.ema = 16; this.resize(); this.onQuality?.(this.q) }
  }

  private render(dt: number) {
    const R = this.renderer, fx = this.fx, U = this.finalMat.uniforms
    this.S.uTime.value = this.time; this.stars.u.uTime.value = this.time
    let src: THREE.WebGLRenderTarget
    if (this.scene === 'globe') {
      const g = this.globe
      g.update(dt, this.time, Math.max(0.8, this.dpr) * (this.h / 900))
      R.setRenderTarget(this.rt); R.setClearColor(0x010308, 1); R.clear()
      this.mats[1] ??= new THREE.Matrix3(); this.mats[2] ??= new THREE.Matrix3()
      // The real sky behind the planet, turning with it: right ascension and declination to where they stand over the ground
      const gm = (lst(Date.now(), 0) * Math.PI) / 180, cg = Math.cos(gm), sg = Math.sin(gm)
      this.mats[1].setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(g.group.quaternion)).multiply(this.mats[2].set(cg, sg, 0, 0, 0, 1, sg, -cg, 0))
      this.stars.u.uMat.value = this.mats[1]; this.stars.u.uGain.value = (1.3 + 1.2 * g.weights.sky + 4.2 * g.weights.stars) * (g.u.uIn.value as number); this.stars.u.uLimit.value = 6.4; this.stars.u.uTwinkle.value = 0
      this.skyOnly.add(this.stars.mesh); R.render(this.skyOnly, g.camera)
      R.render(g.scene, g.camera)
      src = this.rt
      U.uExp.value = 1.12; U.uVeilCol.value.setRGB(0.10, 0.17, 0.27); U.uDesat.value = 0
      const taken: { x: number; y: number }[] = []
      const order = [...this.labels.values()].sort((a, b) => Number(b.el.classList.contains('on')) - Number(a.el.classList.contains('on')))
      for (const { el, lat, lon } of order) {
        const p = g.project(lat, lon, this.w, this.h)
        el.classList.toggle('quiet', taken.some((t) => Math.abs(t.y - p.y) < 21 && p.x - t.x < 128 && p.x - t.x > -104))
        taken.push(p)
        el.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`
        el.style.opacity = String(p.vis * (1 - Math.min(1, g.dive * 4)))
        el.style.visibility = p.vis * (1 - g.dive * 4) < 0.05 ? 'hidden' : 'visible'
      }
    } else src = this.renderSky(dt)
    this.bloom.strength = this.scene === 'globe' ? 0.34 : this.view === 'window' ? 0.34 : 0.42
    U.uReal.value = src === this.rtIn && this.realWindow
    this.bloom.render(R, src, src, dt, false)
    U.uT.value = src.texture; U.uTime.value = this.time; U.uVeil.value = fx.veil; U.uDark.value = fx.dark
    R.setRenderTarget(null); R.render(this.fsScene, this.cam)
  }
  private skyOnly = new THREE.Scene()

  private renderSky(dt: number) {
    const R = this.renderer, S = this.S, fx = this.fx, L = this.look, inside = this.view === 'window'
    this.stepState(dt)
    S.uLampOn.value += (this.lampT * (0.96 + 0.04 * Math.sin(this.time * 7.7) * Math.sin(this.time * 3.1)) - S.uLampOn.value) * Math.min(1, dt * 3)
    this.applySky()
    // meteors at the true rate, unless the visitor came for the shower
    const perHour = this.meteorRate * this.speedup()
    if (this.shared !== null) this.sharedMeteors(perHour)
    else this.meteorClock -= dt * (perHour / 3600)
    if (this.shared === null && this.meteorClock <= 0) {
      if (perHour > 0.2) this.fireMeteor()
      this.meteorClock = -Math.log(1 - Math.random() * 0.9)
    }
    this.meteors.update(dt)
    const cr = this.craft, cd = this.craftDot
    cd.visible = false
    if (cr) {
      const s = cr.at(cr.t + (performance.now() - cr.from) * cr.rate)
      if (this.chase && !this.reduced && this.view === 'garden' && s.alt > 4) { const y = (-(s.az - this.facing) * Math.PI) / 180 - L.tYaw; L.tYaw += Math.atan2(Math.sin(y), Math.cos(y)); L.tPitch = clamp((s.alt * 0.86 * Math.PI) / 180, 0.2, 1.2) }
      const v = ss(s.alt, 2, 12) * (s.lit ? 1 : 0) * (1 - ss(this.cur.sunAlt, -7, -3))
      if (v > 0.01) { const d = dirFrom(s.alt, s.az, this.facing); cd.visible = true; cd.position.set(d[0], d[1], d[2]).multiplyScalar(500).add(this.cam.position); cd.scale.setScalar(15); cd.material.color.setRGB(3.4 * v, 3.1 * v, 2.6 * v) }
    }
    const e = 1 - Math.exp(-dt * (this.chase ? 1.8 : 6))
    L.yaw += (L.tYaw - L.yaw) * e; L.pitch += (L.tPitch - L.pitch) * e; L.px += (L.tpx - L.px) * e * 0.4; L.py += (L.tpy - L.py) * e * 0.4
    const br = Math.sin(this.time * 0.9) * 0.004
    const cam = this.cam
    const portrait = this.w < this.h
    if (inside) {
      cam.fov = ROOM_FOV; cam.position.set(L.px * 0.3, 3.0 + L.py * 0.08, 1.2); cam.rotation.set((portrait ? 0.23 : 0.205) + L.pitch + fx.tilt + L.py * 0.006, L.yaw - L.px * 0.012, 0, 'YXZ')
    } else {
      cam.fov = this.baseFov; cam.position.set(L.px * 0.10, 1.22 + br + L.py * 0.03, 0.1); cam.rotation.set(L.pitch + fx.tilt + L.py * 0.02, L.yaw - L.px * 0.035, 0, 'YXZ')
    }
    cam.updateProjectionMatrix(); cam.updateMatrixWorld()
    this.interior.radio.visible=this.garden.radio.visible=this.radioPlaying
    this.flights.frame(cam,this.facing,this.reduced)
    this.satellites.frame(cam,this.facing,dt,!inside&&this.cur.sunAlt < -6)
    const G = this.garden
    if (this.people.length && !this.friends.length) {
      this.friends = [new Friends(radial(), alongBulbs), new Friends(radial(), this.interior.hang)]
      for (const f of this.friends) f.set(this.people)
      G.near.add(this.friends[0].group)
      this.interior.scene.add(this.friends[1].group)
    }
    this.friends[0]?.frame(dt, this.time, S.uBreeze.value as number, this.reduced)
    if (inside) this.friends[1]?.frame(dt, this.time, 0, this.reduced)
    // lights
    const lamp = S.uLampOn.value as number
    G.warm.forEach((m, i) => m.color.setRGB(5.2, 2.6, 0.95).multiplyScalar(lamp * (i === 5 ? 0.62 : 1) + 0.004))
    G.glows.forEach((s, i) => { (s.material as THREE.SpriteMaterial).opacity = lamp * (i < 5 ? 0.50 : 0.42) })
    ;(S.uLamps.value as THREE.Vector4[])[5].w = FIRE[3] * (0.14 + 0.86 * (S.uFire.value as number)) * (1 + 0.10 * Math.sin(this.time * 11.3) * Math.sin(this.time * 4.1) + 0.07 * Math.sin(this.time * 17.9 + 1))
    G.points.forEach((p, i) => { p.intensity = lamp * [1.0, 1.5, 1.5, 3.0 * ((S.uLamps.value as THREE.Vector4[])[5].w / FIRE[3])][i] * (1 + 0.06 * Math.sin(this.time * 8 + i * 2)) })

    // sky volume with temporal reuse
    const a = this.rtVol[this.frame & 1], b = this.rtVol[(this.frame + 1) & 1], vu = this.volMat.uniforms
    vu.uPrev.value = b.texture; vu.uPrevVP.value.copy(this.prevVP); vu.uFrame.value = this.frame % 64
    R.setRenderTarget(a); R.render(this.volScene, cam)
    vu.uKeep.value = this.reduced ? 0.95 : 0.86
    const rot = new THREE.Matrix4().extractRotation(cam.matrixWorld).transpose()
    this.prevVP.multiplyMatrices(cam.projectionMatrix, rot)
    this.volTex.value = a.texture

    // what the pond sees
    if (this.frame % 2 === 0 || vu.uKeep.value === 0) {
      const ec = this.envCam; ec.position.set(0, 0.4, 0); ec.rotation.set(0.42, L.yaw, 0, 'YXZ'); ec.updateMatrixWorld()
      G.near.visible = false
      R.setRenderTarget(this.rtEnv); R.setClearColor(0, 1); R.clear(); R.render(this.envScene, ec); R.render(G.scene, ec)
      G.near.visible = true
      G.env.value = this.rtEnv.texture
      G.envVP.value.multiplyMatrices(ec.projectionMatrix, new THREE.Matrix4().extractRotation(ec.matrixWorld).transpose())
    }
    R.setRenderTarget(this.rt); R.setClearColor(0, 1); R.clear()
    this.stars.mesh.renderOrder = 1; this.skyScene.add(this.stars.mesh)
    R.render(this.skyScene, cam); R.render(G.scene, cam)
    const U = this.finalMat.uniforms
    U.uExp.value = this.exposure * fx.adapt; U.uDesat.value = 0.10 * this.night + 0.5 * (1 - fx.adapt)
    const h = S.uHor.value as THREE.Vector3; U.uVeilCol.value.setRGB(h.x * 1.6 + 0.03, h.y * 1.6 + 0.05, h.z * 1.6 + 0.08)
    if (!inside) return this.rt
    this.outTex.value = this.rt.texture
    const am = S.uAmb.value as THREE.Vector3, ky = S.uKeyCol.value as THREE.Vector3
    const sc = new THREE.Color(am.x + ky.x * 0.25, am.y + ky.y * 0.25, am.z + ky.z * 0.25), pow = Math.max(sc.r, sc.g, sc.b); sc.multiplyScalar(1 / Math.max(pow, 1e-4))
    const c = this.cur
    this.interior.real = this.realWindow
    this.interior.back = this.glass.back; Object.assign(this.interior.mist, { amount: this.glass.amount, everywhere: this.glass.everywhere, ink: this.glass.ink })
    this.interior.update(dt, this.time, { rain: c.rain, snow: c.snow, temp: c.temp, lamp, skyCol: sc, skyPow: pow, look: { x: L.px, y: L.py }, pitch: L.pitch + L.py * 0.006 + fx.tilt * 0.4, yaw: L.yaw - L.px * 0.012, fogged: clamp(ss(10 - c.temp, 0, 22) * 0.26 + (c.rain > 0.05 ? 0.34 : 0), 0, 0.62) })
    R.setRenderTarget(this.rtIn); R.setClearColor(0, 1); R.clear(); R.render(this.interior.scene, this.interior.camera)
    return this.rtIn
  }

  /** People sitting together see the same meteors: the moment decides them, not each screen's own dice. */
  private shared: number | null = null
  private slot = 0
  /** Lanterns outside, and the same ones hung from the window frame. */
  private friends: Friends[] = []
  private people: Person[] = []
  together(seed: number | null, people: Person[]) {
    this.shared = seed
    this.people = people
    for (const f of this.friends) f.set(people)
  }
  onLantern(seat: number, x: number, y: number) {
    const inside = this.view === 'window'
    return this.scene === 'sky' && !!this.friends[+inside]?.hit(seat, x, y, inside ? this.interior.camera : this.cam, this.w, this.h)
  }
  private sharedMeteors(perHour: number) {
    const slot = Math.floor(timeNow() / 250)
    // After a pause, the ones that were missed stay missed
    if (Math.abs(slot - this.slot) > 8) this.slot = slot
    while (this.slot < slot) {
      const dice = rng(((this.shared! ^ Math.imul(++this.slot % 0x7fffffff, 2654435761)) >>> 1) || 1)
      dice()
      if (perHour > 0.2 && dice() < 1 - Math.exp(-perHour / 14400)) this.fireMeteor(dice)
    }
  }

  fireMeteor(dice?: () => number) {
    const sh = this.shower
    let rad: THREE.Vector3 | null = null
    if (sh) {
      const r = altAz(sh.ra, sh.dec, this.place.lat, this.place.lon, this.cur.time)
      const share = (sh.zhr * Math.max(0, Math.sin((r.alt * Math.PI) / 180))) / (sh.zhr + 7)
      if (r.alt > 0 && (dice ?? Math.random)() < 0.35 + share) rad = new V3(...dirFrom(r.alt, r.az, this.facing))
    }
    this.meteors.fire(rad, sh?.speed ?? 35, dice ? new V3(0, 0, -1) : this.cam.getWorldDirection(new V3()), dice)
  }

  intro() {
    const g = this.globe
    if (this.reduced) { g.u.uIn.value = 1; return }
    gsap.fromTo(g.u.uIn, { value: 0 }, { value: 1, duration: 2.6, ease: 'sine.inOut' })
    g.yaw = g.tYaw - 1.5; g.pitch = g.tPitch - 0.35
  }

  dispose() { this.dead = true; cancelAnimationFrame(this.raf); this.interior?.drops?.dispose(); this.renderer.dispose() }
}
