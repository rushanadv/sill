import * as THREE from 'three'

/* A sitting cat, modelled as a distance field, meshed once and covered in real strands of fur. */
type V = [number, number, number]
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
const ell = (p: V, c: V, r: V) => { const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2], k0 = Math.hypot(x, y, z), k1 = Math.hypot(x / r[0], y / r[1], z / r[2]); return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1 }
const cap = (p: V, a: V, b: V, ra: number, rb: number) => { const d: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q: V = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], t = Math.max(0, Math.min(1, (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]))); return Math.hypot(q[0] - d[0] * t, q[1] - d[1] * t, q[2] - d[2] * t) - (ra + (rb - ra) * t) }

const bodyField = (p: V) => {
  const m: V = [Math.abs(p[0]), p[1], p[2]]
  let d = ell(p, [0, 0.082, 0.018], [0.088, 0.086, 0.086])
  d = smin(d, ell(m, [0.066, 0.056, -0.004], [0.046, 0.058, 0.072]), 0.035)
  d = smin(d, cap(p, [0, 0.11, 0.008], [0, 0.226, -0.030], 0.074, 0.050), 0.05)
  d = smin(d, ell(p, [0, 0.17, -0.052], [0.046, 0.06, 0.042]), 0.04)
  d = smin(d, cap(p, [0, 0.225, -0.032], [0, 0.285, -0.046], 0.044, 0.038), 0.03)
  d = smin(d, cap(m, [0.028, 0.16, -0.066], [0.029, 0.014, -0.088], 0.022, 0.017), 0.02)
  return smin(d, ell(m, [0.074, 0.014, -0.056], [0.022, 0.015, 0.036]), 0.015)
}
const headField = (p: V) => {
  const m: V = [Math.abs(p[0]), p[1], p[2]]
  let d = ell(p, [0, 0, 0], [0.056, 0.048, 0.052])
  d = smin(d, ell(m, [0.030, -0.014, -0.014], [0.030, 0.027, 0.032]), 0.02)
  d = smin(d, ell(p, [0, -0.014, -0.046], [0.022, 0.017, 0.020]), 0.015)
  const e: V = [m[0], m[1], p[2] * 2.1]
  return smin(d, cap(e, [0.034, 0.030, 0.004], [0.050, 0.083, 0.012], 0.0265, 0.0040) * 0.7, 0.010)
}

/** Naive surface nets: small, smooth and quick enough to run while the scene is being built. */
function mesh(f: (p: V) => number, lo: V, hi: V, s: number) {
  const n = lo.map((l, i) => Math.ceil((hi[i] - l) / s) + 1), [X, Y, Z] = n, at = (i: number, j: number, k: number) => i + X * (j + Y * k)
  const g = new Float32Array(X * Y * Z), id = new Int32Array(X * Y * Z).fill(-1), pos: number[] = [], nor: number[] = [], idx: number[] = []
  for (let k = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) g[at(i, j, k)] = f([lo[0] + i * s, lo[1] + j * s, lo[2] + k * s])
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    let c = 0, x = 0, y = 0, z = 0
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) {
      const u = g[at(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))], e = a | b, v = g[at(i + (e & 1), j + ((e >> 1) & 1), k + (e >> 2))]
      if (u < 0 !== v < 0) { const t = u / (u - v); x += (a & 1) + (b === 1 ? t : 0); y += ((a >> 1) & 1) + (b === 2 ? t : 0); z += (a >> 2) + (b === 4 ? t : 0); c++ }
    }
    if (!c) continue
    const p: V = [lo[0] + (i + x / c) * s, lo[1] + (j + y / c) * s, lo[2] + (k + z / c) * s], h = s * 0.7
    id[at(i, j, k)] = pos.length / 3; pos.push(...p)
    const q = [f([p[0] + h, p[1], p[2]]) - f([p[0] - h, p[1], p[2]]), f([p[0], p[1] + h, p[2]]) - f([p[0], p[1] - h, p[2]]), f([p[0], p[1], p[2] + h]) - f([p[0], p[1], p[2] - h])], l = Math.hypot(...q) || 1
    nor.push(q[0] / l, q[1] / l, q[2] / l)
  }
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const a = g[at(i, j, k)] < 0
    const quad = (p: number, q: number, r: number, t: number, flip: boolean) => { if (Math.min(p, q, r, t) < 0) return; if (flip) idx.push(p, r, q, p, t, r); else idx.push(p, q, r, p, r, t) }
    if (a !== g[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !a)
    if (a !== g[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !a)
    if (a !== g[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !a)
  }
  const b = new THREE.BufferGeometry()
  b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); b.setIndex(idx)
  return b
}

function tailGeo() {
  const cv = new THREE.CatmullRomCurve3([[0.02, 0.03, 0.082], [0.075, 0.020, 0.108], [0.135, 0.017, 0.098], [0.180, 0.017, 0.066], [0.205, 0.022, 0.026], [0.200, 0.040, -0.004]].map((p) => new THREE.Vector3(...(p as V))))
  const N = 44, R = 14, fr = cv.computeFrenetFrames(N), pos: number[] = [], nor: number[] = [], idx: number[] = []
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = cv.getPointAt(t), r = 0.0155 * (1 - 0.22 * t) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.9) / 0.1), 2)))
    for (let k = 0; k <= R; k++) { const a = (k / R) * 6.2832, d = fr.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(fr.binormals[i], Math.sin(a)); pos.push(p.x + d.x * r, p.y + d.y * r, p.z + d.z * r); nor.push(d.x, d.y, d.z); if (i < N && k < R) { const q = i * (R + 1) + k; idx.push(q, q + 1, q + R + 1, q + 1, q + R + 2, q + R + 1) } }
  }
  const b = new THREE.BufferGeometry()
  b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); b.setIndex(idx)
  return b
}

