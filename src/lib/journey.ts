import { sunAlt } from './astro'
import type { SkyPayload, RankedPlace, Mode } from './types'
export const journeys = { best: 'Best of right now', aurora: 'Follow the aurora', sunset: 'Follow the sunset' }
export type Journey = keyof typeof journeys
export interface Stop {
  place: RankedPlace
  mode: Mode
}
export function itinerary(kind: Journey, data: SkyPayload | null, time: number): Stop[] {
  if (!data?.weatherOk || time - data.updated > 30 * 60000 || data.updated > time + 60000) return []
  const places = data.places.filter(
    (p) => Number.isFinite(p.now.cloud) && Number.isFinite(p.now.temp) && Math.abs(time - p.now.time) < 1800000,
  )
  if (kind === 'sunset') {
    return places
      .map((place) => ({ place, alt: sunAlt(place.lat, place.lon, time) }))
      .filter(({ place, alt }) => Math.abs(alt) < 10 && sunAlt(place.lat, place.lon, time + 60000) < alt)
      .sort((a, b) => Math.abs(a.alt) + 3 * a.place.now.cloud - Math.abs(b.alt) - 3 * b.place.now.cloud)
      .map(({ place }) => ({ place, mode: 'clear' }))
  }
  const modes: Mode[] = kind === 'aurora' ? ['aurora'] : ['aurora', 'stars', 'snow', 'clear', 'rain', 'meteors']
  const map = new Map(places.map((p) => [p.id, p])),
    out: Stop[] = []
  for (let i = 0; i < 12; i++)
    for (const mode of modes) {
      const p = map.get(data.best[mode]?.[i])
      if (!p || (mode === 'aurora' && (!data.auroraFor || p.now.aurora <= 0 || sunAlt(p.lat, p.lon, time) > -5))) continue
      out.push({ place: p, mode })
      map.delete(p.id)
    }
  return out
}
