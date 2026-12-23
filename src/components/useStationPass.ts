import { timeNow } from '@/lib/clock'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Engine } from '@/gl/engine'
import { sunAlt } from '@/lib/astro'
import { isPlaceLens, type Row } from '@/lib/lenses'
import { nextPass, stationAt } from '@/lib/station'
import { type Lens, type SpacePayload } from '@/lib/live/types'
import type { PlaceForecast, SkyPayload } from '@/lib/types'
import { rateAt } from './skyFacts'
import type { Scene } from '@/lib/together/protocol'
const FASTER = 8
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
  const [flight, setFlight] = useState<Scene['pass']>(null),
    flying = flight !== null,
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
    (t = timeNow(), r = 1) => engine.current?.setCraft(iss && spot ? (ms) => stationAt(iss, spot.lat, spot.lon, ms) : null, t, r),
    [iss, spot?.key],
  ) // eslint-disable-line
  const passLasts = pass ? (pass.end - pass.start) / FASTER + 6000 : 0
  /** Joining a pass that someone else started picks it up where it is. */
  const fly = (begun?: NonNullable<Scene['pass']>) => {
    if (!pass || !passSky || !spot) return
    const f = begun ?? { from: Math.round(pass.start - 15e3), at: Math.round(timeNow()) }
    engine.current?.setConditions(
      { ...passSky, time: pass.peak, sunAlt: sunAlt(spot.lat, spot.lon, pass.peak) },
      rateAt(data?.shower ?? null, spot, passSky),
    )
    setSheet(false)
    setFlight(f)
    engine.current?.lookTo(pass)
    follow1(f.from + (timeNow() - f.at) * FASTER, FASTER)
  }
  useEffect(() => {
    if (!flight || !pass) return
    const t = setTimeout(() => setFlight(null), Math.max(0, passLasts - (timeNow() - flight.at)))
    return () => clearTimeout(t)
  }, [flight]) // eslint-disable-line
  const land = useCallback(() => setFlight(null), [])
  return { pass, passSky, passHidden, passLasts, follow1, fly, flight, flying, land }
}
