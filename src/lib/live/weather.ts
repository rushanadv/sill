import { skyNow, weatherAt } from '@/lib/feeds'
import { PLACES, kmBetween } from '@/lib/places'
import type { Mode, RankedPlace } from '@/lib/types'
import { live, pool, clamp } from './cache'
import { allCams } from './cams'
import { asPlace, cities, cityNear, townNear } from './geo'
import { index, look, mmh, radar } from './radar'
import type { WeatherPayload } from './types'

/** Where rain or snow is moving over a place people know, best where a camera can show it. */
export const weatherNow = () => live<WeatherPayload>('weather', 240e3, async () => {
  const [sky, idx, cams] = await Promise.all([skyNow(), index().catch(() => null), allCams().catch(() => [])])
  const frames = idx?.radar.past.map((f) => f.time) ?? [], n = frames.length
  const at = n ? [...new Set([n - 1, n - 3, n - 5, n - 9, 0].filter((i) => i >= 0))].sort((a, b) => a - b) : []
  const got = await pool(at, 2, (i) => radar(frames[i])), rad = got.filter((r): r is NonNullable<typeof r> => !!r)
  const last = rad.at(-1)
  const camKm = (la: number, lo: number) => { let k = 1e9; for (const c of cams) if (Math.abs(c.lat - la) < 1.2) k = Math.min(k, kmBetween(la, lo, c.lat, c.lon)); return k < 80 ? Math.round(k) : null }
  const base = { updated: Date.now(), frames, radarOk: !!last, raining: 0 }
  if (!last) return { ...base, places: sky.places.filter((p) => p.score.rain > 0 || p.score.snow > 0).map((p) => ({ ...p, radar: null, moving: 0, cam: camKm(p.lat, p.lon) })), best: { rain: sky.best.rain, snow: sky.best.snow } }

  type Hit = { p: ReturnType<typeof asPlace>; v: number[]; mm: number; moving: number; snow: number; cam: number | null; score: number }
  const seen = new Set<string>(), hits: Hit[] = []
  const pop = new Map<string, number>()
  // Every area with a camera is a candidate too, named after its nearest town
  const watched = new Map<string, ReturnType<typeof asPlace>>()
  for (const c of cams) { const k = `${Math.round(c.lat * 2)},${Math.round(c.lon * 2)}`; if (watched.has(k) || c.kind === 'sea') continue; const n = cityNear(c.lat, c.lon, 35), town = n ? asPlace(n.city) : townNear(c.lat, c.lon); if (town) watched.set(k, town) }
  for (const p of [...PLACES, ...watched.values(), ...cities.filter((c) => c.pop >= 250).map((c) => { const q = asPlace(c); pop.set(q.id, c.pop); return q })]) {
    if (seen.has(p.id)) continue
    seen.add(p.id)
    const v = rad.map((r) => look(r.raw, p.lat, p.lon)), now = v.at(-1)!
    if (now.max < 60) continue
    const wide = rad.map((r) => look(r.raw, p.lat, p.lon, 4).mean), mean = wide.reduce((a, b) => a + b, 0) / wide.length
    // A band that is moving changes what is overhead. Radar clutter does not.
    const moving = clamp(wide.slice(1).reduce((a, b, i) => a + Math.abs(b - wide[i]), 0) / Math.max(1, wide.length - 1) / Math.max(12, mean) * 1.6)
    const mm = mmh(now.max * 0.6 + now.mean * 0.4), cam = camKm(p.lat, p.lon)
    hits.push({ p, v: v.map((x) => x.max), mm, moving, snow: now.snow, cam, score: Math.min(1, Math.pow(mm / 8, 0.6)) * (0.3 + 0.7 * moving) * (cam !== null ? 2.6 : 1) * (0.7 + 0.3 * Math.min(1, (pop.get(p.id) ?? 400) / 2000)) })
  }
  hits.sort((a, b) => b.score - a.score)
  // One storm should not fill the whole list
  const apart = (l: Hit[]) => { const o: Hit[] = []; for (const h of l) { if (o.length >= 12) break; if (o.every((q) => kmBetween(q.p.lat, q.p.lon, h.p.lat, h.p.lon) > 220)) o.push(h) } return o }
  const lists = { rain: apart(hits.filter((h) => h.snow < 0.5)), snow: apart(hits.filter((h) => h.snow >= 0.5)) }
  const need = [...new Map([...lists.rain, ...lists.snow].map((h) => [h.p.id, h])).values()]
  const known = new Map(sky.places.map((p) => [p.id, p])), ask = need.filter((h) => !known.has(h.p.id))
  const wx = await weatherAt(ask.map((h) => h.p)).catch(() => [])
  const places = need.flatMap((h) => {
    const k = known.get(h.p.id), w = k ? { now: k.now, utcOffset: k.utcOffset } : wx[ask.indexOf(h)]
    if (!w) return []
    const cold = h.snow >= 0.5 && w.now.temp < 3
    // Radar is minutes old, the model can be an hour old. What the sky does comes from radar.
    const now = { ...w.now, rain: cold ? 0 : Math.max(0.2, h.mm), snow: cold ? Math.max(0.1, h.mm * 0.8) : 0, cloud: Math.max(w.now.cloud, 0.85) }
    const score = { aurora: 0, stars: 0, meteors: 0, clear: 0, rain: cold ? 0 : h.score, snow: cold ? h.score : 0 } as Record<Mode, number>
    return [{ ...h.p, now, utcOffset: w.utcOffset, score, meteorRate: 0, radar: h.v, moving: +h.moving.toFixed(2), cam: h.cam } satisfies RankedPlace & { radar: number[]; moving: number; cam: number | null }]
  })
  const order = (m: 'rain' | 'snow') => places.filter((p) => p.score[m] > 0).sort((a, b) => b.score[m] - a.score[m]).map((p) => p.id)
  return { ...base, raining: hits.length, places, best: { rain: order('rain'), snow: order('snow') } }
}, { stale: 1800e3 })
