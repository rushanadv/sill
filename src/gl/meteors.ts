import * as THREE from 'three'

interface M { t: number; life: number; mesh: THREE.Mesh; u: Record<string, THREE.IUniform>; bright: number }
const V = () => new THREE.Vector3()

export class Meteors {
  group = new THREE.Group()
  private pool: M[] = []
  /** Flash of light a bright one throws on the ground, 0..1 */
  flash = 0
  constructor(n = 10) {
    const g = new THREE.PlaneGeometry(1, 1, 24, 1)
    for (let i = 0; i < n; i++) {
      const u = { uA: { value: V() }, uB: { value: V() }, uT: { value: 0 }, uAge: { value: 0 }, uK: { value: 1 }, uTint: { value: new THREE.Color() } }
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
        uniforms: u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        vertexShader: /* glsl */ `uniform vec3 uA,uB; uniform float uK; varying vec2 vQ;
          void main(){ float s=position.x+0.5; vec3 d=normalize(mix(uA,uB,s)); vec3 side=normalize(cross(d,uB-uA)); d+=side*position.y*(0.0075+0.006*uK); vQ=vec2(s,position.y*2.0);
          gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(d*100.0),1.0);} `,
        fragmentShader: /* glsl */ `uniform float uT,uAge,uK; uniform vec3 uTint; varying vec2 vQ;
          void main(){ float back=uT-vQ.x; float y=abs(vQ.y);
            float head=exp(-back*back*2600.0)*exp(-y*y*22.0)*step(-0.03,back);
            float tail=step(0.0,back)*exp(-back*3.6)*exp(-pow(y/(0.10+0.22*exp(-back*7.0)),2.0));
            float light=smoothstep(0.0,0.35,uT)*smoothstep(1.16,0.82,uT);
            float train=step(0.0,back)*exp(-pow(y/0.16,2.0))*smoothstep(0.1,0.6,vQ.x)*smoothstep(1.0,0.75,vQ.x)*exp(-uAge*2.3)*0.20*uK;
            vec3 c=mix(vec3(1.0,0.72,0.42),uTint,smoothstep(0.0,0.5,vQ.x));
            c=mix(c,vec3(1.0),head*0.8);
            gl_FragColor=vec4(c*((head*3.4+tail*0.95)*light+train)*uK,1.0);} `,
      }))
      mesh.frustumCulled = false; mesh.visible = false
      this.pool.push({ t: 0, life: 0, mesh, u, bright: 0 }); this.group.add(mesh)
    }
  }

  /** radiant: where the shower comes from in scene space, or null for a stray. */
  fire(radiant: THREE.Vector3 | null, speed: number, look: THREE.Vector3) {
    const m = this.pool.find((p) => !p.mesh.visible)
    if (!m) return
    const start = V()
    for (let i = 0; i < 12; i++) {
      const az = Math.atan2(look.x, -look.z) + (Math.random() - 0.5) * 1.7, alt = 0.22 + Math.random() * 0.85
      start.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt))
      if (!radiant || start.angleTo(radiant) > 0.16) break
    }
    const rad = radiant ?? V().set(Math.random() - 0.5, 0.9 + Math.random() * 0.6, Math.random() - 0.5).normalize()
    // Head directly away from the radiant along the great circle
    const away = start.clone().multiplyScalar(start.dot(rad)).sub(rad).normalize()
    const elong = Math.sin(start.angleTo(rad))
    const pow = Math.pow(Math.random(), 2.6)
    const len = (0.10 + 0.30 * Math.random() + pow * 0.25) * (0.35 + 0.65 * elong)
    const end = start.clone().multiplyScalar(Math.cos(len)).addScaledVector(away, Math.sin(len)).normalize()
    m.u.uA.value.copy(start); m.u.uB.value.copy(end)
    m.bright = 0.55 + 1.5 * pow; m.u.uK.value = m.bright
    ;(m.u.uTint.value as THREE.Color).setHSL(0.40 + Math.random() * 0.12, 0.55 * Math.random(), 0.8)
    m.life = THREE.MathUtils.clamp((len * 34) / speed, 0.28, 1.15); m.t = 0; m.mesh.visible = true
  }

  update(dt: number) {
    let f = 0
    for (const m of this.pool) {
      if (!m.mesh.visible) continue
      m.t += dt
      const k = m.t / m.life
      m.u.uT.value = Math.min(1.2, k); m.u.uAge.value = Math.max(0, m.t - m.life * 0.8)
      if (m.bright > 1.4 && k < 1.1) f = Math.max(f, (m.bright - 1.4) * Math.sin(Math.min(1, k) * Math.PI))
      if (m.t > m.life + 2.2) m.mesh.visible = false
    }
    this.flash += (f - this.flash) * Math.min(1, dt * 18)
  }
}
