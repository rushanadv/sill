import REGIONS from '@/data/regions.json'
import { get, json, live, median, peek as held, wait } from './cache'
import { FUELS, type Fuel, type Grid, type PowerPayload } from './types'

// Grams of CO2 equivalent per kWh over a plant's life, IPCC AR5 medians. Oil and waste are common estimates.
const F = { bio: 230, hydro: 24, nuclear: 12, solar: 45, wind: 11, gas: 490, coal: 820, oil: 650, geo: 38, other: 600 }
type Kind = keyof typeof F
const GROUP: Record<Kind, Fuel> = { bio: 'bio', hydro: 'hydro', nuclear: 'nuclear', solar: 'solar', wind: 'wind', gas: 'gas', coal: 'coal', oil: 'other', geo: 'other', other: 'other' }
/** time, then output by kind, then demand when known */
type Row = { t: number; g: Partial<Record<Kind, number>>; load?: number | null; n: number }
interface Feed { code: string; key: string; name?: string; unit: 'MW' | '%'; credit: string; link: string; read: () => Promise<Row[]> }

const EC = (n: string): Kind | null => /Load|Renewable share|trading|consumption|Battery/i.test(n) ? null : /Biomass/.test(n) ? 'bio' : /Hydro/.test(n) ? 'hydro' : /Nuclear/.test(n) ? 'nuclear' : /Solar/.test(n) ? 'solar' : /Wind/.test(n) ? 'wind' : /gas/i.test(n) && !/coal/i.test(n) ? 'gas' : /coal|lignite|peat|shale/i.test(n) ? 'coal' : /oil/i.test(n) ? 'oil' : /Geothermal|Other renewables/.test(n) ? 'geo' : 'other'
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16) + 'Z'
const energyCharts = (code: string): Feed => ({
  code, key: code.toLowerCase(), unit: 'MW', credit: 'Energy-Charts, Fraunhofer ISE, CC BY 4.0', link: `https://www.energy-charts.info/charts/power/chart.htm?c=${code}`,
  async read() {
    const now = Date.now(), r = await get(`https://api.energy-charts.info/public_power?country=${code.toLowerCase()}&start=${iso(now - 27 * 3600e3)}&end=${iso(now)}`, 15000), d = await r.json()
    const types = (d.production_types as { name: string; data: (number | null)[] }[]).map((p) => ({ k: EC(p.name), p })), load = types.find((x) => x.p.name === 'Load')?.p.data
    return (d.unix_seconds as number[]).map((t, i) => { const g: Row['g'] = {}; let n = 0; for (const { k, p } of types) if (k && p.data[i] != null) { g[k] = (g[k] ?? 0) + Math.max(0, p.data[i]!); n++ } return { t, g, load: load?.[i], n } })
  },
})
const csv = (s: string) => s.trim().split(/\r?\n/).map((l) => l.split(','))
/** Unix time of a wall clock reading in a US time zone. */
const local = (y: number, mo: number, d: number, h: number, mi: number, zone: string) => { const u = Date.UTC(y, mo - 1, d, h, mi), p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(u).map((x) => [x.type, +x.value])); return (u - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - u)) / 1e3 }
const dayIn = (zone: string, back = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(Date.now() - back * 86400e3)

const FEEDS: Feed[] = [
  { code: 'GB', key: 'gb', unit: '%', credit: 'Carbon Intensity API, NESO', link: 'https://carbonintensity.org.uk/', async read() {
    const now = Date.now(), d = await json(`https://api.carbonintensity.org.uk/generation/${iso(now - 26 * 3600e3)}/${iso(now)}`)
    const K: Record<string, Kind> = { biomass: 'bio', coal: 'coal', gas: 'gas', nuclear: 'nuclear', hydro: 'hydro', solar: 'solar', wind: 'wind', other: 'other' }
    return (d.data as { from: string; generationmix: { fuel: string; perc: number }[] }[]).map((x) => ({ t: Date.parse(x.from) / 1e3, g: Object.fromEntries(x.generationmix.filter((m) => K[m.fuel]).map((m) => [K[m.fuel], m.perc])), n: 8 }))
  } },
  { code: 'US-CA', key: 'us-ca', name: 'California', unit: 'MW', credit: 'California ISO', link: 'https://www.caiso.com/todays-outlook/supply', async read() {
    const z = 'America/Los_Angeles', one = async (url: string, day: string) => { const [h, ...r] = csv(await (await get(url)).text()), K: Kind[] = ['solar', 'wind', 'geo', 'bio', 'bio', 'hydro', 'coal', 'nuclear', 'gas', 'hydro'], [y, m, d] = day.split('-').map(Number)
      if (h[1] !== 'Solar' || h[10] !== 'Large Hydro') throw new Error('CAISO columns changed')
      return r.filter((x) => x[1] !== '').map((x) => { const [hh, mm] = x[0].split(':').map(Number), g: Row['g'] = {}; K.forEach((k, i) => { g[k] = (g[k] ?? 0) + Math.max(0, +x[i + 1] || 0) }); return { t: local(y, m, d, hh, mm, z), g, n: 10 } }) }
    const a = dayIn(z), b = dayIn(z, 1), [y, t] = await Promise.all([one(`https://www.caiso.com/outlook/history/${b.replace(/-/g, '')}/fuelsource.csv`, b), one('https://www.caiso.com/outlook/current/fuelsource.csv', a)])
    return [...y, ...t]
  } },
  { code: 'US-NY', key: 'us-ny', name: 'New York', unit: 'MW', credit: 'New York ISO', link: 'https://www.nyiso.com/real-time-dashboard', async read() {
    const z = 'America/New_York', K: Record<string, Kind> = { 'Dual Fuel': 'gas', 'Natural Gas': 'gas', Nuclear: 'nuclear', 'Other Fossil Fuels': 'oil', 'Other Renewables': 'other', Wind: 'wind', Hydro: 'hydro' }
    const m = new Map<number, Row & { seen: Set<string> }>()
    for (const day of [dayIn(z, 1), dayIn(z)]) for (const [s, , f, mw] of csv(await (await get(`https://mis.nyiso.com/public/csv/rtfuelmix/${day.replace(/-/g, '')}rtfuelmix.csv`)).text()).slice(1)) {
      const q = s.match(/(\d+)\/(\d+)\/(\d+) (\d+):(\d+)/), k = K[f]
      if (!q || !k) continue
      const t = local(+q[3], +q[1], +q[2], +q[4], +q[5], z), r = m.get(t) ?? { t, g: {}, n: 0, seen: new Set<string>() }
      if (r.seen.has(f)) continue // the file repeats some intervals
      r.seen.add(f); r.g[k] = (r.g[k] ?? 0) + Math.max(0, +mw || 0); r.n++; m.set(t, r)
    }
    return [...m.values()].map(({ t, g, n }) => ({ t, g, n })).sort((a, b) => a.t - b.t)
  } },
  ...'DE FR NO SE ES PL IT NL FI DK AT CH BE PT GR CZ RO HU BG IE HR SI SK EE LV LT RS BA ME AL MK XK CY GE MD'.split(' ').map(energyCharts),
]

// Energy-Charts turns away more than a handful of calls at once, so its countries are asked one at a time in the background.
const g = globalThis as unknown as { __grids?: { at: number; run?: Promise<void> } }
// European figures are two or three hours old when published, so asking more often gains nothing
const TTL = 2400e3
const one = (f: Feed) => live<Row[]>(`grid-${f.key}`, TTL, f.read, { keep: true, stale: 60e3, rest: 8e3 })
const peek = (f: Feed) => held<Row[]>(`grid-${f.key}`)
function refresh() {
  const s = (g.__grids ??= { at: 0 })
  if (s.run || Date.now() - s.at < TTL) return s.run
  s.run = (async () => {
    await Promise.all(FEEDS.slice(0, 3).map((f) => one(f).catch(() => {})))
    let left = FEEDS.slice(3)
    for (const gap of [2500, 5000]) {
      const again: Feed[] = []
      for (const f of left) { const t = Date.now(); try { await one(f) } catch (e) { if (/429|abort|timeout/i.test(String(e))) again.push(f) } if (Date.now() - t > 5) await wait(gap) }
      left = again
    }
    s.at = Date.now()
  })().finally(() => { s.run = undefined })
  return s.run
}
const NAME = new Map((REGIONS as { code: string; name: string; lat: number; lon: number }[]).map((r) => [r.code, r]))
const label = new Intl.DisplayNames(['en'], { type: 'region' })

export async function powerNow(): Promise<PowerPayload> {
  const work = refresh()
  if (work && !(await peek(FEEDS[0]))) await Promise.race([work, wait(9000)])
  const rows = await Promise.all(FEEDS.map(peek))
  const now = Math.floor(Date.now() / 3600e3) * 3600, times = Array.from({ length: 25 }, (_, i) => now - (24 - i) * 3600)
  const grids: Grid[] = []
  FEEDS.forEach((f, k) => {
    const r = rows[k], at = NAME.get(f.code)
    if (!r?.length || !at) return
    const sum = (x: Row) => Object.values(x.g).reduce((a, b) => a + (b ?? 0), 0), typical = median(r.map(sum)) ?? 0
    // A row with fuels missing would look falsely clean or dirty, so it does not count
    const kinds = [...new Set(r.flatMap((x) => Object.keys(x.g)))] as Kind[], big = kinds.filter((q) => (median(r.map((x) => x.g[q])) ?? 0) > typical * 0.05)
    const good = r.filter((x) => big.every((q) => x.g[q] != null) && sum(x) > typical * 0.4)
    const h: (number | null)[] = [], mix: (number[] | null)[] = []
    for (const t of times) {
      const b = good.filter((x) => x.t >= t && x.t < t + 3600)
      if (!b.length) { h.push(null); mix.push(null); continue }
      const k2 = {} as Record<Kind, number>
      for (const x of b) for (const [q, v] of Object.entries(x.g)) k2[q as Kind] = (k2[q as Kind] ?? 0) + v! / b.length
      const total = Object.values(k2).reduce((a, c) => a + c, 0)
      h.push(total ? Math.round(Object.entries(k2).reduce((a, [q, v]) => a + v * F[q as Kind], 0) / total) : null)
      mix.push(FUELS.map((q) => Math.round(Object.entries(k2).filter(([w]) => GROUP[w as Kind] === q).reduce((a, [, v]) => a + v, 0) * 10) / 10))
    }
    let i = h.length - 1
    while (i > 0 && h[i] === null) i--
    const last = good.at(-1), age = last ? Date.now() / 1e3 - last.t : 1e9, ci = h[i], m = mix[i], tot = m?.reduce((a, b) => a + b, 0) || 1
    const cover = last?.load ? sum(last) / last.load : null, filled = h.filter((v) => v !== null).length, back = h[i - 3] ?? h[i - 4]
    const why = age > 7 * 3600 ? `Its newest full reading is ${Math.round(age / 3600)} hours old` : filled < 12 ? 'Too few complete readings today' : cover !== null && cover < 0.35 ? 'Most of its power is imported, so its own plants do not tell the story' : null
    grids.push({ code: f.code, name: f.name ?? label.of(f.code) ?? at.name, lat: at.lat, lon: at.lon, ci, low: m ? +(m.slice(0, 5).reduce((a, b) => a + b, 0) / tot).toFixed(3) : 0, change: ci !== null && back != null ? ci - back : 0, age: Math.round(age), ok: !why && ci !== null, why, cover: cover && +cover.toFixed(2), unit: f.unit, h, mix, credit: f.credit, link: f.link })
  })
  const ok = grids.filter((x) => x.ok), waiting = g.__grids?.run ? rows.filter((r) => !r).length : 0
  return { updated: Date.now(), partial: waiting > 0, waiting, times, grids, best: { clean: [...ok].sort((a, b) => a.ci! - b.ci!).slice(0, 12).map((x) => x.code), moving: ok.filter((x) => Math.abs(x.change) >= 8).sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 12).map((x) => x.code) } }
}
