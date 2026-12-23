import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { rng } from './noise'

/* The parts of the garden that are alive: a fire, a cabin across the water, mist, fireflies. */
type U = Record<string, THREE.IUniform>
type Lit = (vs: string, fs: string, uniforms: U, extra?: Partial<THREE.ShaderMaterialParameters>) => THREE.ShaderMaterial
/** Position and strength of the fire. It takes the last place in the list of lamps. */
export const FIRE: [number, number, number, number] = [-0.32, 0.62, -3.55, 1.15]
export const CABIN = { x: -8.4, z: -37.5, a: -0.22, R: 38 }

const FULL = /* glsl */ `gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);`

export function fireBowl(u: U) {
  const g = new THREE.Group(), [x, , z] = FIRE, r = rng(21)
  const iron = new THREE.MeshStandardMaterial({ color: 0x23211f, roughness: 0.62, metalness: 0.45, side: THREE.DoubleSide })
  const prof = [[0.05, 0.12], [0.2, 0.13], [0.33, 0.2], [0.41, 0.31], [0.43, 0.36], [0.455, 0.365], [0.44, 0.35]].map(([a, b]) => new THREE.Vector2(a, b))
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), iron); bowl.position.set(x, 0, z); g.add(bowl)
  for (let i = 0; i < 3; i++) { const a = i * 2.09 + 0.4, leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 8), iron); leg.position.set(x + Math.cos(a) * 0.24, 0.08, z + Math.sin(a) * 0.24); leg.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25); g.add(leg) }
  // split logs, glowing where they touch
  for (let i = 0; i < 6; i++) {
    const L = 0.4 + r() * 0.16, geo = new THREE.CylinderGeometry(0.036 + r() * 0.014, 0.043 + r() * 0.012, L, 9, 6)
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u,
      vertexShader: /* glsl */ `varying vec3 vP; varying vec3 vN; void main(){ vec3 p=(modelMatrix*vec4(position,1.0)).xyz; vP=p; vN=normalize(mat3(modelMatrix)*normal); ${FULL} } `,
      fragmentShader: /* glsl */ `uniform sampler2D uNoise; uniform float uTime,uFire,uLampOn; uniform vec3 uAmb; varying vec3 vP,vN; void main(){ float n=texture(uNoise,vP.xy*2.3+vP.z).r, m=texture(uNoise,vP.zy*5.1+uTime*0.012).g; float in0=smoothstep(0.30,0.05,length(vP.xz-vec2(${x.toFixed(2)},${z.toFixed(2)})));
        float hot=smoothstep(0.44,0.64,m*0.75+n*0.25+in0*0.16)*(0.35+0.65*in0); vec3 c=vec3(0.045,0.032,0.024)*(0.4+n)*(uAmb*2.0+0.2*uFire*uLampOn); c+=vec3(2.6,0.62,0.10)*hot*(0.45+0.55*uFire)*uLampOn*(0.8+0.3*sin(uTime*2.0+n*30.0)); gl_FragColor=vec4(c,1.0);} ` }))
    const a = (i / 6) * 6.283 + r() * 0.4; m.position.set(x + Math.cos(a) * 0.10, 0.35 + (i % 3) * 0.038, z + Math.sin(a) * 0.10); m.rotation.set(1.18 * Math.sin(a), -a, 1.18 * Math.cos(a), 'YXZ'); g.add(m)
  }
  // three crossed tongues of flame, always turned to the visitor
  for (let i = 0; i < 3; i++) {
    const q = new THREE.PlaneGeometry(1, 1); q.translate(0, 0.5, 0)
    const f = new THREE.Mesh(q, new THREE.ShaderMaterial({ uniforms: { ...u, uK: { value: i } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `uniform float uK,uFire; varying vec2 vUv; void main(){ vUv=uv; vec3 c=vec3(${x.toFixed(2)}+(uK-1.0)*0.13,0.33,${z.toFixed(2)}+(uK-1.0)*0.05); vec2 f=normalize(cameraPosition.xz-c.xz); vec3 p=c+vec3(f.y,0.0,-f.x)*position.x*(0.74-0.10*abs(uK-1.0))+vec3(0.0,position.y*(0.70-0.20*abs(uK-1.0))*(0.35+0.65*uFire),0.0); ${FULL} } `,
      fragmentShader: /* glsl */ `uniform sampler2D uNoise; uniform float uTime,uK,uFire,uLampOn,uBreeze; varying vec2 vUv; void main(){ float y=vUv.y, x=(vUv.x-0.5)*2.0, t=uTime*(0.95+0.12*uK)+uK*7.3;
        float a=texture(uNoise,vec2(x*0.10+uK*0.3,y*0.13-t*0.21)).r-0.5, b=texture(uNoise,vec2(x*0.24+0.4,y*0.27-t*0.40)).g-0.5, d=texture(uNoise,vec2(x*0.5+uK,y*0.5-t*0.62)).b-0.5;
        x+=(a*3.6+b*2.0)*y*(0.7+0.5*uBreeze)+uBreeze*y*y*0.35; float w=0.62*pow(max(1.0-y,0.0),0.85)*smoothstep(-0.05,0.16,y)*(0.85+b*1.3);
        float body=smoothstep(w,w*0.25,abs(x)); float tear=smoothstep(-0.10,0.16,0.36-y*0.80+a*2.0+b*1.7+d*1.1); float f=body*tear*smoothstep(1.0,0.75,y)*smoothstep(0.0,0.07,y);
        float heat=f*(1.15-y*0.85); vec3 c=mix(vec3(0.50,0.055,0.006),vec3(0.80,0.25,0.030),smoothstep(0.1,0.55,heat)); c=mix(c,vec3(1.05,0.60,0.18),smoothstep(0.55,1.0,heat)); gl_FragColor=vec4(c*f*0.72*uLampOn*smoothstep(0.05,0.5,uFire),1.0);} ` }))
    f.frustumCulled = false; f.renderOrder = 6; g.add(f)
  }
  // sparks
  const N = 46, pg = new THREE.BufferGeometry(), s = new Float32Array(N * 3); for (let i = 0; i < s.length; i++) s[i] = r()
  pg.setAttribute('position', new THREE.BufferAttribute(s, 3))
  const sparks = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `uniform float uTime,uPx,uBreeze,uFire; varying float vA; void main(){ vec3 s=position; float f=fract(s.x+uTime*(0.13+0.14*s.y)); float k=floor(s.x+uTime*(0.13+0.14*s.y)); float h=fract(sin(k*12.99+s.z*78.2)*43758.5);
      vec3 p=vec3(${x.toFixed(2)},0.42,${z.toFixed(2)}); p.y+=f*(1.1+1.9*h)*(0.4+0.6*uFire); p.x+=(h-0.5)*0.34+sin(f*9.0+s.z*30.0)*0.10*f+uBreeze*f*f*1.3; p.z+=(s.z-0.5)*0.34+cos(f*7.0+s.x*40.0)*0.10*f; vA=(1.0-f)*(1.0-f)*step(0.35,h)*uFire; vec4 mv=viewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=uPx*(7.0+8.0*h)/-mv.z; } `,
    fragmentShader: /* glsl */ `uniform float uLampOn; varying float vA; void main(){ float r=length(gl_PointCoord*2.0-1.0); gl_FragColor=vec4(vec3(3.2,1.05,0.22)*smoothstep(1.0,0.0,r)*vA*uLampOn,1.0);} ` }))
  sparks.frustumCulled = false; sparks.renderOrder = 7; g.add(sparks)
  return g
}

