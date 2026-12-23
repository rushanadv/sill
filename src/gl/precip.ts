import * as THREE from 'three'
import { rng } from './noise'

type U = Record<string, THREE.IUniform>
const LIGHT = /* glsl */ `uniform vec3 uAmb,uKeyCol; uniform vec4 uLamps[6]; uniform float uLampOn;
vec3 airLight(vec3 p){ vec3 s=uAmb*1.2+uKeyCol*0.7; for(int i=0;i<6;i++){ vec3 v=uLamps[i].xyz-p; s+=vec3(1.0,0.52,0.20)*uLamps[i].w*uLampOn*0.55/(0.30+dot(v,v)); } return s; }`

export class Precip {
  group = new THREE.Group()
  rain: THREE.Mesh
  snow: THREE.Points
  private rg: THREE.InstancedBufferGeometry
  constructor(u: U, private maxRain: number, private maxSnow: number) {
    const r = rng(12)
    const q = new THREE.PlaneGeometry(1, 1)
    this.rg = new THREE.InstancedBufferGeometry(); this.rg.index = q.index; this.rg.setAttribute('position', q.attributes.position)
    const a = new Float32Array(maxRain * 4); for (let i = 0; i < a.length; i++) a[i] = r()
    this.rg.setAttribute('a', new THREE.InstancedBufferAttribute(a, 4))
    this.rain = new THREE.Mesh(this.rg, new THREE.ShaderMaterial({
      uniforms: u, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `attribute vec4 a; uniform float uTime; uniform vec2 uDrift; varying float vA; varying vec2 vQ; varying vec3 vL; ${LIGHT}
        void main(){ vec3 B=vec3(19.0,12.0,19.0); float sp=8.5+a.w*3.0; vec3 vel=vec3(uDrift.x*0.9,-sp,uDrift.y*0.9);
          vec3 p=vec3(a.x,a.y,a.z)*B+vel*uTime*(1.0); vec3 o=vec3(cameraPosition.x,0.0,cameraPosition.z)-vec3(B.x*0.5,0.4,B.z*0.5); p=o+mod(p-o,B);
          vec3 dir=normalize(vel); vec3 V=normalize(p-cameraPosition); vec3 side=normalize(cross(dir,V)); float d=length(p-cameraPosition);
          float len=0.20+a.w*0.34; p+=side*position.x*(0.0030+d*0.0011)+dir*position.y*len;
          vL=airLight(p); vA=smoothstep(0.7,3.0,d)*smoothstep(10.5,5.5,d)*(0.25+0.75*a.w*a.w); vQ=position.xy; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);} `,
      fragmentShader: /* glsl */ `varying float vA; varying vec2 vQ; varying vec3 vL; void main(){ float k=(1.0-abs(vQ.x)*2.0)*smoothstep(0.5,0.1,abs(vQ.y)); gl_FragColor=vec4((vL*1.0+0.014)*k*vA,1.0);} `,
    }))
    this.rain.frustumCulled = false
    const sg = new THREE.BufferGeometry(), s = new Float32Array(maxSnow * 3), h = new Float32Array(maxSnow)
    for (let i = 0; i < maxSnow; i++) { s.set([r(), r(), r()], i * 3); h[i] = r() }
    sg.setAttribute('position', new THREE.BufferAttribute(s, 3)); sg.setAttribute('h', new THREE.BufferAttribute(h, 1))
    this.snow = new THREE.Points(sg, new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `attribute float h; uniform float uTime,uPx; uniform vec2 uDrift; varying float vA,vS; varying vec3 vL; ${LIGHT}
        void main(){ vec3 B=vec3(26.0,13.0,26.0); vec3 vel=vec3(uDrift.x*0.42,-(0.62+0.55*h),uDrift.y*0.42);
          vec3 p=position*B+vel*uTime; p.x+=sin(uTime*(0.5+h)+h*60.0)*0.32; p.z+=cos(uTime*(0.4+h*0.7)+h*90.0)*0.32;
          vec3 o=vec3(cameraPosition.x,0.0,cameraPosition.z)-vec3(B.x*0.5,0.2,B.z*0.5); p=o+mod(p-o,B);
          float d=length(p-cameraPosition); vL=airLight(p); vec4 mv=viewMatrix*vec4(p,1.0);
          float size=(0.017+0.046*h*h*h)*900.0/max(-mv.z,0.05); vS=smoothstep(14.0,60.0,size); 
          vA=smoothstep(0.35,1.3,d)*smoothstep(14.0,7.0,d)*mix(0.92,0.10,vS); gl_PointSize=min(size,90.0)*uPx; gl_Position=projectionMatrix*mv;} `,
      fragmentShader: /* glsl */ `varying float vA,vS; varying vec3 vL; void main(){ float r=length(gl_PointCoord*2.0-1.0); if(r>1.0) discard; float k=mix(smoothstep(1.0,0.1,r), smoothstep(1.0,0.82,r)*(0.75+0.25*r), vS); gl_FragColor=vec4(vL*vec3(0.92,0.97,1.05)*2.9+0.012,k*vA);} `,
    }))
    this.snow.frustumCulled = false
    this.group.add(this.rain, this.snow)
  }
  set(rain: number, snow: number) {
    const a = rain > 0.03 ? Math.min(1, 0.22 + Math.pow(rain / 7, 0.6) * 0.8) : 0
    const b = snow > 0.015 ? Math.min(1, 0.28 + Math.pow(snow / 1.6, 0.6) * 0.75) : 0
    this.rg.instanceCount = Math.floor(this.maxRain * a); this.rain.visible = a > 0
    this.snow.geometry.setDrawRange(0, Math.floor(this.maxSnow * b)); this.snow.visible = b > 0
  }
}
