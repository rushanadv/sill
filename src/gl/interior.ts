import {radioSet} from './radio'
import * as THREE from 'three'
import { Drops } from './drops'
import { Breath } from './breath'
import { radial } from './garden'
import { makeCat, type CatLight } from './cat'
import { makeNoise2, rng } from './noise'

type U = Record<string, THREE.IUniform>
export const ROOM_FOV = 46
const DIST = 2.05, WH = 1.37, WY = 0.115

function woodTex() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256
  const x = c.getContext('2d')!, n = makeNoise2(3), d = x.createImageData(1024, 256)
  for (let j = 0; j < 256; j++) for (let i = 0; i < 1024; i++) {
    const g = Math.sin((j * 0.16 + n(i * 0.006, j * 0.03) * 7) * 1.7) * 0.5 + 0.5, f = n(i * 0.02, j * 0.9) * 0.5 + 0.5, v = 0.55 + g * 0.22 + f * 0.25
    const o = (j * 1024 + i) * 4; d.data[o] = 150 * v; d.data[o + 1] = 112 * v; d.data[o + 2] = 78 * v; d.data[o + 3] = 255
  }
  x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t
}

export class Interior {
  radio=radioSet()
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(ROOM_FOV, 1, 0.05, 30)
  drops: Drops | null = null
  breath: Breath | null = null
  /** What is written on the glass, so that it can be written again when the window changes size. */
  private said: { name: string; family: string } | null = null
  /** Standing a little way back from the sill leaves room for words around the window. */
  back = 0
  mist = { amount: 0, everywhere: 0, ink: 0 }
  sky = new THREE.DirectionalLight(0x88aaff, 1)
  hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1)
  candle = new THREE.PointLight(0xffb274, 1, 6, 1.6)
  lamp = new THREE.PointLight(0xffc08a, 1, 9, 1.4)
  private room: THREE.Group | null = null
  set real(value: boolean) { this.gu.uReal.value = value }
  private gu: U
  private flameU: U = { uTime: { value: 0 }, uOn: { value: 1 } }
  private glow: THREE.Sprite
  private pet: ReturnType<typeof makeCat> | null = null
  private catL: CatLight = { uCandleP: { value: new THREE.Vector3() }, uCandleC: { value: new THREE.Color() }, uLampP: { value: new THREE.Vector3() }, uLampC: { value: new THREE.Color() }, uSkyC: { value: new THREE.Color() } }
  private linen: THREE.MeshStandardMaterial | null = null
  private steamU: U = { uTime: { value: 0 }, uPx: { value: 1 }, uC: { value: new THREE.Color() } }
  private wood = woodTex()
  private aspect = 0
  private candleX = -0.5
  private wx = 1

  constructor(private u: U, outdoor: { value: THREE.Texture | null }) {
    this.gu = {
      uReal: {value: false},
      ...u, uOut: outdoor, uDrops: { value: null }, uWipe: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uSize: { value: new THREE.Vector2(1, 1) }, uPanes: { value: new THREE.Vector2(3, 2) },
      uSteam: { value: 0 }, uFrost: { value: 0 }, uWet: { value: 0 }, uCandle: { value: new THREE.Vector2() }, uFlick: { value: 1 },
      uInk: { value: null }, uHand: { value: null }, uMist: { value: new THREE.Vector4() },
    }
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, color: 0xff9a4a }))
    this.scene.add(this.sky, this.sky.target, this.hemi, this.candle, this.lamp)
    this.sky.position.set(0.5, 1.6, -5); this.sky.target.position.set(0, -0.4, 0)
    this.lamp.position.set(1.7, 0.75, 0.7); (this.catL.uLampP.value as THREE.Vector3).copy(this.lamp.position)
  }

  resize(w: number, h: number, aspect: number) {
    ;(this.gu.uRes.value as THREE.Vector2).set(w, h); this.steamU.uPx.value = h / 900
    this.camera.aspect = aspect; this.camera.updateProjectionMatrix()
    if (Math.abs(aspect - this.aspect) > 0.04) { this.aspect = aspect; this.build() }
  }

  private build() {
    if (this.room) { this.scene.remove(this.room); this.room.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose() }) }
    const room = (this.room = new THREE.Group())
    const vis = 2 * Math.tan((ROOM_FOV * Math.PI) / 360) * DIST * this.aspect
    const W = (this.wx = THREE.MathUtils.clamp(vis * (this.aspect < 1 ? 0.86 : 0.74), 0.6, 2.75))
    const cols = this.aspect < 1 ? 1 : 2, rows = this.aspect < 1 ? 2 : 1
    const std = (color: number, rough = 0.85, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra })
    const wall = std(0x6b776f, 0.95), frame = std(0xc4bcab, 0.55), sillM = std(0xffffff, 0.5, { map: this.wood })
    const add = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); room.add(b); return b }
    const T = 0.24, zg = -DIST
    // wall with an opening
    add(wall, 3, 4, T, -W / 2 - 1.5, 0, zg + 0.06 + T / 2); add(wall, 3, 4, T, W / 2 + 1.5, 0, zg + 0.06 + T / 2)
    add(wall, W, 2, T, 0, WY + WH / 2 + 1, zg + 0.06 + T / 2); add(wall, W, 2, T, 0, WY - WH / 2 - 1.03, zg + 0.06 + T / 2)
    // casing and glazing bars
    const c = 0.05
    for (const s of [-1, 1]) add(frame, c, WH, 0.09, s * (W / 2 - c / 2), WY, zg + 0.03)
    add(frame, W, c, 0.09, 0, WY + WH / 2 - c / 2, zg + 0.03); add(frame, W, c * 1.2, 0.09, 0, WY - WH / 2 + c / 2, zg + 0.03)
    for (let i = 1; i < cols; i++) { const mid = cols % 2 === 0 && i === cols / 2; add(frame, mid ? 0.056 : 0.021, WH, mid ? 0.075 : 0.045, -W / 2 + (W * i) / cols, WY, zg + 0.028) }
    for (let i = 1; i < rows; i++) add(frame, W, 0.021, 0.042, 0, WY - WH / 2 + (WH * i) / rows, zg + 0.028)
    for (const s of [-1, 1]) add(frame, 0.075, WH + 0.16, 0.03, s * (W / 2 + 0.035), WY + 0.03, zg + 0.31)
    add(frame, W + 0.26, 0.085, 0.045, 0, WY + WH / 2 + 0.045, zg + 0.315)
    const sillY = WY - WH / 2
    const sill = add(sillM, W + 0.3, 0.045, 0.44, 0, sillY - 0.018, zg + 0.28)
    ;(sill.geometry as THREE.BoxGeometry).attributes.uv.needsUpdate = true

    // glass
    this.drops?.dispose(); this.drops = new Drops(W / WH); this.gu.uDrops.value = this.drops.tex; this.gu.uWipe.value = this.drops.wipe
    this.breath?.dispose(); this.breath = new Breath(W / WH); this.gu.uInk.value = this.breath.ink; this.gu.uHand.value = this.breath.hand
    if (this.said) this.write(this.said.name, this.said.family, true)
    ;(this.gu.uSize.value as THREE.Vector2).set(W, WH); (this.gu.uPanes.value as THREE.Vector2).set(cols, rows)
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(W, WH), new THREE.ShaderMaterial({ uniforms: this.gu, vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `, fragmentShader: GLASS }))
    glass.position.set(0, WY, zg); room.add(glass)

    // the window lying across the polished sill
    const sheen = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.28, 0.40), new THREE.ShaderMaterial({ uniforms: { ...this.gu, uWin: { value: new THREE.Vector4(WY - WH / 2, WH, zg, W) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: SHEEN_V, fragmentShader: SHEEN_F }))
    sheen.rotation.x = -Math.PI / 2; sheen.position.set(0, sillY + 0.0058, zg + 0.28); sheen.renderOrder = 1; room.add(sheen)

    // curtains
    const linen = (this.linen = std(0xb3aa98, 1, { side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0, map: linenTex(), emissiveMap: linenTex() }))
    const cw = 0.62, top = WY + WH / 2 + 0.24, ch = 2.5
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(cw, ch, 90, 24), P = g.attributes.position as THREE.BufferAttribute, n = makeNoise2(s + 9)
      for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), t = 0.5 - y / ch, f = Math.sin(x * 62 + n(x * 4, y * 0.7) * 2.4) * (0.024 + 0.018 * t) + n(x * 9, y * 1.1) * 0.018 * t; P.setZ(i, f); P.setX(i, x * (0.80 + 0.25 * t)) }
      g.computeVertexNormals()
      const m = new THREE.Mesh(g, linen); m.position.set(s * (W / 2 + cw * 0.40), top - ch / 2, zg + 0.42); room.add(m)
    }
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, W + 1.6, 12), std(0x2a2520, 0.4, { metalness: 0.6 })); rod.rotation.z = Math.PI / 2; rod.position.set(0, top, zg + 0.42); room.add(rod)

    this.candleX = -W * (this.aspect < 1 ? 0.27 : 0.33)
    this.radio.position.set(W>1.1?0:-.06,sillY+.006,zg+.35);this.radio.scale.setScalar(Math.min(1,W*.65));room.add(this.radio)
    this.objects(room, sillY + 0.005, zg + 0.3, W)
    this.scene.add(room)
  }

  private objects(room: THREE.Group, y: number, z: number, W: number) {
    const std = (color: number, rough = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra })
    const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, yy: number, zz: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, yy, zz); room.add(o); return o }
    const cx = this.candleX
    // everything on the sill rests on its own soft shadow
    const dark = (x: number, zz: number, w: number, d: number, a: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: blot(), color: 0x000000, transparent: true, opacity: a, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.0022, zz); m.renderOrder = 2; room.add(m) }
    dark(cx, z + 0.01, 0.19, 0.12, 0.8)
    // candle in a brass dish
    put(new THREE.CylinderGeometry(0.058, 0.044, 0.014, 32), std(0xb08a4a, 0.32, { metalness: 0.75 }), cx, y + 0.008, z)
    put(new THREE.CylinderGeometry(0.0225, 0.024, 0.135, 24), std(0xf3dfbd, 0.55, { emissive: 0xff7a22, emissiveIntensity: 0.22 }), cx, y + 0.08, z)
    put(new THREE.CylinderGeometry(0.0014, 0.0014, 0.014, 6), std(0x111111), cx, y + 0.154, z)
    const fl = put(new THREE.PlaneGeometry(0.095, 0.15), new THREE.ShaderMaterial({ uniforms: this.flameU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: /* glsl */ `uniform float uTime,uOn; varying vec2 vUv; void main(){ vec2 q=vUv*2.0-1.0; q.y+=0.55; float sway=sin(uTime*3.1)*0.05+sin(uTime*7.3)*0.03; q.x-=sway*max(q.y,0.0)*1.3; float h=q.y/1.15; float w=0.23*sqrt(max(h,0.0))*pow(max(1.0-h,0.0),0.75)*1.9;
        float b=smoothstep(w,w*0.25,abs(q.x))*step(0.0,h)*step(h,1.0); vec3 c=mix(vec3(1.0,0.42,0.10),vec3(1.0,0.84,0.50),smoothstep(0.1,0.7,b)); c=mix(vec3(0.15,0.25,0.9)*0.5,c,smoothstep(0.02,0.26,h)); gl_FragColor=vec4(c*b*2.6*uOn,1.0);} ` }), cx, y + 0.202, z + 0.001)
    fl.renderOrder = 5
    this.glow.position.set(cx, y + 0.19, z + 0.01); this.glow.scale.setScalar(0.62); room.add(this.glow)
    this.candle.position.set(cx, y + 0.21, z + 0.05)
    ;(this.gu.uCandle.value as THREE.Vector2).set(cx / W + 0.5 - 0.012, (y + 0.2 - (WY - WH / 2)) / WH)
    // books and a mug
    const cols = [0x5c2f27, 0x2c4650, 0x8a7446], r = rng(4)
    if (W > 1.1) {
      let by = y; const bx = cx + 0.33
      dark(bx + 0.02, z + 0.02, 0.36, 0.26, 0.85)
      cols.forEach((c, i) => { const h = 0.026 + r() * 0.012, b = put(new THREE.BoxGeometry(0.21 - i * 0.018, h, 0.15), std(c), bx, by + h / 2, z); b.rotation.y = (r() - 0.5) * 0.4; for (const k of [-0.36, -0.29, 0.31]) { const gilt = put(new THREE.BoxGeometry(0.0035, h * 0.98, 0.0012), std(0xc79a4c, 0.35, { metalness: 0.7 }), bx + Math.cos(b.rotation.y) * k * 0.2 + Math.sin(b.rotation.y) * 0.0755, by + h / 2, z + Math.cos(b.rotation.y) * 0.0755 - Math.sin(b.rotation.y) * k * 0.2); gilt.rotation.y = b.rotation.y } const p = put(new THREE.BoxGeometry(0.202 - i * 0.018, h * 0.72, 0.151), std(0xcdbf9f), bx, by + h / 2, z + 0.002); p.rotation.y = b.rotation.y; by += h })
      const cup = std(0xcfc6b4, 0.42)
      const prof = [[0, 0], [0.03, 0], [0.037, 0.012], [0.04, 0.05], [0.041, 0.082], [0.037, 0.082], [0.036, 0.05], [0, 0.04]].map(([a, b]) => new THREE.Vector2(a, b))
      put(new THREE.LatheGeometry(prof, 32), cup, bx + 0.005, by, z); const ear = put(new THREE.TorusGeometry(0.024, 0.006, 8, 20), cup, bx + 0.05, by + 0.042, z); ear.rotation.y = 0.2
      room.add(this.steam(bx + 0.005, by + 0.085, z))
    }
    // winter branch in a jar
    if (W > 1.5) {
      const vx = W * 0.40, jar = [[0, 0], [0.045, 0], [0.056, 0.03], [0.054, 0.09], [0.03, 0.125], [0.03, 0.15], [0.034, 0.155]].map(([a, b]) => new THREE.Vector2(a, b))
      dark(vx, z, 0.20, 0.14, 0.8)
      put(new THREE.LatheGeometry(jar, 32), std(0x3c4a48, 0.35), vx, y, z - 0.02)
      const tw = std(0x3a2a20), berry = std(0xd23a26, 0.35, { emissive: 0x7a1408, emissiveIntensity: 0.10 }), bg = new THREE.SphereGeometry(0.0085, 10, 8)
      for (let i = 0; i < 6; i++) {
        const a = (i - 2.5) * 0.17 + (r() - 0.5) * 0.1, L = 0.30 + r() * 0.24, pts: THREE.Vector3[] = []
        for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push(new THREE.Vector3(vx + Math.sin(a) * L * t + (r() - 0.5) * 0.012, y + 0.13 + Math.cos(a) * L * t, z - 0.02 + (r() - 0.5) * 0.03)) }
        const cv = new THREE.CatmullRomCurve3(pts); put(new THREE.TubeGeometry(cv, 20, 0.0024, 5), tw, 0, 0, 0)
        for (let k = 0; k < 9; k++) { const p = cv.getPoint(0.35 + r() * 0.65); put(bg, berry, p.x + (r() - 0.5) * 0.022, p.y + (r() - 0.5) * 0.02, p.z + 0.006) }
      }
    }
    const kx = W * (this.aspect < 1 ? 0.17 : 0.19)
    dark(kx + 0.01, z + 0.02, 0.48, 0.34, 0.9)
    // a knitted cushion, and the one who owns it
    const cg = new THREE.SphereGeometry(1, 56, 28), P = cg.attributes.position as THREE.BufferAttribute, e = (v: number, p: number) => Math.sign(v) * Math.pow(Math.abs(v), p)
    for (let i = 0; i < P.count; i++) { const a = P.getX(i), b = P.getY(i), c = P.getZ(i), dent = b > 0 ? 0.35 * Math.exp(-(a * a + c * c) * 3) : 0; P.setXYZ(i, e(a, 0.62) * 0.165, (e(b, 0.85) * (1 - dent)) * 0.021 + 0.019, e(c, 0.62) * 0.118) }
    cg.computeVertexNormals(); put(cg, std(0xfff2d8, 1, { map: knitTex() }), kx, y, z - 0.012)
    this.pet = makeCat(this.catL, this.u.uNoise); this.pet.all.position.set(kx, y + 0.028, z - 0.03); this.pet.all.rotation.y = 0.20; room.add(this.pet.all)
  }

  write(name: string, family: string, instant = false) {
    this.said = { name, family }
    this.breath?.write(name, family, this.aspect < 1 ? { x: 0.06, y: 0.115, w: 0.88, h: 0.34 } : { x: 0.03, y: 0.07, w: 0.455, h: 0.6 }, instant)
  }
  /** Where a point on the screen meets the glass, or nothing if it misses. */
  private ray = new THREE.Raycaster()
  private pane = new THREE.Plane(new THREE.Vector3(0, 0, 1), DIST)
  private spot = new THREE.Vector3()
  touch(x: number, y: number) {
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera)
    if (!this.ray.ray.intersectPlane(this.pane, this.spot)) return
    const u = this.spot.x / this.wx + 0.5, v = (this.spot.y - WY) / WH + 0.5
    if (u > 0 && u < 1 && v > 0 && v < 1) this.breath?.touch(u, v)
  }

  private steam(x: number, y: number, z: number) {
    const N = 20, g = new THREE.BufferGeometry(), r = rng(5), a = new Float32Array(N * 3); for (let i = 0; i < a.length; i++) a[i] = r()
    g.setAttribute('position', new THREE.BufferAttribute(a, 3))
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.steamU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uTime,uPx; varying float vA; void main(){ float f=fract(position.x+uTime*0.13); vec3 p=vec3(${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}); p.y+=f*0.17; p.x+=sin(f*7.0+position.y*3.0+uTime*0.5)*0.014*f+(position.y-0.5)*0.022; vA=smoothstep(0.0,0.2,f)*pow(1.0-f,1.5); vec4 mv=viewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=uPx*(26.0+62.0*f)/-mv.z; } `,
      fragmentShader: `uniform vec3 uC; varying float vA; void main(){ vec2 q=gl_PointCoord*2.0-1.0; float r=dot(q,q); if(r>1.0) discard; gl_FragColor=vec4(uC*(1.0-r)*(1.0-r)*vA,1.0); } ` }))
    m.frustumCulled = false; m.renderOrder = 6
    return m
  }

  /** Along the top of the clear pane, away from the writing, or its upper bar on a tall screen, close enough together to fit the narrowest one. */
  hang = (place: number) => {
    const wide = this.aspect > 1, gap = Math.min(0.17, this.wx / (wide ? 17 : 9.5))
    return { at: new THREE.Vector3(place * gap + (wide ? this.wx * 0.25 : 0), WY + WH / 2 - (this.aspect < 1 ? WH / 2 : 0.05), -DIST + 0.13), size: Math.min(0.36, gap * 2.6) }
  }

  update(dt: number, time: number, s: { rain: number; snow: number; temp: number; lamp: number; skyCol: THREE.Color; skyPow: number; look: { x: number; y: number }; pitch: number; yaw: number; fogged: number }) {
    this.drops?.update(dt, s.rain)
    this.breath?.update(dt)
    ;(this.gu.uMist.value as THREE.Vector4).set(this.mist.amount, this.mist.everywhere, this.mist.ink, this.aspect < 1 ? 1 : 0)
    const fl = 1 + (Math.sin(time * 9.1) * 0.04 + Math.sin(time * 14.7 + 1) * 0.03 + Math.sin(time * 3.3) * 0.05)
    const L = s.lamp
    this.candle.intensity = 0.30 * fl * L; this.lamp.intensity = 0.42 * L
    this.flameU.uTime.value = time; this.flameU.uOn.value = L; this.glow.material.opacity = 0.50 * fl * L
    this.gu.uFlick.value = fl * L
    this.sky.color.copy(s.skyCol); this.sky.intensity = (s.skyPow * 3.2) / (1 + s.skyPow * 1.6)
    this.hemi.color.copy(s.skyCol); this.hemi.groundColor.setRGB(0.5, 0.32, 0.2); this.hemi.intensity = s.skyPow * 0.46 + 0.012
    this.gu.uFrost.value = THREE.MathUtils.clamp((-s.temp - 1) / 16, 0, 1); this.gu.uSteam.value = s.fogged; this.gu.uWet.value = s.rain > 0.02 ? 1 : 0
    const tall = this.aspect < 1, bk = this.back
    this.camera.position.set(s.look.x * 0.10, s.look.y * 0.05 - bk * (tall ? 0.24 : 0.085), bk * (tall ? 0.62 : 0.26)); this.camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ')
    const L0 = this.catL, warm = fl * L
    ;(L0.uCandleP.value as THREE.Vector3).copy(this.candle.position); (L0.uCandleC.value as THREE.Color).setRGB(1, 0.50, 0.20).multiplyScalar(0.30 * warm)
    ;(L0.uLampC.value as THREE.Color).setRGB(1, 0.62, 0.34).multiplyScalar(1.5 * L); (L0.uSkyC.value as THREE.Color).copy(s.skyCol).multiplyScalar(0.05 * L + (s.skyPow * 2.6) / (1 + s.skyPow * 1.5))
    if (this.linen) { this.linen.emissive.copy(s.skyCol); this.linen.emissiveIntensity = (s.skyPow * 0.42) / (1 + s.skyPow * 1.6) }
    this.steamU.uTime.value = time; (this.steamU.uC.value as THREE.Color).setRGB(1, 0.62, 0.36).multiplyScalar(0.018 * L).add(new THREE.Color().copy(s.skyCol).multiplyScalar(Math.min(0.03, s.skyPow * 0.06)))
    const c = this.pet
    if (c) {
      const b = Math.sin(time * 1.5)
      c.body.scale.set(1 + b * 0.010, 1 + b * 0.004, 1 + b * 0.014)
      // mostly still; now and then something outside is worth a look
      const g = Math.sin(time * 0.17) + Math.sin(time * 0.29 + 2), turn = THREE.MathUtils.smoothstep(g, 0.4, 0.9) * 0.62 - THREE.MathUtils.smoothstep(-g, 0.6, 1.1) * 0.5
      c.head.rotation.set(0.14 + Math.sin(time * 0.31) * 0.06, turn + Math.sin(time * 0.61) * 0.05, Math.sin(time * 0.4) * 0.05 - turn * 0.12)
      c.tail.rotation.y = Math.max(0, Math.sin(time * 0.37)) * Math.sin(time * 2.6) * 0.045
    }
  }
}

