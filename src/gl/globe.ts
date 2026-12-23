import * as THREE from 'three'
import { sunEq, lst } from '@/lib/astro'
import type { Lens } from '@/lib/live/types'
import type { Mode, SkyPayload } from '@/lib/types'
import { rng } from './noise'

const D = Math.PI / 180
export const onGlobe = (lat: number, lon: number, r = 1) =>
  new THREE.Vector3(Math.cos(lat * D) * Math.cos(lon * D) * r, Math.sin(lat * D) * r, -Math.cos(lat * D) * Math.sin(lon * D) * r)

const SPHERE_V = /* glsl */ `varying vec3 vP; varying vec3 vW; void main(){ vP=position; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`
const LL = /* glsl */ `vec2 llUv(vec3 n){ return vec2(atan(-n.z,n.x)/6.2831853+0.5, asin(clamp(n.y,-1.0,1.0))/3.14159265+0.5); }`

const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0)

export class Globe {
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(26, 1, 0.01, 50)
  group = new THREE.Group()
  u: Record<string, THREE.IUniform>
  private fall: THREE.Points
  private fallU: Record<string, THREE.IUniform>
  private streaks: THREE.LineSegments
  private streakU: Record<string, THREE.IUniform>
  yaw = 0; pitch = 0.6
  tYaw = 0; tPitch = 0.6
  spin = 0
  layout = { x: 0.6, y: -0.2, dist: 5.2 }
  dive = 0
  mode: Mode = 'aurora'
  lens: Lens = 'sky'
  weights: Record<string, number> = { aurora: 1, meteors: 0, stars: 0, sky: 1, clear: 0, weather: 0, internet: 0, electricity: 0, air: 0 }
  zoom = 1; tZoom = 1
  /** How far the chosen place is pulled toward the middle, when a panel covers the right side. */
  shift = 0; tShift = 0
  regions: Uint8Array | null = null
  lut = new Float32Array(256 * 2 * 4)
  lutT = new Float32Array(256 * 2 * 4)
  private lutTex!: THREE.DataTexture
  private lines: THREE.LineSegments | null = null
  private dots: THREE.Points
  private dotsU: Record<string, THREE.IUniform>
  private cams: THREE.Points
  private radarTex: (THREE.DataTexture | null)[] = []
  private radarRaw: (Uint8Array | null)[] = []
  private zero = new THREE.DataTexture(new Uint8Array([0, 0]), 1, 1, THREE.RGFormat)
  focus = { lat: 69, lon: 19 }

