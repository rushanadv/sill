import { kmBetween } from '@/lib/places'
import type { Orbit } from '@/lib/station'
import { get, json, live, median, within } from './cache'
import type { Measured, SpacePayload } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any */
const N = 'https://services.swpc.noaa.gov'
const recent = (l: any[], k: string) => { const cut = Date.now() - 20 * 60e3; return median(l.filter((r) => r.active && Date.parse(r.time_tag + 'Z') > cut).map((r) => r[k])) }

/** The solar wind a million miles upstream. What it carries reaches the sky here within the hour. */
const wind = () => live('solar-wind', 300e3, async () => {
  const [w, m] = await Promise.all([json<any[]>(`${N}/json/rtsw/rtsw_wind_1m.json`), json<any[]>(`${N}/json/rtsw/rtsw_mag_1m.json`)])
  const speed = recent(w, 'proton_speed'), bz = recent(m, 'bz_gsm')
  if (speed === null && bz === null) throw new Error('no fresh solar wind readings')
  return { speed: speed === null ? null : Math.round(speed), bz: bz === null ? null : +bz.toFixed(1) }
}, { stale: 1800e3 })

const power = () => live('hemi-power', 300e3, async () => {
  const r = (await (await get(`${N}/text/aurora-nowcast-hemi-power.txt`)).text()).trim().split('\n').at(-1)!.trim().split(/\s+/)
  if (!(+r[2] >= 0)) throw new Error('unreadable')
  return { north: +r[2], south: +r[3] }
}, { stale: 3600e3 })

/** The strongest storm level NOAA is watching or warning for. Old notices drop out by themselves. */
const storm = () => live('noaa-alerts', 600e3, async () => {
  const l = await json<any[]>(`${N}/products/alerts.json`), cut = Date.now() - 36 * 3600e3
  let top: { level: number; kind: 'watch' | 'warning'; t: number } | null = null
  for (const a of l) {
    const t = Date.parse(a.issue_datetime.replace(' ', 'T') + 'Z'), s = String(a.message)
    if (t < cut || /CANCEL/i.test(s)) continue
    const kind = /WATCH:/.test(s) ? 'watch' as const : /WARNING:/.test(s) ? 'warning' as const : null, g = [...s.matchAll(/\bG([1-5])\b/g)].map((m) => +m[1])
    if (kind && g.length && Math.max(...g) > (top?.level ?? 0)) top = { level: Math.max(...g), kind, t }
  }
  return { top }
}, { stale: 6 * 3600e3 })

const orbit = () => live<Orbit>('iss', 6 * 3600e3, async () => {
  const [o] = await json<any[]>('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json')
  return { epoch: Date.parse(o.EPOCH + 'Z'), n: +o.MEAN_MOTION, nd: +o.MEAN_MOTION_DOT, e: +o.ECCENTRICITY, i: +o.INCLINATION, node: +o.RA_OF_ASC_NODE, peri: +o.ARG_OF_PERICENTER, m: +o.MEAN_ANOMALY }
}, { keep: true, stale: 3 * 86400e3, rest: 2 * 3600e3 })

export async function spaceNow(): Promise<SpacePayload> {
  const [w, p, s, iss] = await Promise.all([within(wind(), 12000), within(power(), 9000), within(storm(), 9000), within(orbit(), 9000)])
  return { updated: Date.now(), wind: w, power: p, storm: s?.top ?? null, iss }
}

const WORDS: [RegExp, string][] = [[/TS/, 'thunderstorm'], [/FZRA|FZDZ/, 'freezing rain'], [/(RA.*SN|SN.*RA)/, 'rain and snow'], [/SHSN/, 'snow showers'], [/\+SN/, 'heavy snow'], [/-SN/, 'light snow'], [/SN/, 'snow'], [/SHRA/, 'rain showers'], [/\+RA/, 'heavy rain'], [/-RA/, 'light rain'], [/RA/, 'rain'], [/DZ/, 'drizzle'], [/FG/, 'fog'], [/BR/, 'mist'], [/HZ|FU|DU/, 'haze']]
/** What instruments at the nearest airport say, to set beside the forecast. */
export async function measuredAt(lat: number, lon: number): Promise<Measured | null> {
  const la = Math.round(lat * 2) / 2, w = Math.min(6, 1.3 / Math.max(0.15, Math.cos((la * Math.PI) / 180))), lo = Math.round(lon * 2) / 2
  const l = await live<any[]>(`metar-${la},${lo}`, 900e3, async () => { const r = await get(`https://aviationweather.gov/api/data/metar?bbox=${(la - 1.1).toFixed(2)},${(lo - w).toFixed(2)},${(la + 1.1).toFixed(2)},${(lo + w).toFixed(2)}&format=json`, 10000); return r.status === 204 ? [] : r.json() }, { stale: 3600e3 })
  const near = l.filter((m) => m.temp != null && Date.now() - m.obsTime * 1e3 < 2 * 3600e3).map((m) => ({ m, km: kmBetween(lat, lon, m.lat, m.lon) })).filter((x) => x.km < 90).sort((a, b) => a.km - b.km)[0]
  if (!near) return null
  const { m, km } = near, cover: Record<string, string> = { CLR: 'clear', SKC: 'clear', CAVOK: 'clear', NCD: 'clear', NSC: 'clear', FEW: 'a few clouds', SCT: 'scattered cloud', BKN: 'mostly cloudy', OVC: 'overcast', OVX: 'sky hidden' }
  return { name: String(m.name).split(',')[0].replace(/\bArpt\b/, 'airport').replace(/\bIntl\b/, 'International').replace('/', ', '), km: Math.round(km), t: m.obsTime * 1e3, temp: +m.temp, wind: m.wspd == null ? null : Math.round(m.wspd * 1.852), sky: m.wxString ? WORDS.find(([r]) => r.test(m.wxString))?.[1] ?? null : null, cover: cover[m.cover] ?? null }
}
