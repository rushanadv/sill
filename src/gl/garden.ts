import {radioSet} from './radio'
import * as THREE from 'three'
import type { Flora } from '@/lib/types'
import { GROUND_LIGHT, SKY_UNIFORMS } from './sky.glsl'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { treeTexture } from './flora'
import { makeNoise2, rng } from './noise'
import { CABIN, FIRE, cabin, fireBowl, fireflies, mist, throwBlanket } from './life'

type U = Record<string, THREE.IUniform>
export const WATER_Y = -0.13
export const POND = { x: 0.7, z: -8.4, rx: 6.0, rz: 4.7 }
const POND_GLSL = /* glsl */ `float pond(vec2 p){ vec2 q=(p-vec2(${POND.x},${POND.z.toFixed(1)}))/vec2(${POND.rx.toFixed(1)},${POND.rz}); float a=atan(q.y,q.x); return length(q) - (1.0+0.075*sin(a*3.0+0.6)+0.045*sin(a*5.0-1.0)); }`
const pond = (x: number, z: number) => { const a = (x - POND.x) / POND.rx, b = (z - POND.z) / POND.rz, t = Math.atan2(b, a); return Math.hypot(a, b) - (1 + 0.075 * Math.sin(t * 3 + 0.6) + 0.045 * Math.sin(t * 5 - 1)) }

