import { journeys, type Journey } from './journey'
import { LENSES, isPlaceLens, placeRow, type Row } from './lenses'
import type { Lens } from './live/types'
import type { View } from './types'
export interface SkyLink {
  journey?: Journey
  lens: Lens
  topic: string
  place: Row | null
  view: View | 'globe'
  time: number | null
}
export function readSky(hash: string): SkyLink {
  const [key, query] = hash.slice(1, 2049).split('?'),
    q = new URLSearchParams(query)
  const def = LENSES.find((l) => l.id === key) ?? LENSES[0],
    lens = def.id
  const topic = def.topics.find((t) => t.id === q.get('topic'))?.id ?? def.topics[0].id
  const id = q.get('id'),
    lat = Number(q.get('lat')),
    lon = Number(q.get('lon')),
    name = q.get('name')?.trim(),
    country = q.get('sub') ?? ''
  let place: Row | null = null
  if (
    id &&
    !(id in Object.prototype) &&
    /^[\w.:-]{1,100}$/.test(id) &&
    name &&
    name.length <= 120 &&
    country.length <= 120 &&
    q.get('lat') &&
    q.get('lon') &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
  ) {
    const flora = q.get('flora'),
      relief = Number(q.get('relief'))
    place = isPlaceLens(lens)
      ? placeRow({
          id,
          name,
          country,
          lat,
          lon,
          flora: flora === 'palm' || flora === 'conifer' ? flora : 'broadleaf',
          relief: relief >= 0 && relief <= 1 ? relief : 0.35,
        })
      : { key: id, name, sub: country, lat, lon, value: '', zoom: 1.2 }
  }
  const v = q.get('view'),
    t = Number(q.get('time'))
  const journey = q.get('journey')
  return {
    ...(journey && Object.hasOwn(journeys, journey) ? { journey: journey as Journey } : {}),
    lens,
    topic,
    place,
    view: place && isPlaceLens(lens) && (v === 'garden' || v === 'window') ? v : 'globe',
    time: Number.isSafeInteger(t) && t > 0 && t < 8640000000000000 ? t : null,
  }
}
export function writeSky({ journey, lens, topic, place: p, view, time }: SkyLink) {
  const q = new URLSearchParams()
  if (journey) q.set('journey', journey)
  if (topic !== LENSES.find((l) => l.id === lens)?.topics[0].id) q.set('topic', topic)
  if (p) {
    q.set('id', p.key)
    q.set('lat', String(p.lat))
    q.set('lon', String(p.lon))
    q.set('name', p.name)
    q.set('sub', p.sub)
    if (p.place) {
      q.set('flora', p.place.flora)
      q.set('relief', String(p.place.relief))
    }
  }
  if (view !== 'globe') q.set('view', view)
  if (time) q.set('time', String(time))
  return q.size ? '#' + lens + '?' + q : lens === 'sky' ? '' : '#' + lens
}
/** A room travels in the same fragment, so its id is never sent to a server as part of an address. */
export const readRoom = (hash: string) => /[?&]room=([\w-]{22})(?=&|$)/.exec(hash.slice(0, 2300))?.[1] ?? null
export const withRoom = (hash: string, room: string | null | undefined) =>
  room ? (hash || '#sky') + (hash.includes('?') ? '&' : '?') + 'room=' + room : hash