/** Somebody else is awake across the water. */
export function cabin(u: U, lit: Lit) {
  const parts: THREE.BufferGeometry[] = []
  const put = (geo: THREE.BufferGeometry, kind: number, x = 0, y = 0, z = 0, rx = 0) => {
    const q = geo.index ? geo.toNonIndexed() : geo; q.rotateX(rx); q.translate(x, y, z); q.deleteAttribute('uv')
    q.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count).fill(kind), 1)); parts.push(q)
  }
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
  const L = 6.2, D = 4, H = 2.3, R = 4.1, sl = Math.atan2(R - H, D / 2), len = Math.hypot(D / 2, R - H) + 0.55
  const s = new THREE.Shape(); s.moveTo(-D / 2, 0); s.lineTo(D / 2, 0); s.lineTo(D / 2, H); s.lineTo(0, R); s.lineTo(-D / 2, H); s.closePath()
  const body = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false }); body.rotateY(Math.PI / 2); body.translate(-L / 2, 0, 0); put(body, 0)
  for (const k of [-1, 1]) put(box(L + 0.9, 0.14, len), 1, 0, (R + H) / 2 + 0.02, k * (D / 4 + 0.12), k * sl)
  put(box(0.62, 2.0, 0.62), 4, 1.7, R - 0.1, -0.35)
  for (const x of [-1.95, 1.75]) { put(box(1.2, 1.05, 0.06), 2, x, 1.36, D / 2 + 0.02); put(box(1.36, 0.09, 0.1), 3, x, 0.80, D / 2 + 0.05); put(box(1.36, 0.09, 0.1), 3, x, 1.92, D / 2 + 0.05); put(box(0.06, 1.05, 0.1), 3, x, 1.36, D / 2 + 0.04); put(box(1.2, 0.05, 0.1), 3, x, 1.36, D / 2 + 0.04) }
  put(box(0.95, 1.9, 0.08), 3, 0, 0.95, D / 2 + 0.03); put(box(0.5, 0.42, 0.06), 2, 0, 1.45, D / 2 + 0.06)
  put(box(2.2, 0.14, 1.3), 3, 0, 0.02, D / 2 + 0.6)
  const m = new THREE.Mesh(mergeGeometries(parts)!, lit(
    /* glsl */ `attribute float kind; varying vec3 vP,vN,vL; varying float vK; void main(){ vL=position; vP=(modelMatrix*vec4(position,1.0)).xyz; vN=normalize(mat3(modelMatrix)*normal); vK=kind; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0);} `,
    /* glsl */ `varying vec3 vP,vN,vL; varying float vK; void main(){ vec3 n=normalize(vN); float d=length(vP-cameraPosition); float g=texture(uNoise,vec2(vL.x*0.16,vL.y*1.3)+vL.z*0.1).r;
      float seam=abs(fract(vL.y*3.6)-0.5)*2.0; vec3 alb=vec3(0.095,0.060,0.038)*(0.55+g)*(0.45+0.55*smoothstep(1.0,0.55,seam));
      if(vK>0.5) alb=mix(vec3(0.050,0.050,0.055)*(0.5+g),vec3(0.80,0.87,0.95),smoothstep(0.12,0.5,uSnow)*smoothstep(0.25,0.6,n.y));
      if(vK>2.5) alb=mix(vec3(0.070,0.046,0.032),vec3(0.8,0.87,0.95),smoothstep(0.2,0.6,uSnow)*smoothstep(0.6,0.9,n.y)); if(vK>3.5) alb=mix(vec3(0.085,0.080,0.076)*(0.5+g),vec3(0.8,0.87,0.95),smoothstep(0.2,0.6,uSnow)*smoothstep(0.6,0.9,n.y));
      vec3 c=alb*(uAmb*(0.7+0.4*n.y)+uKeyCol*max(dot(n,uKeyDir),0.0));
      // light spilling from the windows onto the porch and the eaves
      float sp=exp(-abs(vL.z-2.2)*0.9)*(exp(-pow(vL.x+1.95,2.0)*0.7)+exp(-pow(vL.x-1.75,2.0)*0.7)); c+=alb*LAMP*sp*1.1*uLampOn*uNight;
      if(vK>1.5&&vK<2.5){ vec2 q=vec2(abs(vL.x)-1.85,vL.y-1.36); float in0=0.55+0.45*exp(-dot(q,q)*2.2)+0.25*(texture(uNoise,vL.xy*0.35).g-0.5); c=mix(uHor*0.35,vec3(1.55,0.74,0.23)*in0*in0*(0.8+0.35*smoothstep(0.2,0.6,vL.y-0.8)),(0.25+0.75*uNight)*uLampOn*(0.97+0.03*sin(uTime*1.7+vL.x))); }
      gl_FragColor=vec4(applyFog(c,d),1.0);} `, u))
  const g = new THREE.Group(); g.add(m); g.position.set(CABIN.x, -0.12, CABIN.z); g.rotation.y = 0.62
  // chimney smoke
  const N = 34, r = rng(6), pg = new THREE.BufferGeometry(), a = new Float32Array(N * 3); for (let i = 0; i < a.length; i++) a[i] = r()
  pg.setAttribute('position', new THREE.BufferAttribute(a, 3))
  const c = new THREE.Vector3(1.7, R + 0.95, -0.35).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.62).add(g.position)
  const smoke = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `uniform float uTime,uPx,uBreeze; varying float vA,vR; void main(){ float f=fract(position.x+uTime*0.034); vec3 p=vec3(${c.x.toFixed(2)},${c.y.toFixed(2)},${c.z.toFixed(2)}); p.y+=f*(6.2-3.2*uBreeze); p.x+=(0.5+4.5*uBreeze)*f*f*1.6+sin(f*6.0+position.y*9.0)*0.30*f; p.z+=(position.z-0.5)*0.9*f; vA=smoothstep(0.0,0.10,f)*pow(1.0-f,1.6); vR=position.y*6.28; vec4 mv=viewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=uPx*(420.0+2300.0*f)/-mv.z; } `,
    fragmentShader: /* glsl */ `uniform vec3 uAmb,uFog,uKeyCol; uniform sampler2D uNoise; uniform float uLampOn; varying float vA,vR; void main(){ vec2 q=gl_PointCoord*2.0-1.0; float r=dot(q,q); if(r>1.0) discard; float n=texture(uNoise,q*0.16+vR).r; gl_FragColor=vec4(uAmb*0.75+uFog*0.35+uKeyCol*0.25+0.004,(1.0-r)*(1.0-r)*smoothstep(0.28,0.68,n)*vA*0.34*uLampOn);} ` }))
  smoke.frustumCulled = false
  const all = new THREE.Group(); all.add(g, smoke)
  return all
}

