import REGIONS from '@/data/regions.json'
import type { AirCity, AirPayload, Country, Fuel, Grid, InternetPayload, Lens, PowerPayload, Source, WeatherPayload } from './live/types'
import { kmBetween } from './places'
import type { Mode, Place, RankedPlace, SkyPayload } from './types'
import { cloudWord, deg, pct, signed } from './words'

export const LENSES: { id: Lens; label: string; topics: { id: string; label: string }[] }[] = [
  { id: 'sky', label: 'Sky', topics: [{ id: 'aurora', label: 'Aurora' }, { id: 'stars', label: 'Stargazing' }, { id: 'meteors', label: 'Meteors' }] },
  { id: 'weather', label: 'Weather', topics: [{ id: 'rain', label: 'Moving rain' }, { id: 'snow', label: 'Snow' }, { id: 'clear', label: 'Clear skies' }] },
  { id: 'internet', label: 'Internet', topics: [{ id: 'drops', label: 'Biggest drops' }] },
  { id: 'electricity', label: 'Electricity', topics: [{ id: 'clean', label: 'Lowest carbon' }, { id: 'moving', label: 'Changing fastest' }] },
  { id: 'air', label: 'Air', topics: [{ id: 'change', label: 'Biggest changes' }, { id: 'near', label: 'Near my city' }, { id: 'india', label: 'India' }] },
]
export const isPlaceLens = (l: Lens) => l === 'sky' || l === 'weather'

/** One line of a ranking, the same shape whatever is being ranked. */
export interface Row { key: string; name: string; sub: string; lat: number; lon: number; value: string; zoom: number; place?: Place; live?: RankedPlace; country?: Country; grid?: Grid; city?: AirCity }
export interface Region { id: number; code: string; name: string; lat: number; lon: number; size: number }
export const regions: Region[] = (REGIONS as Omit<Region, 'id'>[]).map((r, i) => ({ ...r, id: i + 1 }))
export const regionOf = new Map(regions.map((r) => [r.code, r]))
const zoomFor = (code: string) => Math.min(2.3, Math.max(1, 1.02 / Math.max(0.2, regionOf.get(code)?.size ?? 1)))

export interface Feeds { sky: SkyPayload | null; weather: WeatherPayload | null; internet: InternetPayload | null; electricity: PowerPayload | null; air: AirPayload | null }
export interface Follow { name: string; lat: number; lon: number }

const VALUE: Record<Mode, (p: RankedPlace) => string> = {
  aurora: (p) => `${pct(p.now.aurora)}, ${cloudWord(p.now.cloud)}`, stars: (p) => `${pct(p.now.cloud * 100)} cloud`, meteors: (p) => `${Math.round(p.meteorRate)} an hour`,
  rain: (p) => `${p.now.rain.toFixed(1)} mm/h`, snow: (p) => `${p.now.snow.toFixed(1)} cm/h`, clear: (p) => deg(p.now.temp),
}
export const placeRow = (p: Place, live?: RankedPlace, m?: Mode): Row => ({ key: p.id, name: p.name, sub: p.country, lat: p.lat, lon: p.lon, value: live && m ? VALUE[m](live) : '', zoom: 1, place: p, live })
export const countryRow = (c: Country): Row => ({ key: c.code, name: c.name, sub: '', lat: c.lat, lon: c.lon, value: c.drop > 0.005 && c.agree ? `${signed(-c.drop * 100)}%` : 'as usual', zoom: zoomFor(c.code), country: c })
export const gridRow = (g: Grid, moving = false): Row => ({ key: g.code, name: g.name, sub: g.code.startsWith('US-') ? 'United States' : '', lat: g.lat, lon: g.lon, value: moving ? `${signed(g.change)} g` : g.ci === null ? 'no reading' : `${g.ci} g`, zoom: zoomFor(g.code), grid: g })
export const cityRow = (c: AirCity): Row => ({ key: c.id, name: c.name, sub: c.country, lat: c.lat, lon: c.lon, value: `${signed(c.change)} µg`, zoom: 1.9, city: c })
/** A region that nobody publishes open data for still gets a name. */
export const bareRow = (r: Region): Row => ({ key: r.code, name: r.name, sub: '', lat: r.lat, lon: r.lon, value: '', zoom: zoomFor(r.code) })

