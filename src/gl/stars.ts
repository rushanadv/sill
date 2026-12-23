import * as THREE from 'three'

export class Stars {
  mesh: THREE.Points
  u: Record<string, THREE.IUniform>
  constructor(data: Float32Array) {
    const n = data.length / 4
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), mag = new Float32Array(n)
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      const ra = (data[i * 4] * Math.PI) / 180, de = (data[i * 4 + 1] * Math.PI) / 180
      pos.set([Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)], i * 3)
      mag[i] = data[i * 4 + 2]
      const t = THREE.MathUtils.clamp((data[i * 4 + 3] + 0.3) / 2, 0, 1)
      // blue-white, white, gold, ember
      if (t < 0.35) c.setRGB(0.62 + t, 0.76 + t * 0.6, 1)
      else c.setRGB(1, 1 - (t - 0.35) * 0.55, 1 - (t - 0.35) * 1.25)
      col.set([c.r, c.g, c.b], i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setAttribute('mag', new THREE.BufferAttribute(mag, 1))
    this.u = { uMat: { value: new THREE.Matrix3() }, uTime: { value: 0 }, uGain: { value: 1 }, uLimit: { value: 6.3 }, uPx: { value: 1 }, uTwinkle: { value: 1 } }
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 color; attribute float mag;
        uniform mat3 uMat; uniform float uTime,uGain,uLimit,uPx,uTwinkle; varying vec3 vC; varying float vB;
        void main(){
          vec3 d = uMat*position;
          gl_Position = projectionMatrix*vec4(mat3(viewMatrix)*(d*40.0),1.0);
          float b = pow(10.0, -0.4*(mag-1.6)*0.62);
          float h = fract(sin(dot(position.xy,vec2(127.1,311.7)))*43758.5);
          float air = 1.0-clamp(d.y,0.0,1.0);
          float tw = 1.0 + uTwinkle*(0.10+0.45*air*air)*sin(uTime*(3.0+h*7.0)+h*40.0)*sin(uTime*(1.3+h*3.0)+h*11.0);
          float fade = smoothstep(uLimit+0.25, uLimit-0.9, mag);
          vB = b*tw*fade*uGain*mix(1.0, smoothstep(-0.02,0.24,d.y), uTwinkle);
          vC = mix(color, vec3(1.0,0.75,0.55), air*air*air*0.35*uTwinkle);
          gl_PointSize = clamp(1.75 + 3.6*sqrt(b), 1.9, 11.0)*uPx;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying float vB;
        void main(){ vec2 q=gl_PointCoord*2.0-1.0; float r=dot(q,q); if(r>1.0) discard;
          float k = exp(-r*7.5) + 0.10*(1.0-r)*(1.0-r);
          gl_FragColor=vec4(vC*vB*k*1.35,1.0);} `,
    })
    this.mesh = new THREE.Points(g, m)
    this.mesh.frustumCulled = false
  }
}
