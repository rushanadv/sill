import { gzipSync } from 'node:zlib'
import { kmBetween } from '@/lib/places'
import { get, json, live, median, pool, within } from './cache'
import { cityNear, cities, countryName } from './geo'
import type { AirCity, AirDetail, AirDot, AirPayload } from './types'

/** One place that measures PM2.5. h is hourly, ending now, where the source keeps history. */
interface Station { id: string; name: string; lat: number; lon: number; src: string; now: number; avg: number; t: number; h?: (number | null)[] }
const HOURS = 25
const hourNow = () => Math.floor(Date.now() / 3600e3) * 3600
const times = () => { const n = hourNow(); return Array.from({ length: HOURS }, (_, i) => n - (HOURS - 1 - i) * 3600) }
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
/** Turns hourly values into the two numbers every source is compared on: the last hour and the last 24 hours. */
function fromHours(o: Omit<Station, 'now' | 'avg' | 't'> & { h: (number | null)[] }, ts: number[]): Station | null {
  let i = o.h.length - 1
  while (i >= 0 && o.h[i] === null) i--
  const ok = o.h.filter((v): v is number => v !== null)
  return i < o.h.length - 6 || ok.length < 12 ? null : { ...o, now: o.h[i]!, avg: +mean(ok).toFixed(1), t: ts[i] * 1e3 + 3600e3 }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const SOURCES: Record<string, { ttl: number; read: () => Promise<Station[]> }> = {
  'Sensor.Community': { ttl: 600e3, async read() {
    const pm = (a: any[]) => { const m = new Map<number, any>(); for (const x of a) { if (x.location.indoor) continue; const v = x.sensordatavalues.find((q: any) => q.value_type === 'P2'); if (v) m.set(x.sensor.id, { v: +v.value, x }) } return m }
    // The files are rewritten in place every few minutes, so a download can be cut short. Ask once more.
    const [h, d] = await Promise.all(['1h', '24h'].map((k) => { const u = `https://data.sensor.community/static/v2/data.${k}.json`; return json(u, 45000).catch(() => new Promise((r) => setTimeout(r, 1500)).then(() => json(u, 45000))).then(pm) }))
    // Nothing reads exactly zero or a thousand for an hour. Those are broken or blocked sensors.
    return [...h].flatMap(([id, { v, x }]) => { const a = d.get(id)?.v; return v > 0.2 && v < 700 && a > 0.2 && a < 500 ? [{ id: `sc-${id}`, name: `Community sensor ${id}`, lat: +x.location.latitude, lon: +x.location.longitude, src: 'Sensor.Community', now: v, avg: a, t: Date.parse(x.timestamp.replace(' ', 'T') + 'Z') }] : [] })
  } },
  AirNow: { ttl: 900e3, async read() {
    const base = 'https://s3-us-west-1.amazonaws.com/files.airnowtech.org/airnow', ts = times()
    const where = await live<Record<string, [string, number, number]>>('airnow-sites', 7 * 86400e3, async () => { const o: Record<string, [string, number, number]> = {}; for (const l of (await (await get(`${base}/today/monitoring_site_locations.dat`, 30000)).text()).split('\n')) { const c = l.split('|'); if (+c[8]) o[c[0]] = [c[3], +c[8], +c[9]] } return o }, { keep: true })
    const hours = await pool(ts, 6, (t) => live<Record<string, number>>(`airnow-${t}`, t > hourNow() - 3 * 3600 ? 900e3 : 26 * 3600e3, async () => {
      const d = new Date(t * 1e3).toISOString(), day = d.slice(0, 10).replace(/-/g, ''), o: Record<string, number> = {}
      for (const l of (await (await get(`${base}/${day.slice(0, 4)}/${day}/HourlyData_${day}${d.slice(11, 13)}.dat`, 20000)).text()).split('\n')) { const c = l.split('|'); if (c[5] === 'PM2.5' && +c[7] >= 0 && +c[7] < 900) o[c[2]] = +c[7] }
      return o
    }))
    return [...new Set(hours.flatMap((h) => Object.keys(h ?? {})))].flatMap((id) => { const w = where[id]; if (!w) return []; const s = fromHours({ id: `an-${id}`, name: w[0], lat: w[1], lon: w[2], src: 'AirNow', h: hours.map((h) => h?.[id] ?? null) }, ts); return s ? [s] : [] })
  } },
  UBA: { ttl: 900e3, async read() {
    const ts = times(), local = (t: number) => new Date(t * 1e3).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }), day = (t: number) => local(t).slice(0, 10)
    const keys = ts.map(local)
    const [m, st] = await Promise.all([json(`https://luftdaten.umweltbundesamt.de/api/air-data/v4/measures/json?date_from=${day(ts[0])}&time_from=1&date_to=${day(ts.at(-1)!)}&time_to=24&component=9&scope=2`, 30000), live<any>('uba-sites', 7 * 86400e3, () => json('https://luftdaten.umweltbundesamt.de/api/air-data/v4/stations/json?lang=en', 30000))])
    return Object.entries(m.data as Record<string, Record<string, [number, number, number | null]>>).flatMap(([id, rows]) => {
      const w = st.data[id]
      if (!w) return []
      // Rows are keyed by German local time, summer time included
      const h = keys.map((k) => rows[k]?.[2] ?? null)
      const s = fromHours({ id: `de-${id}`, name: w[2], lat: +w[8], lon: +w[7], src: 'UBA', h }, ts)
      return s ? [s] : []
    })
  } },
  CPCB: { ttl: 900e3, async read() {
    const x = await (await get('https://airquality.cpcb.gov.in/caaqms/rss_feed', 25000)).text()
    // CPCB publishes index points. These are its own break points, run backwards to micrograms.
    const B = [[0, 0], [50, 30], [100, 60], [200, 90], [300, 120], [400, 250], [500, 380]]
    const ug = (v: number) => { let i = 1; while (i < B.length - 1 && v > B[i][0]) i++; const [a, b] = [B[i - 1], B[i]]; return +(b[1] - ((b[0] - v) / (b[0] - a[0])) * (b[1] - a[1])).toFixed(1) }
    return [...x.matchAll(/<Station id="([^"]*)" lastupdate="([^"]*)" latitude="([^"]*)" longitude="([^"]*)">([\s\S]*?)<\/Station>/g)].flatMap(([, id, up, la, lo, b]) => {
      const m = b.match(/id="PM2\.5"[^>]*Avg="(\d+)"[^>]*Hourly_sub_index="(\d+)"/), d = up.match(/(\d+)-(\d+)-(\d+) (\d+):(\d+)/)
      if (!m || !d) return []
      const t = Date.UTC(+d[3], +d[2] - 1, +d[1], +d[4], +d[5]) - 5.5 * 3600e3
      return Date.now() - t < 5 * 3600e3 ? [{ id: `in-${id}`, name: id.replace(/ - [^-]*$/, ''), lat: +la, lon: +lo, src: 'CPCB', now: ug(+m[2]), avg: ug(+m[1]), t }] : []
    })
  } },
  NEA: { ttl: 900e3, async read() {
    // Singapore reports five parts of the island, by local date
    const ts = times(), sg = (t: number) => new Date(t * 1e3 + 8 * 3600e3).toISOString(), days = [...new Set(ts.map((t) => sg(t).slice(0, 10)))]
    const d = await Promise.all(days.map((x) => json(`https://api.data.gov.sg/v1/environment/pm25?date=${x}`))), v = new Map<number, Record<string, number>>()
    for (const i of d.flatMap((q) => q.items ?? [])) v.set(Date.parse(i.timestamp) / 1e3, i.readings?.pm25_one_hourly ?? {})
    return (d.at(-1)!.region_metadata as any[]).flatMap((r) => { const s = fromHours({ id: `sg-${r.name}`, name: `Singapore, ${r.name}`, lat: r.label_location.latitude, lon: r.label_location.longitude, src: 'NEA', h: ts.map((t) => v.get(t)?.[r.name] ?? null) }, ts); return s ? [s] : [] })
  } },
}
const NAMES = Object.keys(SOURCES)
const src = (n: string) => live<Station[]>(`air-${n}`, SOURCES[n].ttl, SOURCES[n].read, { stale: 3 * 3600e3, keep: true })