/** Mist lying on the water. Still, damp air has more of it. */
export function mist(u: U) {
  const g = new THREE.Group()
  // curved around the visitor, so a sheet never cuts through a tree
  ;[7.0, 9.7, 12.7, 15.6, 19.4].forEach((R, i) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 1.3 + i * 0.34, 48, 1, true, Math.PI - 1.15, 2.3), new THREE.ShaderMaterial({ uniforms: { ...u, uK: { value: i } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `varying vec2 vUv; varying vec3 vP; void main(){ vUv=uv; vP=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0);} `,
      fragmentShader: /* glsl */ `uniform sampler2D uNoise; uniform float uTime,uK,uMist,uLampOn,uFire,uNight; uniform vec3 uFog,uAmb,uKeyCol,uGlow; varying vec2 vUv; varying vec3 vP; void main(){ float t=uTime*(0.0042+0.0012*uK);
        float n=texture(uNoise,vec2(vP.x*0.034+t+uK*0.37,vUv.y*0.11+uK*0.2-t*0.4)).r*0.65+texture(uNoise,vec2(vP.x*0.11-t*1.7,vUv.y*0.30+uK)).g*0.35;
        float y=clamp(vUv.y,0.0,1.0); float a=smoothstep(0.30,0.78,n+0.10*(1.0-y))*smoothstep(0.10,0.55,y)*smoothstep(1.0,0.50,y)*smoothstep(0.0,0.24,vUv.x)*smoothstep(1.0,0.76,vUv.x);
        vec3 c=uAmb*0.95+uFog*0.45+uKeyCol*0.16+uGlow*0.10*(1.0-uNight); c+=vec3(1.0,0.45,0.15)*0.05*uLampOn*uFire*exp(-abs(vP.x+0.3)*0.35)*exp((vP.z+4.0)*0.16); gl_FragColor=vec4(c,a*uMist*0.34);} ` }))
    m.position.set(0, 0.34 + i * 0.12, 0); m.renderOrder = 4; g.add(m)
  })
  return g
}