  constructor(noise: THREE.Texture, tex: { day: THREE.Texture; night: THREE.Texture; topo: THREE.Texture }) {
    for (const t of [tex.day, tex.night]) t.colorSpace = THREE.SRGBColorSpace
    for (const t of Object.values(tex)) { t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; t.generateMipmaps = true }
    const blank = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat)
    blank.needsUpdate = true
    this.zero.needsUpdate = true
    for (let i = 0; i < 256; i++) { this.lut[1024 + i * 4] = 1; this.lutT[1024 + i * 4] = 1 }
    this.lutTex = new THREE.DataTexture(this.lut, 256, 2, THREE.RGBAFormat, THREE.FloatType)
    this.lutTex.needsUpdate = true
    this.u = {
      uReg: { value: blank }, uLut: { value: this.lutTex }, uRegK: { value: 0 }, uSel: { value: 0 }, uCalm: { value: 0 }, uVivid: { value: 0 }, uCloudK: { value: 1 }, uLamp: { value: new THREE.Vector3(1, 0.56, 0.22) },
      uRa: { value: this.zero }, uRb: { value: this.zero }, uRm: { value: 0 }, uRk: { value: 0 }, uCover: { value: blank },
      uNoise: { value: noise }, uDay: { value: tex.day }, uNight: { value: tex.night }, uTopo: { value: tex.topo },
      uClouds: { value: blank }, uOv: { value: blank }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uSunW: { value: new THREE.Vector3(1, 0, 0) },
      uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uAur: { value: 1 }, uIn: { value: 0 },
    }
    const geo = new THREE.SphereGeometry(1, 128, 96)
    const earth = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: SPHERE_V,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDay,uNight,uTopo,uClouds,uNoise,uOv,uReg,uLut,uRa,uRb,uCover; uniform vec3 uSun,uCam,uLamp; uniform float uTime,uAur,uIn,uRegK,uSel,uCalm,uCloudK,uRm,uRk,uVivid; varying vec3 vP;
        ${LL}
        float reg(vec2 uv){ return floor(texture(uReg, vec2(fract(uv.x), 1.0-uv.y)).r*255.0+0.5); }
        vec2 rad(vec2 uv){ vec2 q=vec2(fract(uv.x),1.0-uv.y); return mix(texture(uRa,q).rg, texture(uRb,q).rg, uRm); }
        void main(){
          vec3 n = normalize(vP); vec2 uv = llUv(n);
          vec2 dx = dFdx(uv), dy = dFdy(uv); dx.x -= floor(dx.x+0.5); dy.x -= floor(dy.x+0.5);
          vec3 day = textureGrad(uDay, uv, dx, dy).rgb;
          vec3 ngt = textureGrad(uNight, uv, dx, dy).rgb;
          float t0 = textureGrad(uTopo, uv, dx, dy).r;
          float tx = textureGrad(uTopo, uv+vec2(0.0007,0.0), dx, dy).r - t0;
          float ty = textureGrad(uTopo, uv+vec2(0.0,0.0011), dx, dy).r - t0;
          vec3 east = normalize(cross(vec3(0.0,1.0,0.0), n)); vec3 north = cross(n, east);
          vec3 bn = normalize(n - (east*tx + north*ty)*2.6);
          float s = dot(n, uSun), sb = dot(bn, uSun);
          float dayK = smoothstep(-0.12, 0.22, s);
          // The source is infrared: frozen ground looks like cloud, so cold regions are read against their surroundings
          float cr = textureGrad(uClouds, uv, dx, dy).r, cb = textureLod(uClouds, uv, 5.0).r*0.6 + textureLod(uClouds, uv, 6.5).r*0.4;
          float cold = smoothstep(0.42, 0.80, cb);
          float cl = mix(smoothstep(0.12, 0.92, cr), clamp(0.30 + (cr-cb)*3.4, 0.0, 0.85), cold)*uCloudK;
          float id = reg(uv); vec4 L0 = texelFetch(uLut, ivec2(int(id),0), 0), L1 = texelFetch(uLut, ivec2(int(id),1), 0);
          float fill = L0.a*uRegK;
          vec3 V = normalize(uCam - vP);
          float fres = pow(1.0 - max(dot(n,V),0.0), 3.0);
          float lum = dot(day, vec3(0.3,0.6,0.1));
          float sea = smoothstep(0.02, 0.0, day.r - day.b*0.42);
          // day side: pulled toward slate so it sits with the night
          vec3 dc = mix(vec3(lum), day, 0.62+0.42*uVivid*(1.0-sea))*(1.0+0.30*uVivid)*vec3(0.86,0.98,1.12);
          dc *= clamp(sb*1.05+0.10, 0.0, 1.2);
          float gl = max(dot(reflect(-uSun,n),V),0.0); dc += (vec3(1.5,1.18,0.78)*pow(gl,420.0)*1.5 + vec3(0.62,0.50,0.34)*pow(gl,46.0)*0.20 + vec3(0.30,0.46,0.66)*pow(gl,9.0)*0.06)*sea*(1.0-0.85*uCalm);
          dc = mix(dc, vec3(0.74,0.80,0.86)*clamp(s*1.0+0.06,0.0,1.0), cl*0.84);
          // night side: moonlit relief, sodium cities
          float rel = clamp(0.5 + dot(bn - n, normalize(vec3(-0.4,0.7,0.5)))*2.4, 0.0, 1.4);
          vec3 land = mix(vec3(0.004,0.014,0.031), vec3(0.026,0.047,0.070)*rel*(0.55+lum*2.0), 1.0 - sea*0.90);
          float lights = smoothstep(0.006, 0.11, ngt.r);
          // Where a signal is failing its lights stutter
          float flick = 1.0 - L1.g*uRegK*(0.35+0.65*step(0.45, texture(uNoise, uv*vec2(23.0,11.0)+floor(uTime*3.0)*0.137).r));
          vec3 lampCol = mix(mix(vec3(1.0,0.56,0.22), uLamp, uRegK), L0.rgb*1.35+0.06, fill*0.85);
          vec3 nc = land + lampCol*(lights*0.55+pow(lights,3.0)*2.6)*(1.0-cl*0.70)*mix(1.0, L1.r*flick, uRegK);
          float grain = 0.55+0.45*rel;
          nc = mix(nc, L0.rgb*(0.13+0.17*rel) + lampCol*(lights*0.50+pow(lights,3.0)*1.9)*L1.r*flick, fill);
          nc = mix(nc, vec3(0.062,0.092,0.130)*(0.45+rel*0.4), cl*0.70);
          float ov = texture(uOv, vec2(uv.x+0.5, uv.y)).r;
          nc += vec3(0.05,0.42,0.22)*smoothstep(0.0,0.10,ov)*ov*2.0*uAur*(0.4+cl);
          dc = mix(dc, mix(vec3(dot(dc,vec3(0.3,0.6,0.1))), dc, 0.35)*vec3(0.24,0.31,0.42), uCalm);
          dc = mix(dc, L0.rgb*(0.17+0.25*rel)*(0.75+0.45*s) + lampCol*pow(lights,2.0)*0.5*L1.r, fill);
          vec3 c = mix(nc, dc, dayK);
          c *= 1.0 + L1.b*0.45*uRegK;
          // The chosen region gets a lit edge
          if(uSel>0.5 && uRegK>0.01){
            vec2 w = vec2(max(length(vec2(dx.x,dy.x)),0.00012), max(length(vec2(dx.y,dy.y)),0.00024))*1.15; float here=float(abs(id-uSel)<0.5), n0=0.0;
            n0+=float(abs(reg(uv+vec2(w.x,0.0))-uSel)<0.5); n0+=float(abs(reg(uv-vec2(w.x,0.0))-uSel)<0.5); n0+=float(abs(reg(uv+vec2(0.0,w.y))-uSel)<0.5); n0+=float(abs(reg(uv-vec2(0.0,w.y))-uSel)<0.5);
            c += vec3(1.0,0.76,0.48)*abs(here*4.0-n0)*0.25*uRegK*0.9;
          }
          // Radar: one blue, brighter where it falls harder
          if(uRk>0.01){
            vec2 q = rad(uv); float cov = texture(uCover, vec2(fract(uv.x),1.0-uv.y)).r;
            float wob = texture(uNoise, uv*vec2(60.0,30.0)+vec2(uTime*0.004,-uTime*0.007)).g;
            float I = smoothstep(0.10,0.80,q.x*(0.84+0.32*wob));
            vec3 rc = mix(vec3(0.05,0.22,0.52), vec3(0.16,0.55,1.05), smoothstep(0.0,0.45,I)); rc = mix(rc, vec3(0.88,0.98,1.25), smoothstep(0.42,1.0,I));
            rc = mix(rc, vec3(0.62,0.74,0.86)*(0.55+0.7*I), q.y*0.75);
            c = mix(c, rc*(0.48+0.36*I), smoothstep(0.02,0.16,I)*uRk*0.94);
            c *= 1.0 - (1.0-cov)*0.34*uRk*step(0.001,float(textureSize(uCover,0).x-1));
          }
          float term = exp(-pow((s+0.010)/0.048,2.0));
          c += vec3(0.50,0.17,0.06)*term*(0.03+0.20*cl);
          c += mix(vec3(0.035,0.10,0.19), vec3(0.22,0.46,0.86), dayK)*fres*0.72;
          gl_FragColor = vec4(c*uIn, 1.0);
        }`,
    }))
    const air = new THREE.Mesh(new THREE.SphereGeometry(1.16, 96, 64), new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: SPHERE_V,
      fragmentShader: /* glsl */ `
        uniform vec3 uSun,uCam; uniform float uIn; varying vec3 vP;
        void main(){
          vec3 rd = normalize(vP-uCam); float b = dot(uCam,rd); vec3 c = uCam - rd*b; float r = length(c);
          float h = max(r-1.0, 0.0);
          float s = dot(c/r, uSun);
          float k = exp(-h*48.0)*0.46 + exp(-h*15.0)*0.065;
          vec3 col = mix(vec3(0.045,0.13,0.24), vec3(0.25,0.55,1.0), smoothstep(-0.25,0.35,s));
          col += vec3(0.9,0.33,0.10)*exp(-pow((s+0.05)/0.13,2.0))*0.30;
          gl_FragColor = vec4(col*k*smoothstep(0.16,0.10,h)*uIn, 1.0);
        }`,
    }))
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1.105, 96, 64), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: SPHERE_V,
      fragmentShader: /* glsl */ `
        uniform sampler2D uNoise,uOv; uniform vec3 uCam,uSun; uniform float uTime,uAur,uIn; varying vec3 vP;
        ${LL}
        void main(){
          if(uAur<0.01) discard;
          vec3 rd = normalize(vP-uCam);
          float b = dot(uCam,rd), cc = dot(uCam,uCam);
          float h1 = b*b-(cc-1.105*1.105); if(h1<0.0) discard; h1=sqrt(h1);
          float t0=-b-h1, t1=-b+h1;
          float h2 = b*b-(cc-1.0); if(h2>0.0) t1=min(t1,-b-sqrt(h2));
          const int N=34; float dt=(t1-t0)/float(N);
          float j = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
          vec3 acc=vec3(0.0);
          for(int i=0;i<N;i++){
            vec3 p = uCam+rd*(t0+dt*(float(i)+j)); float r=length(p); vec3 n=p/r;
            float hh=(r-1.006)/0.095; if(hh<0.0) continue;
            vec2 uv=llUv(n);
            float ov=texture(uOv, vec2(uv.x+0.5,uv.y)).r;
            if(ov<0.004) continue;
            vec2 q=n.xz*sign(n.y);
            vec4 a=texture(uNoise,q*0.62+vec2(uTime*0.0011,-uTime*0.0008));
            vec4 c=texture(uNoise,q*2.1+a.xy*0.35-uTime*0.0016);
            float ang=atan(q.y,q.x);
            float k=(asin(abs(n.y))*9.5 + (a.x-0.5)*3.4 + (c.x-0.5)*1.5);
            float d=abs(fract(k)-0.5)*2.0;
            float sheet=exp(-pow((1.0-d)/0.24,2.0))+0.20;
            float u=ang*1.9+(a.y-0.5)*1.4;
            float ray=smoothstep(0.32,0.74,texture(uNoise,vec2(u*1.5+uTime*0.0035,floor(k)*0.31)).b*0.6+texture(uNoise,vec2(u*4.6-uTime*0.006,floor(k)*0.17)).a*0.42);
            float inten=1.0-exp(-ov*7.5);
            float top=mix(0.16,0.55,ray)*(0.6+0.9*inten);
            float e=smoothstep(0.0,0.06,hh)*exp(-hh/top*1.5);
            vec3 col=mix(vec3(0.10,1.0,0.46),vec3(0.10,0.62,0.90),smoothstep(0.12,0.5,hh));
            col=mix(col,vec3(0.72,0.16,0.62),smoothstep(0.42,0.95,hh));
            float dark=smoothstep(0.16,-0.12,dot(n,uSun));
            acc+=col*sheet*e*inten*(0.35+1.3*ray)*(0.10+0.90*dark);
          }
          gl_FragColor=vec4(acc*dt*17.0*uAur*uIn,1.0);
        }`,
    }))
    this.group.add(earth, air, shell)

    // Falling snow and rain above every place that has it right now
    const MAX = 9000
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3))
    g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(MAX), 1))
    g.setAttribute('seed', new THREE.BufferAttribute(new Float32Array(MAX), 1))
    g.setDrawRange(0, 0)
    this.fallU = { uTime: this.u.uTime, uSnow: { value: 0 }, uRain: { value: 0 }, uPx: { value: 1 }, uIn: this.u.uIn, uRa: this.u.uRa, uRb: this.u.uRb, uRm: this.u.uRm, uGate: { value: 0 } }
    this.fall = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.fallU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float kind,seed; uniform float uTime,uSnow,uRain,uPx,uRm,uGate; uniform sampler2D uRa,uRb; varying float vA; varying float vK;
        void main(){ float sp=mix(0.10,0.55,kind); float f=fract(seed+uTime*sp); vec3 n=normalize(position);
          vec3 p=position*(1.0+0.075*(1.0-f)); p+=vec3(sin(seed*90.0+uTime*0.8),cos(seed*70.0+uTime*0.7),sin(seed*50.0))*0.0025*(1.0-kind);
          vA=mix(uSnow,uRain,kind)*smoothstep(0.0,0.2,f)*smoothstep(1.0,0.85,f); vK=kind;
          if(uGate>0.5){ vec2 q=vec2(atan(-n.z,n.x)/6.2831853+0.5, 0.5-asin(clamp(n.y,-1.0,1.0))/3.14159265); vA*=smoothstep(0.16,0.42,mix(textureLod(uRa,q,0.0).r,textureLod(uRb,q,0.0).r,uRm)); }
          vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=uPx*mix(2.3,3.2,kind)*(5.0/-mv.z)*(0.6+0.8*fract(seed*7.0)); if(vA<0.01) gl_Position=vec4(2.0,2.0,2.0,1.0);} `,
      fragmentShader: /* glsl */ `uniform float uIn; varying float vA,vK; void main(){ vec2 q=gl_PointCoord*2.0-1.0; float r=mix(dot(q,q), q.x*q.x*14.0+q.y*q.y, vK); if(r>1.0) discard;
          gl_FragColor=vec4(mix(vec3(0.86,0.94,1.0),vec3(0.36,0.66,1.0),vK)*(1.0-r)*vA*1.1*uIn,1.0);} `,
    }))
    this.fall.frustumCulled = false
    this.group.add(this.fall)

    // Meteors arrive as parallel lines from one point in space
    const S = 90, r = rng(77)
    const sp = new Float32Array(S * 6), se = new Float32Array(S * 2), en = new Float32Array(S * 2)
    for (let i = 0; i < S; i++) {
      const a = r() * 6.283, rad = Math.sqrt(r()) * 0.98
      for (let k = 0; k < 2; k++) { sp.set([Math.cos(a) * rad, Math.sin(a) * rad, 0], i * 6 + k * 3); se[i * 2 + k] = (i * 0.6180339) % 1; en[i * 2 + k] = k }
    }
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3))
    sg.setAttribute('seed', new THREE.BufferAttribute(se, 1))
    sg.setAttribute('end', new THREE.BufferAttribute(en, 1))
    this.streakU = { uTime: this.u.uTime, uK: { value: 0 }, uDir: { value: new THREE.Vector3(0, 1, 0) }, uIn: this.u.uIn }
    this.streaks = new THREE.LineSegments(sg, new THREE.ShaderMaterial({
      uniforms: this.streakU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float seed,end; uniform float uTime; uniform vec3 uDir; varying float vA;
        void main(){ vec3 z=normalize(uDir); vec3 x=normalize(cross(z,vec3(0.31,0.2,0.93))); vec3 y=cross(z,x);
          float cyc=uTime*0.16+seed*3.0; float f=fract(cyc); float rr=dot(position.xy,position.xy);
          float hit=sqrt(max(1.0201-rr,0.0));
          float h=hit+0.42*(1.0-smoothstep(0.0,0.34,f)) ; h=max(h,hit)+end*0.17*(1.0-smoothstep(0.24,0.36,f));
          vA=(1.0-end)*smoothstep(0.0,0.08,f)*smoothstep(0.40,0.28,f);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(x*position.x+y*position.y+z*h,1.0);} `,
      fragmentShader: /* glsl */ `uniform float uK,uIn; varying float vA; void main(){ gl_FragColor=vec4(vec3(1.0,0.90,0.70)*vA*uK*1.7*uIn,1.0);} `,
    }))
    this.streaks.frustumCulled = false
    this.group.add(this.streaks)

    // Air: one soft light per measuring station, with a faint haze round it
    this.dotsU = { uTime: this.u.uTime, uK: { value: 0 }, uPx: this.fallU.uPx, uIn: this.u.uIn, uZ: { value: 1 }, uMix: { value: 0 } }
    this.dots = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      uniforms: this.dotsU, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `attribute float va,vb; uniform float uPx,uK,uZ,uMix; varying float vV,vA; void main(){ float v=mix(max(va,0.0),max(vb,0.0),uMix); float live=mix(step(0.0,va),step(0.0,vb),uMix); vV=clamp(log(1.0+v/6.0)/log(1.0+250.0/6.0),0.0,1.0); vA=uK*mix(0.12,1.0,live);
        vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; vec3 n=normalize(normalMatrix*position); vA*=smoothstep(0.02,0.25,dot(n,normalize(-mv.xyz)));
        gl_PointSize=uPx*(4.2+vV*vV*22.0)*pow(5.0/-mv.z,0.55); if(uK<0.01) gl_Position=vec4(2.0,2.0,2.0,1.0);} `,
      fragmentShader: /* glsl */ `uniform float uIn; varying float vV,vA; void main(){ float r=length(gl_PointCoord*2.0-1.0); if(r>1.0) discard; float core=smoothstep(mix(0.62,0.20,vV),mix(0.30,0.07,vV),r), haze=pow(1.0-r,2.4)*vV*0.36;
        vec3 col=mix(vec3(0.13,0.10,0.34),vec3(0.56,0.17,0.66),smoothstep(0.08,0.48,vV)); col=mix(col,vec3(1.05,0.60,0.92),smoothstep(0.48,0.90,vV)); gl_FragColor=vec4(col*(core*(0.60+0.45*vV)+haze)*vA*uIn,1.0);} `,
    }))
    this.dots.frustumCulled = false
    this.group.add(this.dots)

    // Every public camera, as a pinprick of lamplight
    this.cams = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 }, uPx: this.fallU.uPx, uIn: this.u.uIn }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `uniform float uPx,uK; varying float vA; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; vA=uK*smoothstep(0.05,0.3,dot(normalize(normalMatrix*position),normalize(-mv.xyz))); gl_PointSize=uPx*2.3*(4.0/-mv.z); if(uK<0.01) gl_Position=vec4(2.0,2.0,2.0,1.0);} `,
      fragmentShader: /* glsl */ `uniform float uIn; varying float vA; void main(){ float r=length(gl_PointCoord*2.0-1.0); if(r>1.0) discard; gl_FragColor=vec4(vec3(1.0,0.72,0.42)*(1.0-r*r)*vA*0.62*uIn,1.0);} `,
    }))
    this.cams.frustumCulled = false
    this.group.add(this.cams)
    this.scene.add(this.group)
  }

  setRegions(raw: Uint8Array) {
    this.regions = raw
    const t = new THREE.DataTexture(raw, 4096, 2048, THREE.RedFormat)
    t.unpackAlignment = 1; t.needsUpdate = true
    this.u.uReg.value = t
  }
  setBorders(b: Int16Array) {
    const n = b.length / 5, p = new Float32Array(n * 6), k = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) { for (let e = 0; e < 2; e++) { const v = onGlobe(b[i * 5 + e * 2 + 1] / 180, b[i * 5 + e * 2] / 180, 1.0012); p.set([v.x, v.y, v.z], i * 6 + e * 3); k[i * 2 + e] = b[i * 5 + 4] } }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('kind', new THREE.BufferAttribute(k, 1))
    this.lines = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float kind; uniform float uRegK,uCalm; varying float vA; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; float f=smoothstep(0.02,0.4,dot(normalize(normalMatrix*position),normalize(-mv.xyz))); vA=f*(kind==1.0?0.035+0.085*uCalm:0.12*max(uRegK,uCalm*0.55)); } `,
      fragmentShader: `uniform float uIn; varying float vA; void main(){ gl_FragColor=vec4(vec3(0.62,0.80,0.95)*vA*uIn,1.0);} ` }))
    this.lines.frustumCulled = false
    this.group.add(this.lines)
  }
  /** Which region is under a point. 0 is sea. */
  regionAt(lat: number, lon: number) {
    if (!this.regions) return 0
    const x = Math.floor(((((lon + 180) % 360) + 360) % 360) / 360 * 4096), y = Math.min(2047, Math.max(0, Math.floor(((90 - lat) / 180) * 2048)))
    if (this.regions[y * 4096 + x]) return this.regions[y * 4096 + x]
    // Forgive a near miss, small islands are hard to hit
    for (let r = 4; r <= 22; r += 6) for (let a = 0; a < 12; a++) { const v = this.regions[Math.min(2047, Math.max(0, y + Math.round(Math.sin(a / 1.91) * r))) * 4096 + ((x + Math.round(Math.cos(a / 1.91) * r) + 4096) % 4096)]; if (v) return v }
    return 0
  }
  /** Colour regions. Each entry: id -> r, g, b, strength, lights, flicker. */
  paint(m: Map<number, [number, number, number, number, number, number]>, sel: number) {
    this.lutT.fill(0)
    for (let i = 0; i < 256; i++) this.lutT[1024 + i * 4] = 1
    for (const [id, [r, g, b, a, l, f]] of m) { this.lutT.set([r, g, b, a], id * 4); this.lutT.set([l, f, 0, 0], 1024 + id * 4) }
    if (sel) this.lutT[1024 + sel * 4 + 2] = 1
    this.u.uSel.value = sel
  }
  setCams(l: [number, number][]) {
    // One light for each neighbourhood. London alone has eight hundred cameras.
    const cells = new Map<string, [number, number]>()
    for (const c of l) cells.set(`${Math.round(c[0] / 0.7)},${Math.round((c[1] * Math.cos(c[0] * D)) / 0.7)}`, c)
    l = [...cells.values()]
    const p = new Float32Array(l.length * 3)
    l.forEach(([la, lo], i) => { const v = onGlobe(la, lo, 1.002); p.set([v.x, v.y, v.z], i * 3) })
    this.cams.geometry.setAttribute('position', new THREE.BufferAttribute(p, 3))
  }
  /** Air stations. rows holds one value list per moment, -1 where nothing was measured. */
  private markers=new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({size:2.8,sizeAttenuation:false,color:0xffba6a}))
  locations(rows:{lat:number;lon:number}[]){
    const g=this.markers.geometry
    g.dispose();g.setAttribute('position',new THREE.Float32BufferAttribute(rows.flatMap(p=>onGlobe(p.lat,p.lon,1.004).toArray()),3))
    g.computeBoundingSphere()
    if(!this.markers.parent)this.group.add(this.markers)
    this.markers.visible=!!rows.length
  }
  private air: { n: number; at: (i: number, k: number) => number } | null = null
  private airF = -1
  setAir(l: [number, number][], at: (i: number, k: number) => number) {
    const g = this.dots.geometry, p = new Float32Array(l.length * 3)
    l.forEach(([la, lo], i) => { const v = onGlobe(la, lo, 1.0025); p.set([v.x, v.y, v.z], i * 3) })
    g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    for (const k of ['va', 'vb']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(l.length), 1))
    this.air = { n: l.length, at }; this.airF = -1
  }
  airTime(f: number) {
    if (!this.air) return
    const k = Math.floor(f)
    if (k !== this.airF) { this.airF = k; for (const [a, j] of [['va', k], ['vb', k + 1]] as const) { const at = this.dots.geometry.attributes[a] as THREE.BufferAttribute; for (let i = 0; i < this.air.n; i++) (at.array as Float32Array)[i] = this.air.at(i, j); at.needsUpdate = true } }
    this.dotsU.uMix.value = f - k
  }
  setRadar(i: number, n: number, raw: Uint8Array) {
    if (this.radarTex.length !== n) { this.radarTex.forEach((t) => t?.dispose()); this.radarTex = new Array(n).fill(null); this.radarRaw = new Array(n).fill(null) }
    const t = new THREE.DataTexture(raw, 2048, 1024, THREE.RGFormat)
    t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true
    this.radarTex[i]?.dispose(); this.radarTex[i] = t; this.radarRaw[i] = raw
    if (i === n - 1) { this.radarTime(n - 1); this.rainOn(raw) }
  }
  setCover(raw: Uint8Array) { const t = new THREE.DataTexture(raw, 1024, 512, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; this.u.uCover.value = t }
  radarTime(f: number) {
    const n = this.radarTex.length, a = Math.min(n - 1, Math.max(0, Math.floor(f))), find = (i: number) => { for (let k = i; k < n; k++) if (this.radarTex[k]) return this.radarTex[k]!; return this.zero }
    this.u.uRa.value = find(a); this.u.uRb.value = find(Math.min(n - 1, a + 1)); this.u.uRm.value = f - a
  }
  /** Strength over a point in every loaded frame. */
  radarOver(lat: number, lon: number) {
    const x = Math.floor(((lon + 180) / 360) * 2048), y = Math.floor(((90 - lat) / 180) * 1024)
    return this.radarRaw.map((r) => { if (!r) return null; let m = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) m = Math.max(m, r[(Math.min(1023, Math.max(0, y + j)) * 2048 + ((x + i + 2048) % 2048)) * 2]); return m })
  }
  /** Lets rain and snow fall where the radar sees them. */
  private rainOn(raw: Uint8Array) {
    const g = this.fall.geometry, P = g.attributes.position.array as Float32Array, K = g.attributes.kind.array as Float32Array, S = g.attributes.seed.array as Float32Array, r = rng(9)
    let n = 0, tries = 0
    while (n < K.length && tries < 900000) {
      tries++
      const la = Math.asin(r() * 1.96 - 0.98) / D, lo = r() * 360 - 180, i = (Math.floor(((90 - la) / 180) * 1024) * 2048 + Math.floor(((lo + 180) / 360) * 2048)) * 2
      if (raw[i] < 50 || raw[i] / 255 < r() * 0.8) continue
      const v = onGlobe(la, lo, 1.002); P.set([v.x, v.y, v.z], n * 3); K[n] = raw[i + 1] > 100 ? 0 : 1; S[n] = r(); n++
    }
    g.setDrawRange(0, n)
    for (const a of Object.values(g.attributes)) (a as THREE.BufferAttribute).needsUpdate = true
    this.fallU.uGate.value = 1
  }

  setClouds(t: THREE.Texture) {
    t.wrapS = THREE.RepeatWrapping
    t.anisotropy = 4
    this.u.uClouds.value = t
  }

  setData(d: SkyPayload) {
    if (d.ovation) {
      const raw = Uint8Array.from(atob(d.ovation), (c) => c.charCodeAt(0))
      const f = new Uint8Array(raw.length)
      for (let i = 0; i < raw.length; i++) f[i] = Math.min(255, raw[i] * 2.55)
      const t = new THREE.DataTexture(f, 360, 181, THREE.RedFormat)
      t.wrapS = THREE.RepeatWrapping
      t.magFilter = t.minFilter = THREE.LinearFilter
      t.unpackAlignment = 1
      t.needsUpdate = true
      this.u.uOv.value = t
    }
    const g = this.fall.geometry
    const P = g.attributes.position.array as Float32Array, K = g.attributes.kind.array as Float32Array, S = g.attributes.seed.array as Float32Array
    const r = rng(5)
    let n = 0
    // Until radar has loaded, rain falls where the forecast model puts it
    if (!this.fallU.uGate.value) for (const p of d.places) {
      const isSnow = p.now.snow > 0.02
      const amt = isSnow ? 40 + p.now.snow * 160 : p.now.rain > 0.05 ? 30 + p.now.rain * 45 : 0
      for (let i = 0; i < Math.min(amt, 260) && n < K.length; i++, n++) {
        const a = r() * 6.283, q = Math.sqrt(r()) * 2.6
        const v = onGlobe(p.lat + Math.sin(a) * q, p.lon + (Math.cos(a) * q) / Math.max(0.2, Math.cos(p.lat * D)), 1.002)
        P.set([v.x, v.y, v.z], n * 3); K[n] = isSnow ? 0 : 1; S[n] = r()
      }
    }
    if (!this.fallU.uGate.value) { g.setDrawRange(0, n); for (const a of Object.values(g.attributes)) (a as THREE.BufferAttribute).needsUpdate = true }
    if (d.shower) {
      const gm = lst(d.updated, 0)
      this.streakU.uDir.value.copy(onGlobe(d.shower.dec, d.shower.ra - gm))
    }
    this.setSun(d.updated)
  }

  setSun(ms: number) {
    const s = sunEq(ms)
    this.u.uSun.value.copy(onGlobe(s.dec, s.ra - lst(ms, 0)))
  }

  face(lat: number, lon: number, tilt = 0.74) {
    this.focus = { lat, lon }
    let y = -Math.PI / 2 - lon * D
    while (y - this.tYaw > Math.PI) y -= Math.PI * 2
    while (y - this.tYaw < -Math.PI) y += Math.PI * 2
    this.tYaw = y
    this.tPitch = lat * D * tilt
    this.spin = 0
  }

  /** Returns lat/lon under a pointer in NDC, or null when it misses. */
  pick(x: number, y: number) {
    const rc = new THREE.Raycaster()
    rc.setFromCamera(new THREE.Vector2(x, y), this.camera)
    const hit = rc.ray.intersectSphere(new THREE.Sphere(this.group.position, 1), new THREE.Vector3())
    if (!hit) return null
    const p = this.group.worldToLocal(hit).normalize()
    return { lat: Math.asin(p.y) / D, lon: Math.atan2(-p.z, p.x) / D }
  }

  private tmp = new THREE.Vector3()
  private q = new THREE.Quaternion()
  private q2 = new THREE.Quaternion()
  /** Screen position of a place, with 0..1 visibility. */
  project(lat: number, lon: number, w: number, h: number) {
    const v = this.tmp.copy(onGlobe(lat, lon, 1.004)).applyMatrix4(this.group.matrixWorld)
    const n = v.clone().sub(this.group.position).normalize()
    const vis = n.dot(this.camera.position.clone().sub(v).normalize())
    v.project(this.camera)
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, vis: THREE.MathUtils.smoothstep(vis, 0.08, 0.3) }
  }

  update(dt: number, time: number, px: number) {
    this.u.uTime.value = time
    this.fallU.uPx.value = px
    const k = 1 - Math.exp(-dt * 2.1)
    this.tYaw += this.spin * dt
    const dv = this.dive
    const pitchT = THREE.MathUtils.lerp(this.tPitch, this.focus.lat * D, dv)
    this.yaw += (this.tYaw - this.yaw) * k
    this.pitch += (pitchT - this.pitch) * (dv > 0 ? 1 - Math.exp(-dt * 5) : k)
        const e = dv * dv * dv
    this.group.position.set(this.layout.x * (1 - THREE.MathUtils.smoothstep(dv, 0, 0.75)), this.layout.y * (1 - THREE.MathUtils.smoothstep(dv, 0, 0.75)), 0)
    this.zoom += (this.tZoom - this.zoom) * k
    const near = 1 + (this.layout.dist - 1) / this.zoom
    const away = 1 - THREE.MathUtils.smoothstep(dv, 0, 0.75)
    let turn = 0
    if (this.layout.x > 0) {
      // Coming closer keeps the edge of the planet where it was, clear of the words, and turns the chosen place into view
      const aim = Math.atan(this.layout.x / this.layout.dist), edge = aim - Math.asin(1 / Math.hypot(this.layout.x, this.layout.dist))
      let lo = 0, hi = 4
      for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (Math.atan(m / near) - Math.asin(1 / Math.hypot(m, near)) < edge) lo = m; else hi = m }
      this.shift += (this.tShift - this.shift) * k
      const x = (lo + hi) / 2, see = aim * (1 - this.shift), b = -x * Math.sin(see) - near * Math.cos(see), t = -b - Math.sqrt(Math.max(0, b * b - (x * x + near * near - 1)))
      turn = Math.atan2(t * Math.sin(see) - x, near - t * Math.cos(see))
      this.group.position.x = x * away
      this.group.position.y *= near / this.layout.dist
    } else this.group.position.y *= (near / this.layout.dist) * (0.55 + 0.45 / this.zoom)
    this.group.quaternion.setFromAxisAngle(UP, turn * away).multiply(this.q.setFromAxisAngle(RIGHT, this.pitch)).multiply(this.q2.setFromAxisAngle(UP, this.yaw))
    this.camera.position.set(0, 0, THREE.MathUtils.lerp(near, 1.12, 1 - Math.pow(1 - dv, 2) * (1 - e * 0.5)))
    const W = this.weights
    for (const m of ['aurora', 'meteors', 'stars']) W[m] += ((this.lens === 'sky' && this.mode === m ? 1 : 0) - W[m]) * k
    for (const m of ['sky', 'weather', 'internet', 'electricity', 'air']) W[m] += ((this.lens === m ? 1 : 0) - W[m]) * k
    W.clear += ((this.lens === 'weather' && this.mode === 'clear' ? 1 : 0) - W.clear) * k
    const data = W.internet + W.electricity + W.air, wet = W.weather - W.clear
    this.u.uAur.value = (0.34 + 0.66 * W.aurora) * W.sky
    this.fallU.uSnow.value = wet * 0.5 + 0.05 * W.sky
    this.fallU.uRain.value = wet * 0.34 + 0.04 * W.sky
    this.streakU.uK.value = W.meteors
    this.u.uRk.value = W.weather - 0.8 * W.clear
    this.u.uRegK.value = W.internet + W.electricity
    this.u.uVivid.value = W.clear
    this.u.uCalm.value = Math.min(1, data + wet * 0.62)
    this.u.uCloudK.value = 1 - 0.86 * data - 0.66 * wet
    const lc = this.u.uLamp.value as THREE.Vector3
    lc.set(0.62 + 0.38 * W.electricity, 0.80 - 0.1 * W.electricity, 1.05 - 0.45 * W.electricity)
    this.dotsU.uK.value = W.air; this.dotsU.uZ.value = this.zoom
    ;(this.cams.material as THREE.ShaderMaterial).uniforms.uK.value = W.weather * 0.9 + W.sky * 0.5
    const f = 1 - Math.exp(-dt * 4)
    for (let i = 0; i < this.lut.length; i++) this.lut[i] += (this.lutT[i] - this.lut[i]) * f
    this.lutTex.needsUpdate = this.u.uRegK.value > 0.005
    this.group.updateMatrixWorld()
    this.camera.updateMatrixWorld()
    this.u.uCam.value.copy(this.camera.position)
    this.group.worldToLocal(this.u.uCam.value)
  }
}