const canvasTex = (w: number, h: number, draw: (x: CanvasRenderingContext2D) => void, rx = 1, ry = 1) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t
}
let linenT: THREE.Texture | null = null, knitT: THREE.Texture | null = null, blotT: THREE.Texture | null = null
const linenTex = () => (linenT ??= canvasTex(256, 256, (x) => {
  const r = rng(8); x.fillStyle = '#d9d3c6'; x.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 256; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '60,50,38' : '255,252,244'},${(r() * 0.16).toFixed(3)})`; x.fillRect(i, 0, 1, 256); x.fillStyle = `rgba(${r() < 0.5 ? '60,50,38' : '255,252,244'},${(r() * 0.16).toFixed(3)})`; x.fillRect(0, i, 256, 1) }
}, 3, 10))
const knitTex = () => (knitT ??= canvasTex(256, 256, (x) => {
  x.fillStyle = '#8d8069'; x.fillRect(0, 0, 256, 256); x.lineCap = 'round'
  for (let j = -1; j < 17; j++) for (let i = 0; i < 16; i++) for (const s of [-1, 1]) { const g = x.createLinearGradient(i * 16, j * 16, i * 16, j * 16 + 20); g.addColorStop(0, '#f6eedd'); g.addColorStop(1, '#c4b89f'); x.strokeStyle = g; x.lineWidth = 5.6; x.beginPath(); x.moveTo(i * 16 + 8 + s * 6, j * 16); x.lineTo(i * 16 + 8 + s * 1.6, j * 16 + 15); x.stroke() }
}, 5, 3))
const blot = () => (blotT ??= canvasTex(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 6, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.62)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128) }))

const SHEEN_V = `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`
const SHEEN_F = /* glsl */ `uniform sampler2D uOut,uNoise; uniform mat4 projectionMatrix; uniform vec4 uWin; uniform vec2 uPanes; varying vec3 vW;
void main(){ vec3 V=normalize(vW-cameraPosition); float g=texture(uNoise,vec2(vW.x*0.35,vW.z*7.0)).r-0.5; vec3 R=reflect(V,normalize(vec3(g*0.05,1.0,g*0.03))); if(R.z>-0.01) discard;
  vec3 h=vW+R*((uWin.z-vW.z)/R.z); vec2 q=vec2(h.x/uWin.w+0.5,(h.y-uWin.x)/uWin.y); vec4 c=projectionMatrix*viewMatrix*vec4(h,1.0); vec2 uv=c.xy/c.w*0.5+0.5;
  vec3 s=vec3(0.0); for(int i=0;i<5;i++) s+=textureLod(uOut,clamp(uv+vec2(float(i)-2.0,0.0)*0.012,0.002,0.998),4.6).rgb; s/=5.0;
  float d=vW.z-uWin.z; vec2 pn=abs(fract(q*uPanes)-0.5); float bar=1.0-0.75*smoothstep(0.5-0.05-d*0.16,0.5,pn.x); float in0=smoothstep(-0.04,0.06,q.x)*smoothstep(1.04,0.94,q.x)*smoothstep(-0.02,0.08,q.y);
  float F=0.05+0.95*pow(1.0-max(dot(-V,vec3(0.0,1.0,0.0)),0.0),4.0); s/=1.0+dot(s,vec3(0.33))*0.8; gl_FragColor=vec4(s*F*bar*in0*0.62*(1.0-smoothstep(0.30,0.48,d)*0.5),1.0); }`

const GLASS = /* glsl */ `
uniform bool uReal; uniform sampler2D uOut,uDrops,uWipe,uNoise,uInk,uHand; uniform vec4 uMist; uniform vec2 uRes,uSize,uPanes,uCandle; uniform float uSteam,uFrost,uWet,uFlick,uSnow,uTime; uniform vec3 uAmb,uKeyCol; varying vec2 vUv;
vec3 soft(vec2 uv,float r){ vec3 s=vec3(0.0); float w=0.0; float asp=uRes.y/uRes.x; for(int i=0;i<14;i++){ float f=float(i)+0.5; float a=f*2.39996; float q=sqrt(f/14.0); vec2 o=vec2(cos(a)*asp,sin(a))*q*r; float k=1.0-q*0.5; s+=textureLod(uOut,clamp(uv+o,0.001,0.999),max(0.0,log2(r*uRes.y*0.30))).rgb*k; w+=k; } return s/w; }
void main(){
  vec2 suv=gl_FragCoord.xy/uRes; vec2 m=vUv*uSize; vec2 pane=fract(vUv*uPanes); vec2 pid=floor(vUv*uPanes); vec2 ps=uSize/uPanes; vec2 pm=pane*ps;
  float ex=min(pm.x,ps.x-pm.x), ey=min(pm.y,ps.y-pm.y); float edge=min(ex,ey);
  vec4 dr=texture(uDrops,vUv); float wipe=texture(uWipe,vUv).r;
  vec2 nrm=(dr.rg*2.0-1.0); float da=smoothstep(0.25,0.75,dr.a)*uWet;
  // old glass is never quite flat
  vec2 wav=(texture(uNoise,m*0.35+pid*0.31).xy-0.5)*0.0045;
  vec4 nz=texture(uNoise,m*1.3+pid*0.17); vec4 nf=texture(uNoise,m*6.5+0.4);
  float fog=uSteam*(0.42+0.75*smoothstep(0.75,0.0,vUv.y+(nz.r-0.5)*0.5)); fog*=1.0-wipe*0.92; fog=clamp(fog,0.0,1.0);
  vec3 sharp=textureLod(uOut,suv+wav,0.0).rgb; vec3 blur=soft(suv+wav,0.034);
  vec3 warm=vec3(1.0,0.50,0.18)*uFlick;
  float cd=length((vUv-uCandle)*vec2(uSize.x/uSize.y,1.0));
  vec3 c=mix(sharp,blur*0.94+uAmb*0.10,fog);
  if(uReal){ c=uAmb*0.28+vec3(0.08,0.11,0.16)*fog; blur=uAmb; }
  c+=warm*fog*(0.010+0.055*exp(-cd*3.2));
  // the room, faintly, in the glass
  c+=warm*(exp(-cd*cd*2600.0)*0.42+exp(-cd*7.0)*0.020+0.0025);
  // a lamp and its shade somewhere behind you
  { vec2 l=(vUv-vec2(0.845,0.70)+wav*3.0)*vec2(uSize.x/uSize.y,1.0); float hw=mix(0.105,0.066,clamp(l.y/0.13+0.5,0.0,1.0)); float sh=smoothstep(hw+0.010,hw-0.012,abs(l.x))*smoothstep(0.075,0.060,abs(l.y)); float st=smoothstep(0.006,0.002,abs(l.x))*smoothstep(-0.30,-0.29,l.y)*step(l.y,-0.06);
    c+=warm*vec3(1.0,1.15,1.3)*(sh*(0.030+0.030*exp(-dot(l,l)*160.0))+st*0.006+0.010*exp(-dot(l,l)*9.0)); }
  // breath on the glass, thickest around the name, and wherever a finger has been it is clear
  float ink=0.0; vec4 lo=texture(uNoise,m*0.42+0.3);
  if(uMist.x>0.002){
    float thick=uMist.w>0.5?smoothstep(0.36,0.70,vUv.y+(lo.g-0.5)*0.16):smoothstep(0.84,0.46,vUv.x+(lo.g-0.5)*0.18)*mix(0.50,1.0,smoothstep(0.02,0.46,vUv.y+(lo.b-0.5)*0.2));
    thick=max(thick,uMist.y); ink=texture(uInk,vUv).r*uMist.z; float hand=smoothstep(0.0,0.85,texture(uHand,vUv).r);
    float mist=uMist.x*thick*(0.86+0.20*nz.r+0.10*(nf.g-0.5))*(1.0-hand); mist=clamp(mist,0.0,0.97);
    float day=dot(uAmb,vec3(0.33)); vec3 milk=blur*0.62+uAmb*0.30+vec3(0.046,0.060,0.076)*(1.0+day*1.6)+warm*0.050*exp(-cd*2.6);
    c=mix(c,milk,mist*0.94);
    float lip=clamp(texture(uInk,vUv+vec2(0.0,0.0034)).r-texture(uInk,vUv-vec2(0.0,0.0034)).r,0.0,1.0)*uMist.z;
    vec3 seen=textureLod(uOut,suv+wav*2.0,0.6).rgb*mix(0.42,0.20,smoothstep(0.03,0.35,day))+warm*0.004;
    c=mix(c,seen,ink*mist*0.96); c+=milk*lip*mist*0.16;
    fog=max(fog,mist);
  }
  float opacity=0.035+fog*0.22+min(0.32,c.r*1.9);
  // drops
  if(da>0.0){ vec2 o=-nrm*vec2(0.055,0.085)*(0.5+0.6*dr.b); vec3 rf=textureLod(uOut,clamp(suv+o,0.002,0.998),1.5).rgb; float rim=smoothstep(0.55,1.0,length(nrm)); 
    vec3 dc=rf*(1.12-0.55*rim*smoothstep(-0.2,0.8,nrm.y)); dc+=(blur*0.5+uAmb*0.5)*pow(max(dot(normalize(vec3(nrm,0.75)),normalize(vec3(0.25,0.75,0.6))),0.0),26.0)*1.6; dc+=warm*0.13*pow(max(dot(normalize(vec3(nrm,0.6)),normalize(vec3(-0.6,-0.45,0.6))),0.0),16.0);
    if(uReal){
      float glint=pow(max(dot(normalize(vec3(nrm,0.65)),normalize(vec3(0.3,0.65,0.7))),0.0),16.0);
      dc=uAmb*0.32+vec3(0.8,0.9,1.0)*glint+warm*rim*0.12;
      opacity+=da*(0.14+0.24*rim+0.5*glint);
    }
    c=mix(c,dc,da); }
  // frost ferns creeping in from the bars
  if(uFrost>0.01){
    // ferns: thin ridges, bent by slower noise, longer near the corners where the glass is coldest
    vec2 w=m+(nz.xy-0.5)*0.10; float a1=1.0-abs(texture(uNoise,w*2.3+nz.zw*0.10).r*2.0-1.0), a2=1.0-abs(texture(uNoise,w*6.1+nf.xy*0.14).g*2.0-1.0), a3=1.0-abs(texture(uNoise,w*15.0+nf.zw*0.20).b*2.0-1.0);
    float vein=pow(a1,7.0)*0.75+pow(a2,6.0)*0.60+pow(a3,5.0)*0.45; float corner=smoothstep(0.68*min(ps.x,ps.y),0.0,length(vec2(ex,ey)));
    float reach=uFrost*clamp(min(ps.x,ps.y)/0.62,0.30,1.0)*(0.045+0.15*corner*corner)*(0.45+1.25*nz.g)*(1.20-0.55*vUv.y); float k=clamp(1.0-edge/max(reach,1e-3),0.0,1.0);
    float f=smoothstep(0.0,0.62,k*1.15+(vein-0.45)*0.75*smoothstep(0.0,0.25,k)); 
    opacity+=f*0.62; vec3 fc=blur*(0.70+0.35*vein)+uAmb*(0.30+0.95*vein)+uKeyCol*0.12*vein+warm*0.09*vein*exp(-cd*2.6); c=mix(c,fc,f*(0.35+0.55*smoothstep(0.15,0.8,vein+k*0.45))); }
  // snow banked against the panes
  float sn=smoothstep(0.12,0.7,uSnow); if(sn>0.0){ float hgt=(pid.y<0.5?0.060:0.020)*sn*(0.55+0.55*texture(uNoise,vec2(m.x*0.55+pid.y*0.3,0.2)).r+0.45*pow(abs(pane.x*2.0-1.0),3.0)); float k=smoothstep(hgt+0.0035,hgt-0.002,pm.y); float dp=clamp((hgt-pm.y)/max(hgt,0.001),0.0,1.0);
    vec3 sc=vec3(0.80,0.88,0.97)*(uAmb*(1.25-0.7*dp)+uKeyCol*0.35*(1.0-dp))+warm*0.045*exp(-cd*2.2)*(0.5+dp); opacity+=k*sn*0.85; sc*=0.88+0.24*nf.g; c=mix(c,sc,k*sn); }
  c*=0.93+0.07*smoothstep(0.0,0.05,edge);
  gl_FragColor=vec4(c,uReal?min(0.94,opacity):1.0);
}`
