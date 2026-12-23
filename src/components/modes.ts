import type { Engine } from '@/gl/engine'
import {
  LENSES,
  cityRow,
  countryRow,
  gridRow,
  paintNet,
  paintPower,
  placeRow,
  regionOf,
  type Feeds,
  type Follow,
  type Row,
} from '@/lib/lenses'
import { type AirDetail, type Lens } from '@/lib/live/types'
import { kmBetween } from '@/lib/places'
import type { Conditions, Mode, ShowerNow } from '@/lib/types'
import { ago, clock, cloudWord, deg, here, light, pct, reading } from '@/lib/words'
import { FlightEvidence } from './Flights'
import { RadioEvidence } from './Radio'
import { rateAt, moonWord } from './skyFacts'
import { Place as PlaceEvidence, Net, Power, Air } from './Evidence'
type Facts = {
  spot: Row
  rows: Row[]
  at: Conditions | null
  mode: Mode
  sh: ShowerNow | null | undefined
  hour: number
  now: number
  offset: number
  det: AirDetail | null
}
interface Definition {
  url: string
  rank: (topic: string, f: Feeds, follow: Follow | null) => Row[]
  times: (f: Feeds, t: string) => number[] | undefined
  draw: (g: NonNullable<Engine['globe']>, feeds: Feeds, spot: Row | null, f: number) => void
  facts: (x: Facts) => string[]
  evidence: typeof PlaceEvidence
}
const pickAll = <T>(ids: string[] | undefined, find: (id: string) => T | undefined) => (ids ?? []).map(find).filter((x): x is T => !!x)
const skyRank: Definition['rank'] = (topic, f) => {
  const m = topic as Mode,
    by = new Map((f.sky?.places ?? []).map((p) => [p.id, p]))
  return pickAll(f.sky?.best[m], (id) => by.get(id)).map((p) => placeRow(p, p, m))
}
const skyFacts = ({ spot, at, mode, sh, hour, now, offset }: Facts) =>
  at
    ? [
        mode === 'stars' ? moonWord(spot, at) : reading(mode, at, rateAt(sh ?? null, spot, at)),
        mode === 'clear' ? `${pct(at.cloud * 100)} cloud` : cloudWord(at.cloud),
        deg(at.temp),
        `${clock(hour > 0 ? at.time : now || at.time, offset)} there, ${light(at.sunAlt)}`,
      ]
    : []

