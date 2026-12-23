import type { Conditions, Mode } from './types'
const N = '\u00A0'
export const deg = (t: number) => { const r = Math.round(t); return `${r < 0 ? '\u2212' : ''}${Math.abs(r)}°` }
export const pct = (v: number) => `${Math.round(v)}%`
export function clock(ms: number, off: number) { return new Date(ms + off * 1000).toISOString().slice(11, 16) }
export function light(alt: number) { return alt > 6 ? 'daylight' : alt > -0.8 ? 'low sun' : alt > -6 ? 'twilight' : alt > -13 ? 'deep twilight' : 'full dark' }
export function cloudWord(c: number) { return c < 0.1 ? 'clear sky' : c < 0.35 ? 'mostly clear' : c < 0.7 ? 'broken cloud' : c < 0.93 ? 'mostly cloudy' : 'overcast' }
export const mm = (v: number) => `${v < 10 ? v.toFixed(1) : Math.round(v)}${N}mm an hour`
export const cm = (v: number) => `${v < 0.1 ? 'under 0.1' : v.toFixed(1)}${N}cm an hour`
export function reading(m: Mode, c: Conditions, rate: number) {
  if (m === 'aurora') return c.sunAlt > -7 ? 'too light for aurora' : `${pct(c.aurora)} aurora chance`
  if (m === 'snow') return c.snow > 0.02 ? cm(c.snow) : 'no snow falling'
  if (m === 'rain') return c.rain > 0.05 ? mm(c.rain) : 'no rain falling'
  if (m === 'stars') return c.sunAlt > -10 ? 'not dark yet' : c.sunAlt > -18 ? 'nearly dark' : 'fully dark'
  if (m === 'clear') return c.sunAlt > 0 ? (c.sunAlt < 14 ? 'low golden sun' : c.cloud < 0.12 ? 'blue sky' : 'mostly blue') : 'sun is down'
  return c.sunAlt > -7 ? 'too light for meteors' : `${Math.round(rate)} meteors an hour`
}
export function coords(lat: number, lon: number) { return `${Math.abs(lat).toFixed(1)}°${N}${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(1)}°${N}${lon >= 0 ? 'E' : 'W'}` }
/** How good an hour is for the thing you came to see. */
export function hourScore(m: Mode, c: Conditions) {
  const dark = c.sunAlt < -12 ? 1 : c.sunAlt < -6 ? 0.5 : 0
  if (m === 'aurora') return c.aurora * dark * (1 - c.cloud)
  if (m === 'meteors') return dark * (1 - c.cloud)
  if (m === 'stars') return (c.sunAlt < -16 ? 1 : c.sunAlt < -10 ? 0.4 : 0) * Math.pow(1 - c.cloud, 1.5)
  if (m === 'clear') return c.sunAlt > 2 ? Math.pow(1 - c.cloud, 2) * (c.rain > 0.05 ? 0.2 : 1) : 0
  return m === 'snow' ? c.snow : c.rain
}
const S: [number, number[]][] = [[-18, [9, 17, 34]], [-12, [16, 30, 58]], [-6, [52, 74, 116]], [-1, [150, 118, 120]], [5, [186, 164, 148]], [18, [126, 168, 206]]]
/** The colour of the sky at that hour, for the night strip. */
export function skyCss(alt: number, cloud: number) {
  let i = 0; while (i < S.length - 2 && alt > S[i + 1][0]) i++
  const t = Math.min(1, Math.max(0, (alt - S[i][0]) / (S[i + 1][0] - S[i][0]))), a = S[i][1], b = S[i + 1][1]
  const g = alt < -10 ? [38, 45, 56] : [128, 134, 142]
  return `rgb(${a.map((v, k) => Math.round((v + (b[k] - v) * t) * (1 - cloud * 0.55) + g[k] * cloud * 0.55)).join(' ')})`
}
export const ago = (ms: number, now = Date.now()) => { const m = Math.max(0, Math.round((now - ms) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago` }
/** Clock time where the visitor is. */
export const here = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
export const signed = (v: number, d = 0) => `${v < 0 ? '\u2212' : '+'}${Math.abs(v).toFixed(d)}`
/** One sky in a few words, for somebody who did not come looking for anything in particular. */
export const plainFacts = (c: Conditions, now: number, off: number) => [
  c.snow > 0.02 ? 'Snowing' : c.rain > 0.05 ? 'Raining' : cloudWord(c.cloud).replace(/^./, (l) => l.toUpperCase()),
  ...(c.aurora >= 5 && c.sunAlt < -7 ? [`${pct(c.aurora)} aurora chance`] : []),
  deg(c.temp),
  `${clock(now, off)}, ${light(c.sunAlt)}`,
]
