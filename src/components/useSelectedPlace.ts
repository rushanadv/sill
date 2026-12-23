import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Engine } from '@/gl/engine'
import {
  bareRow,
  cityRow,
  countryRow,
  gridRow,
  isPlaceLens,
  placeRow,
  regionOf,
  regions,
  type Feeds,
  type Follow,
  type Row,
} from '@/lib/lenses'
import { type AirDetail, type Cam, type InternetDetail, type Lens, type Measured } from '@/lib/live/types'
import { PLACES, kmBetween } from '@/lib/places'
import type { Conditions, Mode, Place, PlaceForecast } from '@/lib/types'
import { coords } from '@/lib/words'
import { get } from './useFeeds'
import { rateAt } from './skyFacts'
import { rank } from './modes'
const nearestPlace = (lat: number, lon: number): [Place, number] => {
  let best = PLACES[0],
    km = Infinity
  for (const p of PLACES) {
    const d = kmBetween(lat, lon, p.lat, p.lon)
    if (d < km) {
      km = d
      best = p
    }
  }
  return [best, km]
}
/** Anywhere on Earth as a place to sit, with trees and hills borrowed from the nearest place we know. */
export function placeAt(lat: number, lon: number, name?: string, country?: string): Row {
  const [near, km] = nearestPlace(lat, lon),
    L = Math.abs(lat)
  return {
    ...placeRow({
      id: `at-${lat.toFixed(2)}-${lon.toFixed(2)}`,
      name: name ?? coords(lat, lon),
      country: country || `${Math.round(km)} km from ${near.name}`,
      lat,
      lon,
      relief: km < 250 ? near.relief : 0.35,
      flora: km < 600 ? near.flora : L > 48 ? 'conifer' : L < 22 ? 'palm' : 'broadleaf',
    }),
    zoom: 1.2,
  }
}
export function useSelectedPlace(feeds: Feeds, lens: Lens, topic: string, loaded: boolean, engine: React.RefObject<Engine | null>) {
  const data = feeds.sky,
    onPlace = isPlaceLens(lens),
    mode = (onPlace ? topic : 'aurora') as Mode
  const [meas, setMeas] = useState<Record<string, Measured | null>>({})
  const [picked, setPicked] = useState<Row | null>(null),
    [follow, setFollow] = useState<Follow | null>(null)
  const [fc, setFc] = useState<Record<string, PlaceForecast | 'error'>>({}),
    [cams, setCams] = useState<Record<string, Cam[]>>({})
  const [net, setNet] = useState<Record<string, InternetDetail>>({}),
    [near, setNear] = useState<Record<string, AirDetail>>({})
  useEffect(() => {
    try {
      const f = JSON.parse(localStorage.getItem('follow') ?? 'null')
      if (f?.name) setFollow(f)
    } catch {}
  }, [])
  const rows = useMemo(() => rank(lens, topic, feeds, follow), [lens, topic, feeds, follow])
  const byId = useMemo(
    () => new Map([...(data?.places ?? []), ...(lens === 'weather' ? (feeds.weather?.places ?? []) : [])].map((p) => [p.id, p])),
    [data, feeds.weather, lens],
  )
  const spot = useMemo<Row | null>(() => {
    if (!picked) return rows[0] ?? null
    const k = picked.key
    if (lens === 'radio' || lens === 'flights') return rows.find((r) => r.key === k) ?? null
    if (onPlace) {
      const p = byId.get(k)
      return p ? { ...placeRow(p, p, mode), zoom: picked.zoom } : picked
    }
    if (lens === 'internet') {
      const c = feeds.internet?.countries.find((x) => x.code === k)
      return c ? countryRow(c) : picked
    }
    if (lens === 'electricity') {
      const g = feeds.electricity?.grids.find((x) => x.code === k)
      return g ? gridRow(g, topic === 'moving') : picked
    }
    const c = feeds.air?.cities.find((x) => x.id === k)
    return c ? cityRow(c) : picked
  }, [picked, rows, byId, feeds, lens, topic, mode, onPlace])
  const cast = spot ? fc[spot.key] : undefined,
    forecast = cast && cast !== 'error' ? cast : null
  const cond: Conditions | null = onPlace ? (spot?.live?.now ?? forecast?.hours[0] ?? null) : null
  const offset = spot?.live?.utcOffset ?? forecast?.utcOffset ?? 0,
    rate = spot && cond ? rateAt(data?.shower ?? null, spot, cond) : 0
  // ---- details for the chosen place
  const cast1 = useCallback((s: { key: string; lat: number; lon: number }) => {
    setFc((f) => {
      if (f[s.key] && f[s.key] !== 'error') return f
      get<PlaceForecast>(`/api/place?lat=${s.lat}&lon=${s.lon}`)
        .then((d) => setFc((q) => ({ ...q, [s.key]: d })))
        .catch(() => setFc((q) => ({ ...q, [s.key]: 'error' })))
      return f
    })
  }, [])
  useEffect(() => {
    if (!spot || !loaded) return
    const k = spot.key,
      q = `lat=${spot.lat}&lon=${spot.lon}`
    // Passing over a place quickly should not ask anyone anything
    const t = setTimeout(() => {
      if (onPlace) {
        if (!(k in meas))
          get<{ measured: Measured | null }>(`/api/measured?${q}`)
            .then((d) => setMeas((m) => ({ ...m, [k]: d.measured })))
            .catch(() => {})
        if (lens === 'sky' || !spot.live) cast1(spot)
        if (!cams[k])
          get<{ cams: Cam[] }>(`/api/cams?${q}`)
            .then((d) => setCams((c) => ({ ...c, [k]: d.cams })))
            .catch(() => setCams((c) => ({ ...c, [k]: [] })))
      } else if (lens === 'electricity') cast1(spot)
      else if (lens === 'internet' && spot.country && !net[k])
        get<InternetDetail>(`/api/internet/${k}`)
          .then((d) => setNet((c) => ({ ...c, [k]: d })))
          .catch(() => {})
      else if (lens === 'air' && !near[k])
        get<AirDetail>(`/api/air/near?${q}${spot.city ? `&id=${k}` : ''}`)
          .then((d) => setNear((c) => ({ ...c, [k]: d })))
          .catch(() => {})
    }, 350)
    return () => clearTimeout(t)
  }, [spot?.key, lens, loaded]) // eslint-disable-line

  const choose = useCallback(
    (lat: number, lon: number, name?: string, country?: string) => {
      if (lens === 'radio' || lens === 'flights') {
        let nearest: Row | null = null,
          dist = Infinity
        for (const r of rows) {
          const d = kmBetween(lat, lon, r.lat, r.lon)
          if (d < dist) {
            dist = d
            nearest = r
          }
        }
        if (nearest) setPicked(nearest)
        return
      }
      if (lens === 'internet' || lens === 'electricity') {
        const id = engine.current?.globe?.regionAt(lat, lon) ?? 0,
          r = regions[id - 1]
        if (!r) return
        const usa = lens === 'internet' && r.code.startsWith('US-') ? regionOf.get('US')! : r
        if (!usa.code.startsWith('-')) setPicked(bareRow(usa))
        return
      }
      if (lens === 'air') {
        if (topic === 'near' && name) {
          const f = { name, lat, lon }
          setFollow(f)
          setPicked(null)
          try {
            localStorage.setItem('follow', JSON.stringify(f))
          } catch {}
          return
        }
        let best: Row | null = null,
          km = 120
        for (const c of feeds.air?.cities ?? []) {
          const d = kmBetween(lat, lon, c.lat, c.lon)
          if (d < km) {
            km = d
            best = cityRow(c)
          }
        }
        setPicked(
          best && (!name || km < 25)
            ? best
            : {
                key: `at-${lat.toFixed(2)}-${lon.toFixed(2)}`,
                name: name ?? coords(lat, lon),
                sub: country ?? '',
                lat,
                lon,
                value: '',
                zoom: 1.9,
              },
        )
        return
      }
      const [nearP, km] = nearestPlace(lat, lon)
      if (!name && km < 90) {
        setPicked({ ...placeRow(nearP), zoom: 1.2 })
        return
      }
      setPicked(
        placeAt(lat, lon, name, country || (name && regions[(engine.current?.globe?.regionAt(lat, lon) ?? 0) - 1]?.name) || undefined),
      )
    },
    [lens, topic, feeds.air, rows],
  )

  return { picked, setPicked, follow, setFollow, spot, rows, cast, forecast, cond, offset, rate, cast1, choose, meas, net, near, cams }
}
