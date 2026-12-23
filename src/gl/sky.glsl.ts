/** Uniforms shared by every material that needs to know what the sky is doing. */
export const SKY_UNIFORMS = /* glsl */ `
uniform sampler2D uNoise;
uniform float uTime;
uniform vec3 uZen, uMid, uHor, uGlow;
uniform vec3 uSunDir, uMoonDir;
uniform float uMoonPhase, uMoonLit, uMoonUp;
uniform float uNight;
uniform float uAurora, uAuroraShift, uAuroraRed;
uniform float uCloud, uStorm;
uniform vec3 uCloudLit, uCloudDark;
uniform vec2 uWind;
uniform mat3 uToGal;
uniform float uStarGain;
uniform vec3 uTown;
`

export const SKY_BASE = /* glsl */ `
vec3 skyBase(vec3 d){
  float y = max(d.y, 0.0);
  vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.22, y));
  c = mix(c, uZen, smoothstep(0.12, 0.85, y));
  float s = max(dot(normalize(vec3(d.x, d.y*0.55, d.z)), normalize(vec3(uSunDir.x, max(uSunDir.y,-0.05)*0.55, uSunDir.z))), 0.0);
  c += uGlow * (pow(s, 5.0)*0.42 + pow(s, 28.0)*0.6) * exp(-y*4.2);
  // sun disc
  float sd = max(dot(d, uSunDir), 0.0);
  c += uGlow * (smoothstep(0.99990, 0.99996, sd)*26.0 + pow(sd, 900.0)*1.4) * step(-0.02, uSunDir.y);
  return c;
}

vec3 milkyWay(vec3 d){
  if(uNight < 0.02) return vec3(0.0);
  vec3 g = uToGal * d;
  float b = asin(clamp(g.z,-1.0,1.0));
  float l = atan(g.y, g.x);
  vec2 p = vec2(l*0.32, b*0.62);
  float n1 = texture(uNoise, p*1.2).r;
  float n2 = texture(uNoise, p*3.6 + 0.3).g;
  float n3 = texture(uNoise, p*9.0 + 0.7).b;
  float core = exp(-pow(l/0.75, 2.0));
  float w = 0.10 + 0.09*core;
  float band = exp(-pow((b + (n1-0.5)*0.12)/w, 2.0));
  float dust = smoothstep(0.42, 0.68, n2*0.6 + n1*0.35 + n3*0.12) * exp(-pow((b-0.02)/(w*0.55), 2.0));
  float v = band*(0.45 + 0.8*n2*n3*2.0)*(0.42 + 1.4*core)*(1.0 - 0.82*dust);
  vec3 tint = mix(vec3(0.55,0.68,1.0), vec3(1.0,0.80,0.60), core*0.8 + 0.1);
  return tint * v * 0.066 * uNight * uStarGain * smoothstep(-0.02, 0.35, d.y);
}

vec3 moon(vec3 d){
  if(uMoonUp < 0.01) return vec3(0.0);
  float m = dot(d, uMoonDir);
  float ang = acos(clamp(m, -1.0, 1.0));
  const float R = 0.0135;
  vec3 col = vec3(0.0);
  if(ang < R*1.1){
    vec3 r = normalize(cross(vec3(0.0,1.0,0.0), uMoonDir));
    vec3 u = cross(uMoonDir, r);
    vec2 q = vec2(dot(d, r), dot(d, u))/R;
    float rr = dot(q,q);
    float z = sqrt(max(1.0-rr, 0.0));
    float ph = uMoonPhase*6.28318;
    vec3 L = vec3(sin(ph), 0.0, -cos(ph));
    float lit = smoothstep(-0.06, 0.25, dot(vec3(-q.x, q.y, z), L));
    float mare = texture(uNoise, q*0.055 + 0.21).r*0.7 + texture(uNoise, q*0.16 + 0.5).g*0.3;
    float alb = mix(0.55, 1.1, smoothstep(0.36, 0.62, mare));
    col += vec3(1.0,0.96,0.88) * (lit*alb*1.7 + 0.012) * smoothstep(1.02, 0.94, rr);
  }
  float halo = exp(-ang*26.0)*0.16 + exp(-ang*7.0)*0.045 + 0.0011/(ang*ang*60.0+0.05);
  col += vec3(0.70,0.80,1.0) * halo * uMoonLit;
  return col * uMoonUp * (1.0 - smoothstep(0.70, 0.90, uCloud));
}
`