type Group = { c: (typeof cities)[number]; l: Station[] }
/* Grouping nine thousand sensors takes a moment, so it is done once per refresh. */
let memo: { key: string; v: { payload: AirPayload; groups: Map<string, Group> } } | null = null
async function build() {
  const got = await Promise.all(NAMES.map((n) => within(src(n), 14000))), key = got.map((l) => (l ? `${l.length}:${l[0]?.t}` : '-')).join() + hourNow()
  if (memo?.key === key) return memo.v
  const all = got.flatMap((l) => l ?? []), ts = times(), groups = new Map<string, Group>()
  for (const s of all) { const c = cityNear(s.lat, s.lon, 25)?.city; if (!c) continue; const k = `c${c.i}`, g = groups.get(k); if (g) g.l.push(s); else groups.set(k, { c, l: [s] }) }
  const list: AirCity[] = []
  for (const [id, { c, l }] of groups) {
    const official = l.filter((s) => s.src !== 'Sensor.Community').length
    if (l.length < 3 && official < 2) continue
    const now = median(l.map((s) => s.now))!, avg = median(l.map((s) => s.avg))!, change = now - avg, d = l.map((s) => s.now - s.avg)
    const agree = d.filter((x) => Math.sign(x) === Math.sign(change) && Math.abs(x) > 1).length / l.length, hs = l.filter((s) => s.h)
    list.push({ id, name: c.name, cc: c.cc, country: countryName(c.cc), lat: c.lat, lon: c.lon, n: l.length, now: +now.toFixed(1), avg: +avg.toFixed(1), change: +change.toFixed(1), agree: +agree.toFixed(2),
      score: +(Math.min(120, Math.abs(change)) * Math.pow(agree, 1.5) * Math.min(1, 0.55 + l.length * 0.06) * Math.min(1.6, 0.6 + Math.abs(Math.log((now + 5) / (avg + 5))))).toFixed(2), h: hs.length ? ts.map((_, i) => { const m = median(hs.map((s) => s.h![i])); return m === null ? null : +m.toFixed(1) }) : null, src: [...new Set(l.map((s) => s.src))] })
  }
  const cells = new Map<string, Station[]>()
  for (const s of all) { const k = `${Math.round(s.lat / 0.25)},${Math.round(s.lon / 0.25)}`, b = cells.get(k); if (b) b.push(s); else cells.set(k, [s]) }
  const dots: AirDot[] = [...cells.values()].map((l) => { const hs = l.filter((s) => s.h); return [+mean(l.map((s) => s.lat)).toFixed(2), +mean(l.map((s) => s.lon)).toFixed(2), +median(l.map((s) => s.now))!.toFixed(1), +median(l.map((s) => s.avg))!.toFixed(1), hs.length ? ts.map((_, i) => { const m = median(hs.map((s) => s.h![i])); return m === null ? null : Math.round(m) }) : 0] })
  const rank = (l: AirCity[]) => l.filter((c) => c.score > 1.5 && c.agree >= 0.6).sort((a, b) => b.score - a.score).slice(0, 12).map((c) => c.id)
  const missing = NAMES.filter((_, i) => !got[i])
  const payload: AirPayload = { updated: Date.now(), partial: missing.length > 0, stations: all.length, times: ts, cities: list, dots, best: { change: rank(list), india: rank(list.filter((c) => c.cc === 'IN')) }, missing }
  memo = { key, v: { payload, groups } }
  return memo.v
}
export const airNow = async () => (await build()).payload
export const airGz = async () => gzipSync(JSON.stringify(await airNow()))

