// Low-precision astronomy. Good to a fraction of a degree, which is finer than anyone can see here.
const D = Math.PI / 180
export type V3 = [number, number, number]

export const julian = (ms: number) => ms / 86400000 + 2440587.5
const cent = (ms: number) => (julian(ms) - 2451545) / 36525
const mod = (a: number, n: number) => ((a % n) + n) % n

export function lst(ms: number, lon: number) {
  const d = julian(ms) - 2451545
  return mod(280.46061837 + 360.98564736629 * d + lon, 360)
}

export function sunEq(ms: number) {
  const n = julian(ms) - 2451545
  const L = mod(280.46 + 0.9856474 * n, 360)
  const g = mod(357.528 + 0.9856003 * n, 360) * D
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D
  const eps = 23.439 * D
  return {
    ra: mod(Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) / D, 360),
    dec: Math.asin(Math.sin(eps) * Math.sin(lam)) / D,
    lon: mod(lam / D, 360),
  }
}

export function moonEq(ms: number) {
  const T = cent(ms)
  const L = 218.316 + 481267.8813 * T
  const M = (134.963 + 477198.8676 * T) * D
  const F = (93.272 + 483202.0175 * T) * D
  const Dm = (297.85 + 445267.1115 * T) * D
  const Ms = (357.529 + 35999.05 * T) * D
  const lonE =
    L + 6.289 * Math.sin(M) + 1.274 * Math.sin(2 * Dm - M) + 0.658 * Math.sin(2 * Dm) + 0.214 * Math.sin(2 * M) - 0.186 * Math.sin(Ms) - 0.114 * Math.sin(2 * F)
  const lat = (5.128 * Math.sin(F) + 0.281 * Math.sin(M + F) + 0.278 * Math.sin(M - F)) * D
  const lam = lonE * D
  const eps = 23.439 * D
  const x = Math.cos(lat) * Math.cos(lam)
  const y = Math.cos(eps) * Math.cos(lat) * Math.sin(lam) - Math.sin(eps) * Math.sin(lat)
  const z = Math.sin(eps) * Math.cos(lat) * Math.sin(lam) + Math.cos(eps) * Math.sin(lat)
  return { ra: mod(Math.atan2(y, x) / D, 360), dec: Math.asin(z) / D, lon: mod(lonE, 360) }
}

/** 0 new, 0.5 full */
export function moonPhase(ms: number) {
  return mod(moonEq(ms).lon - sunEq(ms).lon, 360) / 360
}
export const moonLit = (ms: number) => (1 - Math.cos(moonPhase(ms) * 2 * Math.PI)) / 2

export function altAz(ra: number, dec: number, lat: number, lon: number, ms: number) {
  const H = (lst(ms, lon) - ra) * D
  const d = dec * D
  const p = lat * D
  const alt = Math.asin(Math.sin(d) * Math.sin(p) + Math.cos(d) * Math.cos(p) * Math.cos(H))
  const az = Math.atan2(-Math.cos(d) * Math.sin(H), Math.sin(d) * Math.cos(p) - Math.cos(d) * Math.cos(H) * Math.sin(p))
  return { alt: alt / D, az: mod(az / D, 360) }
}

export const sunAlt = (lat: number, lon: number, ms: number) => {
  const s = sunEq(ms)
  return altAz(s.ra, s.dec, lat, lon, ms).alt
}

/** Unit vector in scene space for a compass direction. -Z is the way the visitor faces. */
export function dirFrom(alt: number, az: number, facing: number): V3 {
  const a = alt * D
  const b = (az - facing) * D
  return [Math.sin(b) * Math.cos(a), Math.sin(a), -Math.cos(b) * Math.cos(a)]
}

/** Row-major 3x3: equatorial unit vector -> scene space. */
export function eqToScene(lat: number, lon: number, ms: number, facing: number): number[] {
  const t = lst(ms, lon) * D
  const p = lat * D
  const F = facing * D
  const e = [-Math.sin(t), Math.cos(t), 0]
  const n = [-Math.sin(p) * Math.cos(t), -Math.sin(p) * Math.sin(t), Math.cos(p)]
  const u = [Math.cos(p) * Math.cos(t), Math.cos(p) * Math.sin(t), Math.sin(p)]
  const cf = Math.cos(F)
  const sf = Math.sin(F)
  const right = e.map((v, i) => v * cf - n[i] * sf)
  const fwd = n.map((v, i) => v * cf + e[i] * sf)
  return [...right, ...u, ...fwd.map((v) => -v)]
}

const NAMES = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']
export const compass = (az: number) => NAMES[Math.round(mod(az, 360) / 45) % 8]
