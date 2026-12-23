import CITIES from '@/data/cities.json'
import TOWNS from '@/data/towns.json'
import { PLACES, kmBetween } from '@/lib/places'
import type { Place } from '@/lib/types'

export interface City { i: number; name: string; cc: string; lat: number; lon: number; pop: number }
export const cities: City[] = (CITIES as [string, string, number, number, number][]).map(([name, cc, lat, lon, pop], i) => ({ i, name, cc, lat, lon, pop }))
const names = new Intl.DisplayNames(['en'], { type: 'region' })
export const countryName = (cc: string) => { try { return names.of(cc) ?? cc } catch { return cc } }
const bins = new Map<string, City[]>()
for (const c of cities) { const k = `${Math.floor(c.lat)},${Math.floor(c.lon)}`; const b = bins.get(k); if (b) b.push(c); else bins.set(k, [c]) }

/** The city a point belongs to. Bigger cities reach further, so suburbs report as their city. */
export function cityNear(lat: number, lon: number, reach = 30): { city: City; km: number } | null {
  const la = Math.floor(lat), lo = Math.floor(lon), span = Math.min(6, Math.ceil(reach / 100 / Math.max(0.15, Math.cos((lat * Math.PI) / 180))))
  let best: { city: City; km: number } | null = null, bs = 1e9
  for (let y = -Math.ceil(reach / 110); y <= Math.ceil(reach / 110); y++) for (let x = -span; x <= span; x++)
    for (const c of bins.get(`${la + y},${lo + x}`) ?? []) { const km = kmBetween(lat, lon, c.lat, c.lon); if (km > reach) continue; const s = (km + 2) / Math.pow(c.pop, 0.35); if (s < bs) { bs = s; best = { city: c, km } } }
  return best
}
export function asPlace(c: City): Place {
  let near = PLACES[0], km = 1e9
  for (const p of PLACES) { const d = kmBetween(c.lat, c.lon, p.lat, p.lon); if (d < km) { km = d; near = p } }
  if (km < 25) return near
  const L = Math.abs(c.lat)
  return { id: `c${c.i}`, name: c.name, country: countryName(c.cc), lat: c.lat, lon: c.lon, relief: km < 200 ? near.relief : 0.2, flora: km < 600 ? near.flora : L > 48 ? 'conifer' : L < 22 ? 'palm' : 'broadleaf' }
}

/** The nearest small town. Only covers places with open road cameras. */
export function townNear(lat: number, lon: number, reach = 60): Place | null {
  let best: Place | null = null, bs = 1e9
  for (const [name, cc, la, lo, pop] of TOWNS as [string, string, number, number, number][]) {
    if (Math.abs(la - lat) > 0.6 || Math.abs(lo - lon) > 2) continue
    const km = kmBetween(lat, lon, la, lo), s = (km + 4) / Math.pow(pop + 2, 0.3)
    if (km < reach && s < bs) { bs = s; best = { ...asPlace({ i: 0, name, cc, lat: la, lon: lo, pop }), id: `t-${name}-${la}` } }
  }
  return best
}