export const SKY_VOLUME = /* glsl */ `
/* Aurora: emission along the field line above folded curtains, 100 to 290 km up. One unit = 100 km. */
vec3 aurora(vec3 rd, float jit, const int N){
  if(rd.y < 0.012 || uAurora < 0.004) return vec3(0.0);
  float inv = 1.0/(rd.y + 0.055);
  float t = uTime;
  vec3 acc = vec3(0.0);
  float fN = float(N);
  for(int i=0;i<N;i++){
    float f = (float(i)+jit)/fN;
    float hh = 2.0*f*f*(0.35 + 0.65*f) + 0.002;
    float dh = 2.0*(0.70*f + 1.95*f*f)/fN;
    float h = 1.0 + hh;
    vec2 p = vec2(rd.x, -rd.z)*h*inv;
    float dist = length(p);
    vec2 q = vec2(p.x, p.y - uAuroraShift);
    vec4 a = texture(uNoise, q*0.034 + vec2(t*0.00075, -t*0.0005));
    vec4 b = texture(uNoise, q*0.115 + a.xy*0.22 + vec2(-t*0.0021, t*0.0012));
    vec2 w = q + (a.xy-0.5)*vec2(5.2,4.6) + (b.xy-0.5)*vec2(1.5,1.25);
    float k = w.y/1.75;
    float id = floor(k + 0.5);
    float d = (k - id)*1.75;
    float sheet = exp(-d*d/0.0085) + 0.22*exp(-abs(d)*(d>0.0?3.2:9.0));
    float oval = exp(-pow(w.y/(2.2 + 1.6*uAurora), 2.0));
    // rays run along the curtain and stay fixed in height
    float u = w.x + id*7.31;
    float r1 = texture(uNoise, vec2(u*0.34 + t*0.0045, id*0.37 + t*0.0016)).b;
    float r2 = texture(uNoise, vec2(u*1.25 - t*0.009, id*0.61 + 0.2)).a;
    float r3 = texture(uNoise, vec2(u*2.9 + t*0.013, id*0.43 + 0.6)).r;
    float ray = smoothstep(0.34, 0.72, r1*0.42 + r2*0.34 + r3*0.26);
    float pulse = 0.22 + 0.78*smoothstep(0.30, 0.62, texture(uNoise, vec2(u*0.052 - t*0.0062, id*0.23 + t*0.002)).g);
    float top = mix(0.15, 0.70, ray*pulse) * (0.75 + 0.6*uAurora);
    float e = smoothstep(0.0, 0.035, hh) * (exp(-hh/top*1.7) + 0.10*exp(-hh*1.1)*ray);
    float amp = sheet*oval*e*(0.22 + 1.5*ray*ray)*(0.18 + 1.05*pulse);
    vec3 col = mix(vec3(0.10,1.0,0.42), vec3(0.06,0.78,0.72), smoothstep(0.10,0.42,hh));
    col = mix(col, vec3(0.42,0.24,0.95), smoothstep(0.34,0.85,hh)*0.85);
    col = mix(col, vec3(1.0,0.10,0.30), smoothstep(0.75,1.45,hh)*(0.35+0.65*uAuroraRed));
    col += vec3(1.0,0.16,0.62) * exp(-hh*26.0) * ray * pulse * smoothstep(0.35,0.9,uAurora) * 1.1;
    acc += col * amp * dh * min(inv, 5.5) * exp(-dist*0.085);
  }
  return acc * uAurora * 3.7 * smoothstep(0.012, 0.11, rd.y);
}

float cloudField(vec2 p){
  float n = texture(uNoise, p*0.050).r*0.50;
  n += texture(uNoise, p*0.13 + 0.31).g*0.27;
  n += texture(uNoise, p*0.34 + 0.72).b*0.15;
  n += texture(uNoise, p*0.83 + 0.11).a*0.08;
  return n;
}

/* Premultiplied cloud colour and opacity. */
vec4 clouds(vec3 rd, vec3 aur){
  if(rd.y < 0.0 || uCloud < 0.01) return vec4(0.0);
  vec2 p = rd.xz/(rd.y + 0.13)*1.5 + uWind*uTime;
  p += (texture(uNoise, p*0.07 + uTime*0.0006).xy - 0.5)*1.6;
  float n = cloudField(p);
  float c = uCloud;
  float th = mix(0.68, 0.30, smoothstep(0.0, 1.0, c));
  float d = smoothstep(th, th + mix(0.17, 0.24, c), n);
  float over = smoothstep(0.82, 1.0, c);
  d = max(d*smoothstep(0.0,0.12,c), over*(0.80 + 0.2*n));
  vec3 L = uMoonUp > 0.05 && uSunDir.y < -0.05 ? uMoonDir : uSunDir;
  vec2 ld = normalize(L.xz + 1e-4)*0.55;
  float n2 = cloudField(p + ld*(1.0 - 0.6*max(L.y,0.0)));
  float lit = clamp(0.42 + (n - n2)*4.6, 0.0, 1.0);
  lit *= mix(1.0, 0.55 + 0.9*(1.0-n), over);
  vec3 col = mix(uCloudDark, uCloudLit, lit);
  float fwd = pow(max(dot(rd, L), 0.0), 12.0);
  col += uCloudLit * fwd * (1.0-d*0.65) * 1.5;
  col += uGlow * 0.55 * pow(max(dot(normalize(vec3(rd.x,0.12,rd.z)), normalize(vec3(uSunDir.x,0.12,uSunDir.z))),0.0), 4.0) * exp(-rd.y*3.0) * (0.3+0.7*lit);
  col += uTown * exp(-rd.y*5.5) * (0.5 + 0.7*n);
  col += aur * 0.16 + vec3(0.02,0.075,0.045)*uAurora*(0.4+0.6*lit)*uNight;
  float a = d * mix(0.93, 0.985, uStorm);
  col = mix(uHor*0.8 + uTown*0.3, col, smoothstep(-0.01, 0.10, rd.y));
  a *= smoothstep(-0.005, 0.05, rd.y);
  return vec4(col*a, a);
}

vec4 volume(vec3 rd, float jit, const int N){
  vec3 au = aurora(rd, jit, N);
  vec4 cl = clouds(rd, au);
  // aurora is behind the cloud deck
  return vec4(au*(1.0-cl.a) + cl.rgb, cl.a);
}
`

/** Light reaching things on the ground. */
export const GROUND_LIGHT = /* glsl */ `
uniform vec3 uAmb;
uniform vec3 uKeyDir, uKeyCol;
uniform vec3 uFog;
uniform float uFogK;
uniform float uSnow;
uniform vec4 uLamps[6];
uniform float uLampOn;
const vec3 LAMP = vec3(1.0, 0.50, 0.17);
vec3 lampLight(vec3 p, vec3 n, float wrap){
  vec3 s = vec3(0.0);
  for(int i=0;i<6;i++){
    vec3 v = uLamps[i].xyz - p;
    float d2 = dot(v,v);
    float nl = clamp((dot(n, v*inversesqrt(d2+1e-4)) + wrap)/(1.0+wrap), 0.0, 1.0);
    s += LAMP * uLamps[i].w * nl / (0.18 + d2*0.95);
  }
  return s * uLampOn;
}
vec3 applyFog(vec3 c, float d){ return mix(uFog, c, exp(-d*uFogK)); }
`
