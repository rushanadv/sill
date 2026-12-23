import REGIONS from '@/data/regions.json'
import { clamp, json, live, median, pool, wait, within } from './cache'
import { countryName } from './geo'
import type { Country, InternetDetail, InternetPayload, Signal, Source } from './types'

const IODA = process.env.IODA_URL ?? 'https://api.ioda.inetintel.cc.gatech.edu/v2', ATLAS = 'https://atlas.ripe.net/api/v2/probes/'
const IODA_SOURCES = ['bgp', 'ping-slash24', 'gtr-norm', 'merit-nt'] as const
type Raw = Record<string, { from: number; step: number; v: (number | null)[] }>
const HALF = 1800
const REG = (REGIONS as { code: string; name: string; lat: number; lon: number; size: number }[]).filter((r) => /^[A-Z]{2}$/.test(r.code))

/** A week of one signal for every country. Asked for in six small pieces, one after another, because the service drops bursts. */
const week = (s: (typeof IODA_SOURCES)[number]) => live<Raw>(`ioda-${s}`, 1500e3, async () => {
  const codes = REG.map((r) => r.code), out: Raw = {}, end = Math.floor(Date.now() / 1e3)
  for (let i = 0; i < codes.length; i += 45) {
    const d = await turn(() => json(`${IODA}/signals/raw/country/${codes.slice(i, i + 45).join(',')}?from=${end - 7 * 86400 + 60}&until=${end}&datasource=${s}&maxPoints=336`, 20000))
    if (d.error) throw new Error(d.error)
    for (const g of d.data ?? []) for (const x of g) out[x.entityCode] = { from: x.from, step: x.step, v: x.values }
  }
  return out
}, { keep: true, stale: 6 * 3600e3, rest: 600e3 })
let line: Promise<unknown> = Promise.resolve()
const turn = <T,>(f: () => Promise<T>): Promise<T> => { const p = line.then(f, f); line = p.catch(() => {}).then(() => wait(350)); return p }

/** RIPE Atlas: small probes in homes and offices. How many went quiet in the last day, by country. */
const probes = () => live<Record<string, { up: number; lost: number[] }>>('atlas', 1200e3, async () => {
  const out: Record<string, { up: number; lost: number[] }> = {}, cut = Date.now() / 1e3 - 86400
  const page = async (status: number, p: number) => json(`${ATLAS}?status=${status}&fields=id,country_code,last_connected&page_size=500&page=${p}`, 20000)
  for (const status of [1, 2]) {
    const first = await page(status, 1), n = Math.ceil(first.count / 500)
    const rest: any[] = []
    for (let p = 2; p <= n; p += 3) rest.push(...(await Promise.all([p, p + 1, p + 2].filter((q) => q <= n).map((q) => page(status, q)))))
    for (const r of [first, ...rest].flatMap((d) => d.results)) {
      if (!r.country_code) continue
      const o = (out[r.country_code] ??= { up: 0, lost: [] })
      if (status === 1) o.up++
      else if (r.last_connected > cut) o.lost.push(r.last_connected)
    }
  }
  return out
}, { keep: true, stale: 12 * 3600e3 })
/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Routes to a country as RIPE's own collectors see them. This asks about one country at a time, so it is used to
 * check the countries that already look troubled and any country the visitor opens, never the whole list.
 */
const routes = (code: string) => live<Raw[string]>(`ris-${code}`, 3000e3, async () => {
  const from = Math.floor(Date.now() / 1e3 / HALF) * HALF - 7 * 86400, n = 7 * 48 + 1, v: (number | null)[] = Array(n).fill(null)
  const d = await json(`https://stat.ripe.net/data/country-routing-stats/data.json?resource=${code.toLowerCase()}&starttime=${new Date(from * 1e3).toISOString().slice(0, 16)}&resolution=5m`, 15000), at = (s: string) => Math.floor((Date.parse(s + 'Z') / 1e3 - from) / HALF)
  for (const s of d.data?.stats ?? []) for (const t of s.timeline) for (let i = Math.max(0, at(t.starttime)); i <= Math.min(n - 1, at(t.endtime)); i++) v[i] = s.v4_prefixes_ris
  if (v.filter((x) => x !== null).length < 60) throw new Error('too few readings')
  return { from, step: HALF, v }
}, { keep: true, stale: 5 * 3600e3, rest: 1800e3 })
const ALL = [...IODA_SOURCES, 'ris'] as const