export type CatLight = { uCandleP: THREE.IUniform; uCandleC: THREE.IUniform; uLampP: THREE.IUniform; uLampC: THREE.IUniform; uSkyC: THREE.IUniform }
const LAYERS = 18
let cache: [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry] | null = null

export function makeCat(light: CatLight, noise: THREE.IUniform) {
  cache ??= [mesh(bodyField, [-0.13, -0.012, -0.14], [0.13, 0.35, 0.13], 0.0075), mesh(headField, [-0.085, -0.075, -0.09], [0.085, 0.112, 0.08], 0.0052), tailGeo()]
  const fur = (base: THREE.BufferGeometry, part: number, len: number) => {
    const g = new THREE.InstancedBufferGeometry(); g.index = base.index
    g.setAttribute('position', base.attributes.position); g.setAttribute('normal', base.attributes.normal)
    g.setAttribute('layer', new THREE.InstancedBufferAttribute(Float32Array.from({ length: LAYERS }, (_, i) => i / (LAYERS - 1)), 1)); g.instanceCount = LAYERS
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...light, uNoise: noise, uLen: { value: len } }, side: THREE.DoubleSide, defines: { PART: part },
      vertexShader: /* glsl */ `attribute float layer; uniform float uLen; varying vec3 vO,vN,vW,vON; varying float vL;
        void main(){ vL=layer; vO=position; vON=normal; float l=uLen; 
          #if PART==1
            l*=1.0-0.72*smoothstep(0.036,0.070,position.y);
          #endif
          vec3 n=normalize(normal+vec3(0.0,-0.55,0.10)*layer*layer); vec3 p=position+n*l*layer; vec4 w=modelMatrix*vec4(p,1.0); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; } `,
      fragmentShader: /* glsl */ `uniform sampler2D uNoise; uniform vec3 uCandleP,uCandleC,uLampP,uLampC,uSkyC; varying vec3 vO,vN,vW,vON; varying float vL;
        float h3(vec3 p){ return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.55); }
        void main(){ vec3 q=vO*vec3(430.0,330.0,430.0)+(texture(uNoise,vO.xy*3.1+vO.z).xyz-0.5)*3.0; vec3 c=floor(q); float h=h3(c); vec3 f=fract(q)-0.5;
          float clump=texture(uNoise,vO.xy*6.0+vO.zz*4.0).g; if(vL>0.02 && vL>(0.35+0.65*h)*(0.62+0.75*clump)*(1.12-1.3*dot(f,f))) discard;
          vec3 n=normalize(vN), V=normalize(cameraPosition-vW);
          float wob=(texture(uNoise,vO.xy*2.4+0.3).r-0.5);
          #if PART==0
            float band=sin(vO.y*118.0+abs(vO.x)*46.0+wob*9.0); float st=smoothstep(0.05,0.75,band)*smoothstep(0.004,0.03,abs(vO.x)); st=max(st,smoothstep(0.015,0.004,abs(vO.x+wob*0.012))*smoothstep(-0.02,0.02,vO.z));
          #elif PART==1
            float st=smoothstep(0.25,0.8,sin(abs(vO.x)*300.0+wob*7.0))*smoothstep(-0.02,0.02,vO.y)*smoothstep(0.052,0.034,vO.y)*0.8; st=max(st,smoothstep(0.066,0.084,vO.y)*0.7);
          #else
            float st=smoothstep(-0.1,0.5,sin(length(vO.xz-vec2(0.1,0.0))*40.0+vO.x*130.0+wob*4.0)); 
          #endif
          vec3 alb=mix(vec3(0.200,0.128,0.078),vec3(0.040,0.027,0.020),st*0.9)*(0.72+0.5*h); alb=mix(alb,vec3(0.30,0.22,0.15),vL*vL*0.28);
          float ao=mix(0.22,1.0,vL)*(0.45+0.55*smoothstep(-0.02,0.10,vW.y+0.57)); 
          vec3 cv=uCandleP-vW; float cd=dot(cv,cv); vec3 cl=normalize(cv); float ck=pow(clamp(dot(n,cl)*0.62+0.38,0.0,1.0),1.6)/(0.05+cd*1.25);
          vec3 lv=uLampP-vW; float lk=pow(clamp(dot(n,normalize(lv))*0.6+0.4,0.0,1.0),1.4)/(0.6+dot(lv,lv)*0.5);
          float sk=clamp(-n.z*0.55+n.y*0.45+0.22,0.0,1.0);
          vec3 col=alb*ao*(uCandleC*ck+uLampC*lk+uSkyC*sk*0.9);
          // strands that stand against the light
          float rim=pow(1.0-abs(dot(n,V)),2.6)*(0.25+0.75*vL); col+=(alb*0.6+0.05)*rim*(uSkyC*(0.55+0.45*n.y)*1.15+uCandleC*smoothstep(-0.2,0.8,dot(n,cl))/(0.10+cd*2.0)*0.55);
          gl_FragColor=vec4(col,1.0); } ` }))
    return m
  }
  const all = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), tail = new THREE.Group()
  body.add(fur(cache[0], 0, 0.0125)); head.add(fur(cache[1], 1, 0.0090)); tail.add(fur(cache[2], 2, 0.0115))
  head.position.set(0, 0.318, -0.050); all.add(body, head, tail)
  return { all, body, head, tail }
}