export const MODES: Record<Lens, Definition> = {
  flights: {
    url: '/api/flights',
    rank: (_, f) =>
      (f.flights?.fields ?? []).map((a) => ({
        key: a.code,
        name: a.city.split(' (')[0],
        sub: a.code,
        lat: a.lat,
        lon: a.lon,
        value: a.count === null ? 'No recent sample' : a.count + ' observed',
        zoom: 1.65,
        airport: a,
      })),
    times: () => undefined,
    draw: () => {},
    facts: ({ spot: { airport: a }, now, rows }) =>
      a
        ? [
            a.count === null ? 'No recent sample' : a.count + ' observed · ' + ago(a.at, now),
            rows.filter((r) => r.airport?.count != null).length + ' of ' + rows.length + ' airports sampled in 30 min',
            'adsb.lol · coverage varies',
          ]
        : [],
    evidence: FlightEvidence,
  },
  radio: {
    url: '/api/radio',
    rank: (_, f) =>
      (f.radio?.cities ?? []).map((c) => ({
        key: c.id,
        name: c.name,
        sub: c.code,
        lat: c.lat,
        lon: c.lon,
        value: c.count + ' stations',
        zoom: 1.65,
        radio: c,
      })),
    times: () => undefined,
    draw: () => {},
    facts: ({ spot: { radio: c }, now }) =>
      c
        ? [
            c.count + ' stations',
            c.languages ? c.languages + ' languages' : 'Language unknown',
            'Radio Browser · oldest check ' + ago(c.checked, now),
          ]
        : [],
    evidence: RadioEvidence,
  },
  sky: {
    url: '/api/sky',
    rank: skyRank,
    times: (f, t) => undefined,
    draw: (g, feeds, spot, f) => {},
    facts: skyFacts,
    evidence: PlaceEvidence,
  },
  weather: {
    url: '/api/weather',
    rank: (topic, f, follow) => {
      if (topic === 'clear') return skyRank(topic, f, follow)
      const m = topic as 'rain' | 'snow',
        by = new Map((f.weather?.places ?? []).map((p) => [p.id, p]))
      return pickAll(f.weather?.best[m], (id) => by.get(id)).map((p) => ({ ...placeRow(p, p, m), zoom: 1.5 }))
    },
    times: (f, t) => (t === 'clear' ? undefined : f.weather?.frames),
    draw: (g, feeds, spot, f) => {
      g.radarTime(f)
    },
    facts: skyFacts,
    evidence: PlaceEvidence,
  },
  internet: {
    url: '/api/internet',
    rank: (topic, f, follow) => {
      const by = new Map((f.internet?.countries ?? []).map((c) => [c.code, c]))
      return pickAll(f.internet?.best, (id) => by.get(id)).map(countryRow)
    },
    times: (f, t) => f.internet?.times,
    draw: (g, feeds, spot, f) => {
      if (feeds.internet) g.paint(paintNet(feeds.internet, Math.floor(f)), spot ? (regionOf.get(spot.key)?.id ?? 0) : 0)
    },
    facts: ({ spot: { country: c } }) =>
      c
        ? [
            c.agree ? `${Math.round(c.drop * 100)}% below usual` : 'at its usual level',
            c.agree ? `${c.agree} of ${c.of} sources agree` : `${c.of} ${c.of === 1 ? 'source' : 'sources'} checked`,
            ...(c.agree
              ? [
                  c.since ? `since about ${here(c.since * 1e3)}` : 'for more than a day',
                  c.trend === 'steady' ? 'holding steady' : c.trend,
                ]
              : []),
          ]
        : [],
    evidence: Net,
  },
  electricity: {
    url: '/api/electricity',
    rank: (topic, f, follow) => {
      const by = new Map((f.electricity?.grids ?? []).map((g) => [g.code, g]))
      return pickAll(f.electricity?.best[topic as 'clean' | 'moving'], (id) => by.get(id)).map((g) => gridRow(g, topic === 'moving'))
    },
    times: (f, t) => f.electricity?.times,
    draw: (g, feeds, spot, f) => {
      if (feeds.electricity) g.paint(paintPower(feeds.electricity, Math.floor(f)), spot ? (regionOf.get(spot.key)?.id ?? 0) : 0)
    },
    facts: ({ spot: { grid: g }, now }) =>
      g && g.ci !== null
        ? [
            `${g.ci} g of CO₂ per kWh`,
            `${pct(g.low * 100)} low carbon`,
            Math.abs(g.change) >= 3 ? `${Math.abs(g.change)} g ${g.change > 0 ? 'dirtier' : 'cleaner'} in 3 h` : 'steady for 3 h',
            `read ${ago((now || Date.now()) - g.age * 1e3, now || Date.now())}`,
          ]
        : [],
    evidence: Power,
  },
  air: {
    url: '/api/air',
    rank: (topic, f, follow) => {
      const all = f.air?.cities ?? []
      if (topic === 'near')
        return follow
          ? all
              .map((c) => ({ c, km: kmBetween(follow.lat, follow.lon, c.lat, c.lon) }))
              .filter((x) => x.km < 200)
              .sort((a, b) => a.km - b.km)
              .slice(0, 6)
              .map((x) => cityRow(x.c))
          : []
      const by = new Map(all.map((c) => [c.id, c]))
      return pickAll(f.air?.best[topic as 'change' | 'india'], (id) => by.get(id)).map(cityRow)
    },
    times: (f, t) => f.air?.times,
    draw: (g, feeds, spot, f) => {
      g.airTime(f)
    },
    facts: ({ spot: { city: a }, det }) =>
      a
        ? [
            `${Math.round(a.now)} µg/m³ of fine dust`,
            `${Math.abs(Math.round(a.change))} ${a.change > 0 ? 'above' : 'below'} its 24 hour average`,
            `${a.n} stations`,
          ]
        : det?.stations.length
          ? [`${Math.round(det.stations[0].now)} µg/m³ at the nearest station`, `${det.stations[0].km} km away`]
          : [],
    evidence: Air,
  },
}
export const rank = (lens: Lens, t: string, f: Feeds, follow: Follow | null) => MODES[lens].rank(t, f, follow)
export const FIRST = Object.fromEntries(LENSES.map((l) => [l.id, l.topics[0].id])) as Record<Lens, string>