const FLOOR: Record<string, number> = { bgp: 8, 'ping-slash24': 15, 'merit-nt': 40, 'gtr-norm': 0.02, ris: 8 }
/** What this half hour usually looks like: the same time of day on the six days before. */
function usual(v: (number | null)[], i: number, per: number) {
  const same: (number | null)[] = []
  for (let d = 1; d <= 6; d++) for (let e = -1; e <= 1; e++) same.push(v[i - d * per + e] ?? null)
  const u = median(same)
  if (!u) return null
  return { u, noise: (median(same.map((x) => (x === null ? null : Math.abs(x - u)))) ?? 0) / u }
}

export async function internetNow(): Promise<InternetPayload> {
  const jobs = IODA_SOURCES.map((s) => week(s)), at = probes()
  const got = await Promise.all([...jobs.map((j) => within(j, 9000)), within(at, 9000)])
  const raws = got.slice(0, 4) as (Raw | null)[], atlas = got[4] as Awaited<typeof at> | null
  const doubt = Object.entries(atlas ?? {}).filter(([k, a]) => a.lost.length >= 2 && a.up + a.lost.length >= 6 && REG.some((r) => r.code === k)).sort(([, a], [, b]) => a.up / (a.up + a.lost.length) - b.up / (b.up + b.lost.length)).slice(0, 8).map(([k]) => k)
  const seen = (await within(pool(doubt, 3, routes), 7000)) ?? [], ris: Raw = {}
  seen.forEach((x, i) => { if (x) ris[doubt[i]] = x })
  raws.push(Object.keys(ris).length ? ris : null)
  const now = Math.floor(Date.now() / 1e3 / HALF) * HALF, times = Array.from({ length: 49 }, (_, i) => now - (48 - i) * HALF)
  const countries = REG.map((r): Country => {
    const signals: Signal[] = [], hist: (number | null)[][] = []
    ALL.forEach((s, k) => {
      const x = raws[k]?.[r.code]
      if (!x) return
      const per = Math.round(86400 / x.step)
      let i = x.v.length - 1
      while (i > 0 && x.v[i] == null) i--
      const age = Date.now() / 1e3 - (x.from + i * x.step), b = usual(x.v, i, per)
      if (age > 5 * 3600 || !b || b.u < FLOOR[s] || b.noise > 0.35) return
      const v = median([x.v[i], x.v[i - 1]])!, ratio = v / b.u
      signals.push({ s, now: v, usual: b.u, ratio: +ratio.toFixed(3), noise: +b.noise.toFixed(3), down: 1 - ratio > Math.max(0.05, 3.5 * b.noise), age: Math.round(age) })
      hist.push(times.map((t) => { const j = Math.round((t - x.from) / x.step), y = x.v[j]; if (y == null) return null; const q = usual(x.v, j, per); return q ? clamp(y / q.u, 0, 1.3) : null }))
    })
    const a = atlas?.[r.code]
    if (a && a.up + a.lost.length >= 6) {
      const all = a.up + a.lost.length, ratio = a.up / all
      // A handful of probes blink on any normal day
      signals.push({ s: 'atlas', now: a.up, usual: all, ratio: +ratio.toFixed(3), noise: 0.03, down: ratio < 0.9 && a.lost.length >= 2, age: 600 })
      hist.push(times.map((t) => 1 - a.lost.filter((l) => l < t).length / all))
    }
    // A source may skip an hour. If it is missing for longer the moment is left blank, so the line never moves just because a source went quiet.
    for (const q of hist) for (let i = 1, gap = 0; i < q.length; i++) if (q[i] !== null) gap = 0; else if (q[i - 1] !== null && gap++ < 2) q[i] = q[i - 1]
    const h = times.map((_, i) => { const l = hist.map((q) => q[i]).filter((v): v is number => v !== null); return l.length && l.length === hist.length ? +(l.reduce((p, q) => p + q, 0) / l.length).toFixed(3) : null })
    const down = signals.filter((s) => s.down), of = signals.length
    const drop = of ? signals.reduce((p, s) => p + clamp(1 - s.ratio), 0) / of : 0
    const agree = down.length
    // Worst first, but one odd source on its own cannot lead the list, least of all when the only other source disagrees
    const score = of >= 2 && agree ? drop * Math.pow(agree / of, 0.8) * (agree >= 2 ? 1.6 : of === 2 ? 0.1 : 0.5) : of === 1 && agree ? drop * 0.3 : 0
    const last = h.filter((v) => v !== null) as number[], tail = last.slice(-5), slope = tail.length > 3 ? tail.at(-1)! - tail[0] : 0
    let since: number | null = null
    if (agree && drop > 0.03) { let i = h.length - 1; while (i > 0 && (h[i] === null || h[i]! < 1 - drop * 0.5)) i--; since = i > 0 && i < h.length - 1 ? times[i + 1] : null }
    return { code: r.code, name: countryName(r.code), lat: r.lat, lon: r.lon, drop: +drop.toFixed(3), score: +score.toFixed(4), agree, of, since, trend: slope < -0.025 ? 'falling' : slope > 0.025 && drop > 0.03 ? 'recovering' : 'steady', signals, h }
  }).filter((c) => c.of > 0)
  const have: Source[] = [...ALL.filter((_, k) => raws[k]), ...(atlas ? (['atlas'] as const) : [])]
  const best = countries.filter((c) => c.score > 0.01).sort((a, b) => b.score - a.score).slice(0, 12).map((c) => c.code)
  const all: Source[] = [...ALL, 'atlas']
  return { updated: Date.now(), partial: have.length < all.length, sources: have, missing: all.filter((s) => !have.includes(s)), times, countries, best, below: countries.filter((c) => c.agree >= 2 || (c.agree === 1 && c.of === 1)).length }
}