const pickAll = <T,>(ids: string[] | undefined, find: (id: string) => T | undefined) => (ids ?? []).map(find).filter((x): x is T => !!x)
export function rank(lens: Lens, topic: string, f: Feeds, follow: Follow | null): Row[] {
  if (lens === 'sky' || topic === 'clear') { const m = topic as Mode, by = new Map((f.sky?.places ?? []).map((p) => [p.id, p])); return pickAll(f.sky?.best[m], (id) => by.get(id)).map((p) => placeRow(p, p, m)) }
  if (lens === 'weather') { const m = topic as 'rain' | 'snow', by = new Map((f.weather?.places ?? []).map((p) => [p.id, p])); return pickAll(f.weather?.best[m], (id) => by.get(id)).map((p) => ({ ...placeRow(p, p, m), zoom: 1.5 })) }
  if (lens === 'internet') { const by = new Map((f.internet?.countries ?? []).map((c) => [c.code, c])); return pickAll(f.internet?.best, (id) => by.get(id)).map(countryRow) }
  if (lens === 'electricity') { const by = new Map((f.electricity?.grids ?? []).map((g) => [g.code, g])); return pickAll(f.electricity?.best[topic as 'clean' | 'moving'], (id) => by.get(id)).map((g) => gridRow(g, topic === 'moving')) }
  const all = f.air?.cities ?? []
  if (topic === 'near') return follow ? all.map((c) => ({ c, km: kmBetween(follow.lat, follow.lon, c.lat, c.lon) })).filter((x) => x.km < 200).sort((a, b) => a.km - b.km).slice(0, 6).map((x) => cityRow(x.c)) : []
  const by = new Map(all.map((c) => [c.id, c]))
  return pickAll(f.air?.best[topic as 'change' | 'india'], (id) => by.get(id)).map(cityRow)
}

export const SOURCE: Record<Source, { name: string; what: string; link: string }> = {
  bgp: { name: 'Routes', what: 'blocks of addresses the rest of the internet can find', link: 'https://ioda.inetintel.cc.gatech.edu/' },
  'ping-slash24': { name: 'Active probing', what: 'blocks of addresses that answer a ping', link: 'https://ioda.inetintel.cc.gatech.edu/' },
  'gtr-norm': { name: 'Google traffic', what: 'traffic reaching Google services', link: 'https://transparencyreport.google.com/traffic/overview' },
  'merit-nt': { name: 'Background traffic', what: 'stray traffic seen by an unused network', link: 'https://ioda.inetintel.cc.gatech.edu/' },
  ris: { name: 'Routes, second opinion', what: 'blocks of addresses visible to RIPE’s own collectors', link: 'https://stat.ripe.net/' },
  atlas: { name: 'RIPE Atlas probes', what: 'small test devices in homes and offices', link: 'https://atlas.ripe.net/' },
}
export const FUEL: Record<Fuel, { name: string; hex: string; g: string }> = {
  bio: { name: 'Biomass', hex: '#0aac23', g: '230' }, hydro: { name: 'Hydro', hex: '#338ced', g: '24' }, nuclear: { name: 'Nuclear', hex: '#e24d8b', g: '12' }, solar: { name: 'Solar', hex: '#d28e05', g: '45' },
  wind: { name: 'Wind', hex: '#00a888', g: '11' }, gas: { name: 'Gas', hex: '#e76624', g: '490' }, coal: { name: 'Coal', hex: '#9887ef', g: '820' }, other: { name: 'Oil, waste, other', hex: '#6d7a82', g: '38 to 650' },
}

// Colours for the globe, in light rather than paint
const lin = (h: string) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2)) as [number, number, number]
const CLEAN = lin('#4fd8cf'), MID = lin('#4a5862'), DIRTY = lin('#f0763c'), LOST = lin('#ff7d66'), BACK = lin('#6fb7ff'), IDLE = lin('#33485a')
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t) as [number, number, number]
type Paint = Map<number, [number, number, number, number, number, number]>
export function carbonColour(ci: number) { return ci < 250 ? mix(CLEAN, MID, Math.max(0, (ci - 30) / 220)) : mix(MID, DIRTY, Math.min(1, (ci - 250) / 400)) }
export function paintPower(p: PowerPayload, i: number): Paint {
  const m: Paint = new Map()
  for (const g of p.grids) { const r = regionOf.get(g.code); if (!r) continue; let k = Math.min(i, g.h.length - 1); while (k > 0 && g.h[k] === null) k--; const ci = g.h[k] ?? g.ci; if (ci === null) continue; m.set(r.id, [...carbonColour(ci), g.ok ? 0.94 : 0.34, 1, 0]) }
  return m
}
export function paintNet(p: InternetPayload, i: number): Paint {
  const m: Paint = new Map()
  for (const c of p.countries) {
    const r = regionOf.get(c.code)
    if (!r) continue
    let k = Math.min(i, c.h.length - 1); while (k > 0 && c.h[k] === null) k--
    const v = c.h[k], before = c.h[Math.max(0, k - 4)]
    if (v === null) continue
    // A wobble no source calls a drop stays dark. A drop seen by one source only is shown fainter.
    const d = c.agree ? Math.max(0, 1 - v - 0.03) * (c.of > 1 ? 1 : 0.6) : 0, up = before !== null && v - before > 0.025
    m.set(r.id, d > 0.004 ? [...(up ? BACK : LOST), Math.min(0.94, 0.22 + d * 2.6), Math.max(0.1, 1 - d * 2), Math.min(1, d * 4)] : [...IDLE, 0.12, 1, 0])
  }
  return m
}
