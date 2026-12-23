import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Engine } from '@/gl/engine'
import { sunAlt } from '@/lib/astro'
import { isPlaceLens, type Row } from '@/lib/lenses'
import { nextPass, stationAt } from '@/lib/station'
import { type Lens, type SpacePayload } from '@/lib/live/types'
import type { PlaceForecast, SkyPayload } from '@/lib/types'
import { rateAt } from './skyFacts'
export function useStationPass(
  now: number,
  space: SpacePayload | null,
  spot: Row | null,
  lens: Lens,
  forecast: PlaceForecast | null,
  engine: React.RefObject<Engine | null>,
  data: SkyPayload | null,
  setSheet: (v: boolean) => void,
) {
  const [flying, setFlying] = useState(false),
    onPlace = isPlaceLens(lens)
  // ---- the Space Station, when it can be seen from here
  const minute = Math.floor((now || 0) / 300e3),
    iss = space?.iss ?? null
  const pass = useMemo(
    () => (iss && spot && onPlace && lens === 'sky' && minute ? nextPass(iss, spot.lat, spot.lon, minute * 300e3) : null),
    [iss, spot?.key, onPlace, lens, minute],
  ) // eslint-disable-line
  const passSky =
      pass && forecast ? forecast.hours.reduce((a, b) => (Math.abs(b.time - pass.peak) < Math.abs(a.time - pass.peak) ? b : a)) : null,
    passHidden = !!passSky && passSky.cloud > 0.75
  const follow1 = useCallback(
    (t = Date.now(), r = 1) => engine.current?.setCraft(iss && spot ? (ms) => stationAt(iss, spot.lat, spot.lon, ms) : null, t, r),
    [iss, spot?.key],
  ) // eslint-disable-line
  const fly = () => {
    if (!pass || !passSky || !spot) return
    const t0 = Math.max(pass.start - 15e3, 0),
      r = 8
    engine.current?.setConditions(
      { ...passSky, time: pass.peak, sunAlt: sunAlt(spot.lat, spot.lon, pass.peak) },
      rateAt(data?.shower ?? null, spot, passSky),
    )
    setSheet(false)
    setFlying(true)
    engine.current?.lookTo(pass)
    follow1(t0, r)
  }
  useEffect(() => {
    if (!flying || !pass) return
    const t = setTimeout(() => setFlying(false), (pass.end - pass.start) / 8 + 6000)
    return () => clearTimeout(t)
  }, [flying]) // eslint-disable-line
  return { pass, passSky, passHidden, follow1, fly, flying, setFlying }
}
