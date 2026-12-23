import { compass, lst, sunAlt, sunEq } from './astro'

/** Orbit of the Space Station as CelesTrak publishes it. */
export interface Orbit { epoch: number; n: number; nd: number; e: number; i: number; node: number; peri: number; m: number }
export interface Pass { start: number; peak: number; end: number; alt: number; from: string; to: string; az: number }
const D = Math.PI / 180, MU = 398600.4418, RE = 6378.137, J2 = 1.08262668e-3

/** Two-body motion with the slow drifts the Earth's bulge causes. Good to a few seconds within a day or two of the epoch. */
export function stationAt(o: Orbit, lat: number, lon: number, ms: number) {
  const days = (ms - o.epoch) / 86400e3, n0 = (o.n * 2 * Math.PI) / 86400, a = Math.cbrt(MU / (n0 * n0)), p = a * (1 - o.e * o.e), k = 1.5 * J2 * (RE / p) ** 2 * n0 * 86400, ci = Math.cos(o.i * D)
  const node = o.node * D - k * ci * days, peri = o.peri * D + k * (2 - 2.5 * Math.sin(o.i * D) ** 2) * days, M = o.m * D + 2 * Math.PI * (o.n * days + o.nd * days * days)
  let E = M
  for (let q = 0; q < 5; q++) E -= (E - o.e * Math.sin(E) - M) / (1 - o.e * Math.cos(E))
  const v = 2 * Math.atan2(Math.sqrt(1 + o.e) * Math.sin(E / 2), Math.sqrt(1 - o.e) * Math.cos(E / 2)), r = a * (1 - o.e * Math.cos(E)), u = v + peri, cu = Math.cos(u), su = Math.sin(u), cn = Math.cos(node), sn = Math.sin(node), si = Math.sin(o.i * D)
  const s = [r * (cn * cu - sn * su * ci), r * (sn * cu + cn * su * ci), r * su * si]
  const th = lst(ms, lon) * D, ph = lat * D, f = 1 / 298.257, C = 1 / Math.sqrt(1 - (2 * f - f * f) * Math.sin(ph) ** 2), g = [RE * C * Math.cos(ph) * Math.cos(th), RE * C * Math.cos(ph) * Math.sin(th), RE * C * (1 - f) ** 2 * Math.sin(ph)]
  const d = s.map((x, q) => x - g[q]), up = Math.cos(ph) * Math.cos(th) * d[0] + Math.cos(ph) * Math.sin(th) * d[1] + Math.sin(ph) * d[2], ea = -Math.sin(th) * d[0] + Math.cos(th) * d[1], no = -Math.sin(ph) * Math.cos(th) * d[0] - Math.sin(ph) * Math.sin(th) * d[1] + Math.cos(ph) * d[2]
  const q = sunEq(ms), sun = [Math.cos(q.dec * D) * Math.cos(q.ra * D), Math.cos(q.dec * D) * Math.sin(q.ra * D), Math.sin(q.dec * D)], along = s[0] * sun[0] + s[1] * sun[1] + s[2] * sun[2], off = Math.sqrt(Math.max(0, r * r - along * along))
  const lonS = ((Math.atan2(s[1], s[0]) / D - lst(ms, 0)) % 360 + 540) % 360 - 180
  return { alt: Math.atan2(up, Math.hypot(ea, no)) / D, az: ((Math.atan2(ea, no) / D) + 360) % 360, lit: along > 0 || off > RE, km: Math.hypot(...d), lat: Math.asin(s[2] / r) / D, lon: lonS }
}

/** The next time it can be seen with the naked eye: the ground is dark, the Station is still in sunlight, and it climbs above the trees. */
export function nextPass(o: Orbit, lat: number, lon: number, from: number, hours = 18): Pass | null {
  if (Math.abs(lat) > 62) return null
  let run: { t: number; alt: number; az: number }[] = []
  for (let t = from; t < from + hours * 3600e3; t += 20e3) {
    const s = stationAt(o, lat, lon, t), seen = s.alt > 10 && s.lit && sunAlt(lat, lon, t) < -5
    if (seen) { run.push({ t, alt: s.alt, az: s.az }); continue }
    if (run.length > 3) { const top = run.reduce((a, b) => (b.alt > a.alt ? b : a)); if (top.alt > 18) return { start: run[0].t, peak: top.t, end: run.at(-1)!.t, alt: top.alt, az: top.az, from: compass(run[0].az), to: compass(run.at(-1)!.az) } }
    run = []
    if (s.alt < -25) t += 240e3
  }
  return null
}