export async function airIn(lat: number, lon: number, id: string | null): Promise<AirDetail> {
  const { groups } = await build(), ts = times()
  const g = id ? groups.get(id) : undefined
  const l = (g?.l ?? [...groups.values()].flatMap((x) => (Math.abs(x.c.lat - lat) < 1.5 ? x.l : []))).map((s) => ({ s, km: kmBetween(lat, lon, s.lat, s.lon) })).filter((x) => g || x.km < 40).sort((a, b) => a.km - b.km)
  const hs = l.filter((x) => x.s.h)
  const model = await live(`cams-model-${lat.toFixed(1)},${lon.toFixed(1)}`, 3600e3, async () => {
    const d = await json(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&hourly=pm2_5&past_days=2&forecast_days=1&timeformat=unixtime`, 10000)
    return Object.fromEntries((d.hourly.time as number[]).map((t, i) => [t, d.hourly.pm2_5[i] as number | null]))
  }).catch(() => null)
  return { stations: l.slice(0, 40).map(({ s, km }) => ({ id: s.id, name: s.name, src: s.src, km: +km.toFixed(1), now: +s.now.toFixed(1), avg: +s.avg.toFixed(1), t: s.t })), times: ts, measured: ts.map((_, i) => { const m = median(hs.map((x) => x.s.h![i])); return m === null ? null : +m.toFixed(1) }), measuredN: hs.length, model: model ? ts.map((t) => model[t] ?? null) : null }
}