const lit = (vs: string, fs: string, uniforms: U, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.ShaderMaterial({ uniforms, vertexShader: vs, fragmentShader: `${SKY_UNIFORMS}${GROUND_LIGHT}${POND_GLSL}${fs}`, ...extra })

export const LANTERNS: [number, number, number, number][] = [
  [-1.62, 0.66, -3.0, 0.5], [-5.3, 0.22, -5.2, 0.62], [5.9, 0.22, -4.4, 0.62], [-4.4, 0.22, -12.6, 0.6], [6.6, 0.22, -12.4, 0.6],
]

export class Garden {
  scene = new THREE.Scene()
  /** Hidden while the pond's reflection is captured. */
  radio=radioSet()
  near = new THREE.Group()
  far = new THREE.Group()
  warm: THREE.MeshBasicMaterial[] = []
  glows: THREE.Sprite[] = []
  snowCaps: THREE.Object3D[] = []
  hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1)
  key = new THREE.DirectionalLight(0xffffff, 1)
  points: THREE.PointLight[] = []
  env = { value: null as THREE.Texture | null }
  envVP = { value: new THREE.Matrix4() }
  private trees: THREE.Mesh[] = []
  private terrain?: THREE.Mesh
  private steam: THREE.Points
  private texCache = new Map<string, THREE.Texture>()

  constructor(private u: U, density: number) {
    this.scene.add(this.near, this.far, this.hemi, this.key)
    this.ground()
    this.grass(Math.round(52000 * density))
    this.water()
    this.stones()
    this.props()
    this.steam = this.makeSteam()
    this.near.add(this.steam, fireBowl(u), mist(u), fireflies(u))
    this.far.add(cabin(u, lit))
  }

  private ground() {
    const g = new THREE.PlaneGeometry(90, 90, 180, 180)
    g.rotateX(-Math.PI / 2)
    const n = makeNoise2(9), P = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i), d = pond(x, z)
      P.setY(i, n(x * 0.21, z * 0.21) * 0.07 * Math.min(1, Math.hypot(x, z) / 5) - 0.34 * (1 - THREE.MathUtils.smoothstep(d, -0.05, 0.16)))
    }
    g.computeVertexNormals()
    const m = new THREE.Mesh(g, lit(
      /* glsl */ `varying vec3 vP,vN; void main(){ vP=(modelMatrix*vec4(position,1.0)).xyz; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0);} `,
      /* glsl */ `varying vec3 vP,vN;
      void main(){
        float d=length(vP-cameraPosition);
        vec4 a=texture(uNoise,vP.xz*0.045), b=texture(uNoise,vP.xz*0.31);
        float detail=texture(uNoise,vP.xz*1.7).r;
        vec3 n=normalize(vN+vec3(b.x-0.5,0.0,b.y-0.5)*0.28*uSnow+vec3(detail-0.5,0.0,b.z-0.5)*0.5*(1.0-uSnow));
        vec3 alb=mix(vec3(0.030,0.050,0.018),vec3(0.055,0.070,0.026),a.r)*(0.5+detail);
        float edge=smoothstep(0.13,0.0,pond(vP.xz)); alb=mix(alb,vec3(0.035,0.032,0.028),edge*0.85);
        float sn=smoothstep(1.02-uSnow*1.05,1.30-uSnow*1.05,a.g*0.6+b.r*0.4+0.16)*smoothstep(-0.10,0.0,vP.y+0.09);
        alb=mix(alb,vec3(0.80,0.86,0.95),sn);
        float kl=clamp(dot(n,uKeyDir)*0.85+0.15,0.0,1.0);
        vec3 c=alb*(uAmb*(0.8+0.4*n.y)+uKeyCol*kl+lampLight(vP,n,0.30));
        // ice crystals catching light
        vec2 cell=floor(vP.xz*90.0); float h=fract(sin(dot(cell,vec2(12.99,78.23)))*43758.55);
        float tw=smoothstep(0.985,1.0,h)*pow(0.5+0.5*sin(h*900.0+dot(vP-cameraPosition,vec3(9.0,3.0,7.0))*2.0+uTime*0.7),8.0);
        c+=sn*tw*(uKeyCol*5.0+uAmb*4.0+lampLight(vP,n,0.5)*1.6)*exp(-d*0.14);
        gl_FragColor=vec4(applyFog(c,d),1.0);
      }`, this.u))
    this.near.add(m)
  }

  private grass(count: number) {
    const blade = new THREE.BufferGeometry()
    const v: number[] = [], idx: number[] = []
    const seg = 3
    for (let i = 0; i <= seg; i++) { const t = i / seg, w = 0.5 * (1 - Math.pow(t, 1.6)); v.push(-w, t, 0, w, t, 0) }
    for (let i = 0; i < seg; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    blade.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); blade.setIndex(idx)
    const g = new THREE.InstancedBufferGeometry()
    g.index = blade.index; g.setAttribute('position', blade.attributes.position)
    const r = rng(31), n = makeNoise2(4)
    const A = new Float32Array(count * 4), B = new Float32Array(count * 3)
    let k = 0, guard = 0
    while (k < count && guard++ < count * 4) {
      const back = r() < 0.12
      const th = back ? r() * 6.283 : -Math.PI / 2 + (r() - 0.5) * 2.7
      const R = 0.75 + 25 * Math.pow(r(), 1.75), x = Math.cos(th) * R, z = Math.sin(th) * R, d = pond(x, z)
      if (d < 0.05) continue
      const clump = n(x * 0.7, z * 0.7)
      const reed = d < 0.17 && n(x * 0.5 + 9, z * 0.5) > 0.1
      const h = reed ? 0.42 + r() * 0.62 : (0.085 + 0.12 * r()) * (1 + clump * 0.7) + (r() < 0.02 ? 0.2 : 0)
      A.set([x, z, h, r() * 6.283], k * 4)
      B.set([0.0055 + 0.0055 * r() + R * 0.00075, r(), reed ? 1 : 0], k * 3); k++
    }
    g.setAttribute('a', new THREE.InstancedBufferAttribute(A, 4))
    g.setAttribute('b', new THREE.InstancedBufferAttribute(B, 3))
    g.instanceCount = k
    const m = new THREE.Mesh(g, lit(
      /* glsl */ `attribute vec4 a; attribute vec3 b; uniform float uTime,uSnow; uniform vec2 uWind; uniform float uBreeze; uniform sampler2D uNoise; varying vec3 vP,vN; varying float vT,vR,vReed;
      void main(){ float t=position.y; float hs=mix(1.0-0.80*smoothstep(0.15,0.9,uSnow),1.0,b.z*0.75+step(0.93,b.y)*0.4); float h=a.z*hs;
        float cs=cos(a.w), sn=sin(a.w);
        float gust=texture2D(uNoise,a.xy*0.028-vec2(uTime*0.018*(0.5+uBreeze),uTime*0.008)).r-0.42;
        float bend=(0.25+0.3*b.y)*h + (gust*1.5+0.10*sin(uTime*2.3+b.y*30.0))*h*(0.35+uBreeze);
        vec3 p=vec3(a.x,-0.02,a.y); p.xz+=vec2(cs,sn)*position.x*b.x*(1.0+b.z*0.6); p.y+=t*h*(1.0-0.22*t);
        p.xz+=vec2(sn,-cs)*0.45*bend*t*t+vec2(0.8,0.3)*bend*t*t*0.6;
        vP=p; vN=normalize(vec3(sn*0.6+position.x*0.8,0.75,-cs*0.6)); vT=t; vR=b.y; vReed=b.z;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);} `,
      /* glsl */ `varying vec3 vP,vN; varying float vT,vR,vReed;
      void main(){ float d=length(vP-cameraPosition);
        vec3 alb=mix(vec3(0.020,0.040,0.013),mix(vec3(0.090,0.135,0.040),vec3(0.16,0.145,0.060),vR*vR),vT);
        alb=mix(alb,vec3(0.17,0.13,0.07)*(0.4+vT),vReed*0.7);
        alb=mix(alb,vec3(0.78,0.85,0.95),smoothstep(0.25,0.95,uSnow)*smoothstep(0.35,1.0,vT)*(0.45+0.5*vR));
        vec3 n=normalize(vN); vec3 V=normalize(cameraPosition-vP);
        float kl=clamp(dot(n,uKeyDir)*0.6+0.4,0.0,1.0);
        float trans=pow(max(dot(-V,uKeyDir),0.0),4.0)*vT;
        vec3 c=alb*(uAmb*(0.45+0.75*vT)+uKeyCol*(kl*(0.35+0.65*vT)+trans*1.2)+lampLight(vP,n,0.75)*(0.35+0.8*vT));
        gl_FragColor=vec4(applyFog(c,d),1.0);} `, this.u, { side: THREE.DoubleSide }))
    m.frustumCulled = false
    this.near.add(m)
  }

  private water() {
    const g = new THREE.PlaneGeometry(POND.rx * 2.5, POND.rz * 2.5); g.rotateX(-Math.PI / 2)
    const m = new THREE.Mesh(g, lit(
      /* glsl */ `varying vec3 vP; void main(){ vP=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0);} `,
      /* glsl */ `varying vec3 vP; uniform sampler2D uEnv; uniform mat4 uEnvVP; uniform float uRain,uIce,uBreeze;
      vec2 rings(vec2 p,float t){ vec2 s=vec2(0.0); for(int l=0;l<3;l++){ vec2 q=p*(1.6+float(l)*0.9)+float(l)*3.7; vec2 c=floor(q);
          float h=fract(sin(dot(c,vec2(41.3,289.1))+float(l)*7.0)*45758.5); float cyc=t*(0.7+h*0.5)+h*9.0; float k=floor(cyc); float f=fract(cyc);
          vec2 o=vec2(fract(sin(dot(c+k*1.7,vec2(127.1,311.7)))*43758.5),fract(sin(dot(c+k*2.3,vec2(269.5,183.3)))*43758.5))*0.6+0.2;
          vec2 e=fract(q)-o; float r=length(e); float w=sin((r-f*0.42)*58.0)*exp(-pow((r-f*0.42)*13.0,2.0))*(1.0-f)*step(h,uRain); s+=e/(r+1e-3)*w; } return s; }
      void main(){ float s=pond(vP.xz); if(s>0.12) discard;
        vec3 V=normalize(vP-cameraPosition); float d=length(vP-cameraPosition);
        vec2 q=vP.xz; vec4 a=texture(uNoise,q*0.10+vec2(uTime*0.006,uTime*0.004)), b=texture(uNoise,q*vec2(0.42,0.62)-vec2(uTime*0.013,uTime*0.009));
        vec2 rg=rings(q,uTime)*step(0.01,uRain); vec2 rip=((a.xy-0.5)*0.050+(b.zw-0.5)*0.034)*(0.35+1.3*uBreeze); rip+=rg*0.13;
        rip*=(1.0-0.9*uIce)*(0.25+0.75*exp(-max(d-3.0,0.0)*0.16)); rip+=(texture(uNoise,q*0.9).xy-0.5)*0.030*uIce;
        vec3 n=normalize(vec3(rip.x,1.0,rip.y));
        vec3 R=reflect(V,n); R.y=abs(R.y)*1.75+0.015; R=normalize(R);
        vec4 cp=uEnvVP*vec4(R,0.0); vec2 uv=cp.xy/cp.w*0.5+0.5;
        vec3 ref=vec3(0.0); float blur=0.004+0.020*uIce;
        for(int i=0;i<5;i++){ float o=float(i)-2.0; ref+=texture(uEnv,clamp(uv+vec2(o*blur*0.35,o*blur),0.002,0.998)).rgb; } ref/=5.0; float lum=dot(ref,vec3(0.25,0.6,0.15)); ref/=1.0+lum*mix(0.95,0.0,uNight);
        float F=0.04+0.96*pow(1.0-max(dot(-V,n),0.0),4.0); F=mix(F,1.0,mix(0.18,0.62,uNight));
        vec3 deep=vec3(0.004,0.010,0.013)+uAmb*vec3(0.035,0.055,0.060);
        vec3 c=mix(deep,ref,clamp(F,0.0,1.0)*mix(0.96,0.6,uIce));
        // lanterns drawn out across the surface
        c+=(uAmb*0.9+uHor*0.5+vec3(0.012,0.016,0.022))*max(rg.x+rg.y*1.4,0.0)*0.55*exp(-d*0.05);
        for(int i=0;i<6;i++){ vec3 L=uLamps[i].xyz; vec3 M=vec3(L.x,2.0*vP.y-L.y,L.z); vec3 to=normalize(M-cameraPosition);
          vec2 e=vec2(dot(V-to,normalize(vec3(-to.z,0.0,to.x))),V.y-to.y)+rip*vec2(0.55,1.6);
          c+=LAMP*uLampOn*uLamps[i].w*(exp(-e.x*e.x*9000.0-e.y*e.y*520.0)*1.5+exp(-e.x*e.x*900.0-e.y*e.y*70.0)*0.09); }
        // ice with drifted snow
        float fl=smoothstep(0.50,0.66,a.b*0.6+b.r*0.4+0.08*uSnow)*uIce*uSnow; vec3 un=vec3(0.0,1.0,0.0);
        vec3 ice=vec3(0.75,0.84,0.93)*(uAmb+uKeyCol*max(uKeyDir.y,0.0)+lampLight(vP,un,0.3)); c=mix(c,ice*0.55,uIce*0.16); c=mix(c,ice,fl*0.85);
        c*=smoothstep(0.10,-0.05,s)*0.35+0.65;
        gl_FragColor=vec4(applyFog(c,d),1.0);} `, { ...this.u, uEnv: this.env, uEnvVP: this.envVP }))
    m.position.set(POND.x, WATER_Y, POND.z)
    this.near.add(m)
  }

  private stones() {
    const ico = new THREE.IcosahedronGeometry(1, 6); ico.deleteAttribute('uv'); ico.deleteAttribute('normal')
    const g = mergeVertices(ico), n = makeNoise2(77), P = g.attributes.position as THREE.BufferAttribute
    const v = new THREE.Vector3()
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const s = 1 + n(v.x * 1.4 + 5, v.y * 1.4 + v.z * 1.7) * 0.24; P.setXYZ(i, v.x * s, v.y * s * 0.62, v.z * s) }
    g.computeVertexNormals()
    const r = rng(8), N = 46
    const m = new THREE.InstancedMesh(g, lit(
      /* glsl */ `varying vec3 vP,vN; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.0); vP=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w;} `,
      /* glsl */ `varying vec3 vP,vN; void main(){ vec3 n=normalize(vN); float d=length(vP-cameraPosition); float t=texture(uNoise,vP.xz*0.9+vP.y).r;
        vec3 alb=mix(vec3(0.045,0.048,0.052),vec3(0.13,0.125,0.115),t); float wet=smoothstep(0.08,-0.08,vP.y); alb*=1.0-0.5*wet;
        alb=mix(alb,vec3(0.80,0.87,0.95),smoothstep(0.35,0.75,n.y+0.25*t)*smoothstep(0.15,0.6,uSnow)*(1.0-wet));
        vec3 c=alb*(uAmb*(0.6+0.5*n.y)+uKeyCol*max(dot(n,uKeyDir),0.0)+lampLight(vP,n,0.12));
        gl_FragColor=vec4(applyFog(c,d),1.0);} `, this.u), N)
    const o = new THREE.Object3D()
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 6.283 + (r() - 0.5) * 0.12, k = 1 + 0.075 * Math.sin(a * 3 + 0.6) + 0.045 * Math.sin(a * 5 - 1) + 0.05 + r() * 0.05, s = 0.10 + Math.pow(r(), 2.2) * 0.38
      o.position.set(POND.x + Math.cos(a) * k * POND.rx, -0.07, POND.z + Math.sin(a) * k * POND.rz); o.rotation.set(r() * 0.4, r() * 6, r() * 0.4); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix)
    }
    m.frustumCulled = false
    this.near.add(m)
  }

  private props() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a6250, roughness: 0.78 })
    const iron = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6, metalness: 0.4 })
    const snow = new THREE.MeshStandardMaterial({ color: 0xdfe8f3, roughness: 1 })
    const box = (p: THREE.Object3D, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0, ry = 0) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.set(rx, ry, rz); p.add(b); return b
    }
    const chair = () => {
      const g = new THREE.Group(), cap = new THREE.Group()
      for (let i = 0; i < 6; i++) box(g, wood, 0.56, 0.022, 0.085, 0, 0.36 - i * 0.024, -0.26 + i * 0.1, 0.24)
      for (let i = 0; i < 7; i++) { const s = (i - 3) / 3, h = 0.86 - s * s * 0.17; box(g, wood, 0.076, h, 0.02, s * 0.255, 0.22 + h * 0.47, 0.37 + h * 0.20, 0.42, -s * 0.045) }
      box(g, wood, 0.6, 0.06, 0.025, 0, 0.62, 0.50, 0.42)
      for (const s of [-1, 1]) {
        box(g, wood, 0.135, 0.024, 0.78, s * 0.36, 0.565, 0.06, 0.02)
        box(g, wood, 0.028, 0.56, 0.09, s * 0.33, 0.28, -0.26)
        box(g, wood, 0.028, 0.10, 0.95, s * 0.30, 0.22, 0.16, 0.24)
        box(g, wood, 0.028, 0.50, 0.07, s * 0.33, 0.33, 0.40)
        const c = box(cap, snow, 0.15, 0.035, 0.76, s * 0.36, 0.592, 0.06, 0.02); c.scale.x = 0.95
      }
      box(cap, snow, 0.55, 0.05, 0.5, 0, 0.345, -0.02, 0.24)
      for (let i = 0; i < 7; i++) { const s = (i - 3) / 3, h = 0.86 - s * s * 0.17; box(cap, snow, 0.074, 0.028, 0.04, s * 0.285, 0.22 + h * 0.935, 0.37 + h * 0.395, 0.42) }
      this.snowCaps.push(cap); g.add(cap)
      return g
    }
    const c1 = chair(); c1.add(throwBlanket()); c1.position.set(1.32, 0, -3.02); c1.rotation.y = 0.16
    const c2 = chair(); c2.position.set(2.42, 0, -3.2); c2.rotation.y = 0.40
    this.near.add(c1, c2)
    // side table with a mug
    const table = new THREE.Group()
    for (let i = 0; i < 5; i++) box(table, wood, 0.46, 0.022, 0.085, 0, 0.44, -0.19 + i * 0.095)
    for (const x of [-0.18, 0.18]) for (const z of [-0.16, 0.16]) box(table, wood, 0.035, 0.44, 0.035, x, 0.22, z)
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.038, 0.09, 24), new THREE.MeshStandardMaterial({ color: 0xc9bda8, roughness: 0.55 }))
    mug.position.set(0.14, 0.497, 0.09)
    const ear = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.007, 8, 20), mug.material); ear.position.set(0.185, 0.497, 0.09)
    table.add(mug, ear); table.position.set(-1.62, 0, -3.0); table.rotation.y = 0.25
    table.add(this.radio); this.radio.position.set(-.065,.453,0);this.radio.scale.setScalar(1.15)
    this.near.add(table)

    const glowTex = radial()
    LANTERNS.forEach(([x, y, z], i) => {
      const g = new THREE.Group(), s = i === 0 ? 0.82 : 1.15
      box(g, iron, 0.17, 0.02, 0.17, 0, -0.14, 0); box(g, iron, 0.18, 0.02, 0.18, 0, 0.13, 0)
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.125, 0.075, 4), iron); roof.position.y = 0.175; roof.rotation.y = Math.PI / 4; g.add(roof)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.006, 6, 20), iron); ring.position.y = 0.245; g.add(ring)
      for (const a of [-1, 1]) for (const b of [-1, 1]) box(g, iron, 0.012, 0.27, 0.012, a * 0.077, 0, b * 0.077)
      const wm = new THREE.MeshBasicMaterial({ color: 0xffffff }); this.warm.push(wm)
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 16), wm); flame.scale.set(0.8, 2.0, 0.8); flame.position.y = -0.035; g.add(flame)
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.055, 16), new THREE.MeshStandardMaterial({ color: 0xf1d9b0, emissive: 0xff9a40, emissiveIntensity: 0.6 })); candle.position.y = -0.105; g.add(candle)
      const cap = new THREE.Group(); const k = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.06, 4), snow); k.position.y = 0.195; k.rotation.y = Math.PI / 4; cap.add(k); g.add(cap); this.snowCaps.push(cap)
      g.position.set(x, y, z); g.scale.setScalar(s); g.rotation.y = i * 0.7
      if (i) box(g, iron, 0.02, 0.16, 0.02, 0, -0.2, 0)
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffa050 }))
      sp.scale.setScalar(1.15); sp.position.set(x, y - 0.02, z); this.glows.push(sp)
      this.near.add(g, sp)
      if (i < 3) { const p = new THREE.PointLight(0xff9a48, 1, 7, 1.9); p.position.set(x, y + 0.05, z + 0.02); this.points.push(p); this.near.add(p) }
    })

    // the fire lights the chairs too
    const fl = new THREE.PointLight(0xff8a3c, 1, 8, 1.7); fl.position.set(FIRE[0], FIRE[1] + 0.1, FIRE[2]); this.points.push(fl); this.near.add(fl)
    // String of bulbs from tree to tree
    const strand = (a: THREE.Vector3, b: THREE.Vector3, sag: number, n: number) => {
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 60; i++) { const t = i / 60, p = a.clone().lerp(b, t); p.y -= sag * 4 * t * (1 - t); pts.push(p) }
      const curve = new THREE.CatmullRomCurve3(pts)
      this.near.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.006, 5), iron))
      const wm = new THREE.MeshBasicMaterial({ color: 0xffffff }); this.warm.push(wm)
      const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.030, 12, 12), wm, n), o = new THREE.Object3D()
      for (let i = 0; i < n; i++) {
        o.position.copy(curve.getPoint((i + 0.5) / n)); o.position.y -= 0.05; o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix)
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffa050 }))
        s.scale.setScalar(0.36); s.position.copy(o.position); this.glows.push(s); this.near.add(s)
      }
      bulbs.frustumCulled = false
      this.near.add(bulbs)
    }
    strand(new THREE.Vector3(-7.4, 4.3, -8.6), new THREE.Vector3(8.6, 4.5, -9.6), 1.35, 17)
  }

  private makeSteam() {
    const N = 26, g = new THREE.BufferGeometry(), r = rng(2), s = new Float32Array(N)
    for (let i = 0; i < N; i++) s[i] = r()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(s, 1))
    const m = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `attribute float seed; uniform float uTime,uPx,uBreeze; varying float vA; void main(){ float f=fract(seed+uTime*0.16); vec3 p=vec3(-1.46,0.56,-2.94); p.y+=f*0.34; p.x+=sin(f*5.0+seed*20.0)*0.02*f+uBreeze*f*f*0.30; vA=smoothstep(0.0,0.15,f)*(1.0-f); vec4 mv=viewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=uPx*(34.0+110.0*f)/-mv.z; } `,
      fragmentShader: /* glsl */ `uniform vec3 uAmb; uniform float uLampOn; varying float vA; void main(){ vec2 q=gl_PointCoord*2.0-1.0; float r=dot(q,q); if(r>1.0) discard; float k=(1.0-r)*(1.0-r); gl_FragColor=vec4((vec3(1.0,0.62,0.32)*0.055*uLampOn+uAmb*0.10)*vA*k,1.0);} `,
    }))
    m.frustumCulled = false
    return m
  }

  /** Every place gets its own skyline. */
  build(seed: number, relief: number, flora: Flora, cold: boolean) {
    for (const t of [this.terrain, ...this.trees]) {
      if (!t) continue
      this.far.remove(t)
      t.geometry.dispose()
      for (const material of Array.isArray(t.material) ? t.material : [t.material]) material.dispose()
    }
    this.trees = []
    this.terrain = this.makeTerrain(seed, relief, flora)
    this.far.add(this.terrain)
    this.plant(seed, relief, flora, cold)
  }

  private makeTerrain(seed: number, relief: number, flora: Flora) {
    const A = 420, R = 84, n = makeNoise2(seed), pos = new Float32Array((A + 1) * (R + 1) * 3), idx: number[] = []
    const fbm = (x: number, z: number, oct: number) => { let v = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { v += a * n(x * f + i * 17.1, z * f - i * 9.3); a *= 0.5; f *= 2.03 } return v }
    const ridge = (x: number, z: number) => { let v = 0, a = 0.55, f = 1, w = 1; for (let i = 0; i < 6; i++) { let q = 1 - Math.abs(n(x * f + i * 31.7, z * f + i * 11.9)) * 1.25; q = Math.max(0, q); q *= q; v += a * q * w; w = Math.min(1, q * 1.5); a *= 0.5; f *= 2.07 } return v }
    const gap = (n(3.3, 8.1) * 0.5)
    for (let j = 0; j <= R; j++) {
      const r = 24 * Math.pow(2600 / 24, j / R)
      for (let i = 0; i <= A; i++) {
        const a = (i / A) * Math.PI * 2, x = Math.sin(a) * r, z = -Math.cos(a) * r
        let off = a > Math.PI ? a - Math.PI * 2 : a
        off -= gap
        const valley = 1 - 0.45 * Math.exp(-(off * off) / 0.06)
        const near = THREE.MathUtils.smoothstep(r, 40, 260), farK = THREE.MathUtils.smoothstep(r, 230, 1250)
        const hills = (fbm(x * 0.0065, z * 0.0065, 4) + 0.42) * (9 + 26 * relief) * near
        const peaks = Math.pow(ridge(x * 0.00118 + 5, z * 0.00118), 1.12) * 400 * Math.pow(relief, 0.8) * farK * valley
        const y = -0.5 + Math.max(0, hills) + peaks
        pos.set([x, y, z], (j * (A + 1) + i) * 3)
        if (j < R && i < A) { const p = j * (A + 1) + i; idx.push(p, p + A + 1, p + 1, p + 1, p + A + 1, p + A + 2) }
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals()
    const m = new THREE.Mesh(g, lit(
      /* glsl */ `varying vec3 vP,vN; void main(){ vP=position; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0);} `,
      /* glsl */ `varying vec3 vP,vN; uniform float uAlpine; void main(){ vec3 n=normalize(vN); if(n.y<0.0) n=-n; float d=length(vP-cameraPosition);
        vec4 t=texture(uNoise,vP.xz*0.0042), t2=texture(uNoise,vP.xz*0.021+vP.y*0.006);
        n=normalize(n+vec3(t2.x-0.5,0.0,t2.y-0.5)*0.55);
        float hgt=vP.y;
        vec3 rock=mix(vec3(0.030,0.034,0.040),vec3(0.085,0.082,0.080),t2.b);
        vec3 veg=mix(vec3(0.010,0.020,0.014),vec3(0.028,0.042,0.022),t.g);
        float tree=smoothstep(170.0,70.0,hgt+(t.r-0.5)*120.0);
        vec3 alb=mix(rock,veg,tree);
        float line=mix(420.0,-60.0,uAlpine); float az=atan(vP.x,-vP.z); float gul=texture(uNoise,vec2(az*2.3,hgt*0.0011)).r*0.6+texture(uNoise,vec2(az*8.0+hgt*0.0007,hgt*0.0034)).g*0.4; 
        float sn=smoothstep(line-60.0,line+90.0,hgt+(t.b-0.5)*150.0)*smoothstep(0.36,0.62,n.y+(gul-0.5)*0.85);
        sn*=1.0-tree*0.72*(1.0-0.45*uSnow); sn=max(sn,uSnow*0.55*smoothstep(0.55,0.9,n.y)*(1.0-tree*0.6));
        alb=mix(alb,vec3(0.72,0.80,0.90),sn);
        float kl=max(dot(n,uKeyDir),0.0);
        vec3 c=alb*(uAmb*(0.55+0.55*n.y)+uKeyCol*kl*1.15);
        gl_FragColor=vec4(applyFog(c,d),1.0);} `, this.u, { side: THREE.DoubleSide }))
    m.frustumCulled = false
    void flora
    return m
  }

  private tex(kind: Flora | 'bare', i: number) {
    const k = kind + i
    if (!this.texCache.has(k)) this.texCache.set(k, treeTexture(kind, 40 + i * 13))
    return this.texCache.get(k)!
  }

  private plant(seed: number, relief: number, flora: Flora, cold: boolean) {
    const r = rng(seed + 5)
    const kinds: (Flora | 'bare')[] = flora === 'conifer' ? ['conifer', 'conifer', 'conifer', cold ? 'bare' : 'broadleaf'] : flora === 'palm' ? ['palm', 'palm', 'broadleaf', 'broadleaf'] : cold ? ['bare', 'bare', 'conifer', 'bare'] : ['broadleaf', 'broadleaf', 'broadleaf', 'conifer']
    const slots: [number, number, number, number][][] = kinds.map(() => [])
    const add = (x: number, z: number, h: number, k = Math.floor(r() * 4)) => slots[k].push([x, z, h, r()])
    // two that frame the view and carry the lights
    add(-8.1, -8.6, 9.5 + r() * 2, 0); add(9.6, -9.8, 8 + r() * 2, 1); add(-11.5, -13, 12, 2); add(13.5, -15.5, 10.5, 0); add(-6.6, -16.5, 5.5, 1)
    for (let i = 0; i < 300; i++) {
      const a = r() * 6.283, x = Math.sin(a), z = -Math.cos(a)
      const off = Math.abs(a > Math.PI ? a - 6.283 : a)
      const R = 17 + 60 * Math.pow(r(), 0.7) + (off < 0.5 ? 24 * (1 - off / 0.5) : 0)
      const da = Math.abs((a > Math.PI ? a - 6.283 : a) - CABIN.a)
      if (da < 0.16 && R < CABIN.R + 7) continue // keep the cabin in sight
      const h = (4 + r() * 7) * (off < 0.42 ? 0.55 + 0.5 * (off / 0.42) : 1)
      add(x * R, z * R, h, flora === 'conifer' ? (r() < 0.93 ? Math.floor(r() * 3) : 3) : Math.floor(r() * 4))
    }
    void relief
    kinds.forEach((kind, i) => {
      const s = slots[i].sort((a, b) => Math.hypot(b[0], b[1]) - Math.hypot(a[0], a[1]))
      if (!s.length) return
      const q = new THREE.PlaneGeometry(1, 1); q.translate(0, 0.5, 0)
      const g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv)
      g.setAttribute('a', new THREE.InstancedBufferAttribute(new Float32Array(s.flat()), 4)); g.instanceCount = s.length
      const m = new THREE.Mesh(g, lit(
        /* glsl */ `attribute vec4 a; uniform float uTime,uBreeze; varying vec2 vUv; varying vec3 vP; varying float vH;
        void main(){ vUv=uv; if(a.w>0.5) vUv.x=1.0-vUv.x; vec3 c=vec3(a.x,-0.15,a.y); vec2 f=normalize(cameraPosition.xz-c.xz); vec2 rt=vec2(f.y,-f.x);
          float w=a.z*${kind === 'broadleaf' || kind === 'bare' ? '1.05' : kind === 'palm' ? '0.62' : '0.5'}*(0.85+0.3*fract(a.w*7.0)); float sw=sin(uTime*(0.7+a.w*0.5)+a.x)*0.012*(0.4+2.2*uBreeze)*position.y*position.y*a.z;
          vec3 p=c+vec3(rt.x,0.0,rt.y)*(position.x*w+sw)+vec3(0.0,position.y*a.z,0.0); vP=p; vH=position.y; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);} `,
        /* glsl */ `uniform sampler2D uTex; varying vec2 vUv; varying vec3 vP; varying float vH;
        void main(){ vec4 t=texture(uTex,vUv); float al=clamp((t.a-0.5)/max(fwidth(t.a),0.02)+0.5,0.0,1.0); if(al<0.05) discard; t.rg/=max(t.a,0.01);
          float d=length(vP-cameraPosition); vec3 base=${kind === 'bare' ? 'vec3(0.050,0.043,0.038)' : kind === 'conifer' ? 'mix(vec3(0.010,0.022,0.017),vec3(0.038,0.062,0.040),t.r)' : 'mix(vec3(0.014,0.026,0.010),vec3(0.150,0.200,0.062),t.r)'};
          vec4 tb=texture(uTex,vUv+vec2(0.0,-0.004),2.6); float load=mix(t.g,clamp(tb.g/max(tb.a,0.2)*1.55,0.0,1.0),0.72); float sn=smoothstep(0.86-uSnow*0.80,1.22-uSnow*0.78,load)*smoothstep(0.08,0.3,uSnow); vec3 alb=mix(base*(0.35+t.r),vec3(0.70,0.80,0.93)*(0.50+0.50*mix(t.r,tb.r/max(tb.a,0.2),0.6)),sn*0.94);
          vec3 f=normalize(vec3(cameraPosition.x-vP.x,1.2,cameraPosition.z-vP.z)); vec3 n=normalize(f+vec3((vUv.x-0.5)*1.4*f.z,0.0,-(vUv.x-0.5)*1.4*f.x));
          float kl=clamp(dot(n,uKeyDir)*0.65+0.35,0.0,1.0); kl+=0.55*t.r*pow(max(dot(normalize(vP-cameraPosition),uKeyDir),0.0),3.0);
          vec3 c=alb*(uAmb*(0.45+0.6*vH)+uKeyCol*kl*0.9+lampLight(vP,n,0.8)*1.25);
          gl_FragColor=vec4(applyFog(c,d),al);} `, { ...this.u, uTex: { value: this.tex(kind, i) } }, { side: THREE.DoubleSide, alphaToCoverage: true }))
      m.frustumCulled = false
      this.trees.push(m); this.far.add(m)
    })
  }
}

export function radial() {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(0.12, 'rgba(255,255,255,.22)'); g.addColorStop(0.4, 'rgba(255,255,255,.05)'); g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g; x.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}