/** Fireflies, on warm dry evenings only. */
export function fireflies(u: U) {
  const N = 70, r = rng(44), pg = new THREE.BufferGeometry(), a = new Float32Array(N * 3), h = new Float32Array(N)
  for (let i = 0; i < N; i++) { const th = -Math.PI / 2 + (r() - 0.5) * 2.1, R = 3.6 + r() * 15; a.set([Math.cos(th) * R, 0.2 + r() * r() * 1.9, Math.sin(th) * R], i * 3); h[i] = r() }
  pg.setAttribute('position', new THREE.BufferAttribute(a, 3)); pg.setAttribute('h', new THREE.BufferAttribute(h, 1))
  const m = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute float h; uniform float uTime,uPx; varying float vA; void main(){ vec3 p=position; p+=vec3(sin(uTime*0.31+h*40.0)*0.7,sin(uTime*0.43+h*70.0)*0.22,cos(uTime*0.27+h*55.0)*0.7); float c=fract(uTime*(0.10+0.08*h)+h*9.0); vA=smoothstep(0.0,0.08,c)*smoothstep(0.34,0.12,c); vec4 mv=viewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=uPx*clamp(150.0/-mv.z,5.0,34.0); } `,
    fragmentShader: /* glsl */ `uniform float uFlies; varying float vA; void main(){ float r=length(gl_PointCoord*2.0-1.0); float k=smoothstep(0.24,0.0,r)*2.2+pow(max(1.0-r,0.0),3.0)*0.28; gl_FragColor=vec4(vec3(0.78,1.0,0.26)*k*vA*uFlies,1.0);} ` }))
  m.frustumCulled = false; m.renderOrder = 5
  return m
}

/** A wool throw left over the back of the nearer chair. Coordinates are the chair's own. */
export function throwBlanket() {
  const c = document.createElement('canvas'); c.width = c.height = 512
  const x = c.getContext('2d')!, r = rng(3)
  x.fillStyle = '#7d2a22'; x.fillRect(0, 0, 512, 512)
  const band = (p: number, w: number, col: string) => { x.fillStyle = col; x.fillRect(p, 0, w, 512); x.fillRect(0, p, 512, w) }
  for (let k = 0; k < 2; k++) { const o = k * 256; band(o + 20, 62, 'rgba(24,34,44,.62)'); band(o + 112, 12, 'rgba(232,214,182,.72)'); band(o + 150, 40, 'rgba(24,34,44,.45)'); band(o + 214, 7, 'rgba(226,170,92,.8)') }
  for (let i = 0; i < 26000; i++) { x.fillStyle = r() < 0.5 ? 'rgba(255,240,220,.07)' : 'rgba(0,0,0,.10)'; x.fillRect(r() * 512, r() * 512, 2, 1) }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4
  const g = new THREE.PlaneGeometry(1, 1, 40, 60), P = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute
  const up = [0.913, 0.408], back = [-0.408, 0.913], top = [1.0, 0.71]
  for (let i = 0; i < P.count; i++) {
    const a = P.getX(i), s = (0.5 - P.getY(i)) * 1.12 - 0.34 // metres past the top edge, front to back
    const fold = Math.sin(a * 21 + 1) * 0.012 + Math.sin(a * 9.3) * 0.014, hang = Math.max(0, s), wide = 0.43 * (1 - 0.10 * hang)
    const th = 0.032, over = THREE.MathUtils.clamp(s / 0.05, -1, 1) // -1 on the front, +1 on the back
    const along = -Math.max(0, Math.abs(s) - 0.05), y = top[0] + 0.02 * (1 - over * over) + up[0] * along + back[0] * over * th, z = top[1] + up[1] * along + back[1] * (over * th + (over > 0 ? fold * Math.min(1, hang * 5) + hang * 0.03 : -fold * 0.5))
    P.setXYZ(i, -0.045 + a * wide + Math.sin(s * 7) * 0.008, y - (over > 0 ? Math.sin(a * 5.2 + 0.8) * 0.022 * hang * 2 : 0), z); uv.setXY(i, a * 0.95, s * 1.9)
  }
  g.computeVertexNormals()
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 1, side: THREE.DoubleSide }))
}