export const internetIn = (code: string) => live<InternetDetail>(`net-${code}`, 600e3, async () => {
  const [raws, atlas, ris] = await Promise.all([Promise.all(IODA_SOURCES.map((s) => within(week(s), 6000))), within(probes(), 6000), within(routes(code), 9000)])
  raws.push(ris ? { [code]: ris } : null)
  const now = Math.floor(Date.now() / 1e3 / HALF) * HALF, times = Array.from({ length: 97 }, (_, i) => now - (96 - i) * HALF)
  const series = ALL.flatMap((s, k) => {
    const x = raws[k]?.[code]
    if (!x) return []
    const per = Math.round(86400 / x.step), u: (number | null)[] = [], v = times.map((t) => { const j = Math.round((t - x.from) / x.step); u.push(usual(x.v, j, per)?.u ?? null); return x.v[j] ?? null })
    return v.some((y) => y !== null) ? [{ s, v, usual: u }] : []
  })
  const regions = raws[0] ? await within(spread(code), 9000) : null
  const a = atlas?.[code]
  return { code, times, series, regions, atlas: a ? { up: a.up, lost: a.lost.length } : null }
}, { stale: 3600e3 })

/** How widespread it is: how many of the country's regions have lost routes compared with their own week. */
const spread = (code: string) => live(`net-regions-${code}`, 1800e3, async () => {
  const e = await turn(() => json(`${IODA}/entities/query?entityType=region&relatedTo=country/${code}`, 10000)), list = (e.data ?? []).slice(0, 48) as { code: string; name: string }[]
  if (list.length < 2) return null
  const end = Math.floor(Date.now() / 1e3), d = await turn(() => json(`${IODA}/signals/raw/region/${list.map((r) => r.code).join(',')}?from=${end - 7 * 86400 + 60}&until=${end}&datasource=bgp&maxPoints=168`, 15000))
  const names: string[] = []
  let of = 0
  for (const g of d.data ?? []) for (const x of g) { let i = x.values.length - 1; while (i > 0 && x.values[i] == null) i--; const b = usual(x.values, i, Math.round(86400 / x.step)); if (!b || b.u < 3) continue; of++; if (1 - x.values[i] / b.u > Math.max(0.06, 3 * b.noise)) names.push(x.entityName) }
  return of ? { below: names.length, of, names: names.slice(0, 8) } : null
}, { stale: 7200e3 })
