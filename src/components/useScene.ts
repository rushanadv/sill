import { timeNow } from '@/lib/clock'
import { useCallback, useEffect, useState } from 'react'
import type { Engine, EngineInfo } from '@/gl/engine'
import { Ambience } from '@/audio/ambience'
import { sunAlt } from '@/lib/astro'
import { type Lens, type SpacePayload } from '@/lib/live/types'
import type { Conditions, Mode, SkyPayload, View } from '@/lib/types'
import { rateAt } from './skyFacts'
import { useStationPass } from './useStationPass'
import type { useSelectedPlace } from './useSelectedPlace'
export function useScene(
  selection: ReturnType<typeof useSelectedPlace>,
  engine: React.RefObject<Engine | null>,
  sound: React.RefObject<Ambience | null>,
  stage: 'sky' | 'globe' | 'going',
  setStage: (s: 'sky' | 'globe' | 'going') => void,
  hour: number,
  sheet: boolean,
  setSheet: (v: boolean) => void,
  now: number,
  space: SpacePayload | null,
  lens: Lens,
  data: SkyPayload | null,
  mode: Mode,
  /** Someone else is choosing the place, so the keyboard does not leave it. */
  led: boolean,
) {
  const { spot, cond, forecast, cast1 } = selection
  const [view, setView] = useState<View>('window'),
    [idle, setIdle] = useState(false),
    [seated, setSeated] = useState(false)
  const station = useStationPass(now, space, spot, lens, forecast, engine, data, setSheet)
  const { flying, land, follow1 } = station
  const [lamp, setLamp] = useState(true),
    [snd, setSnd] = useState(true),
    [info, setInfo] = useState<EngineInfo | null>(null)
  // ---- garden and window
  const scene = (v: View, c: Conditions, t: number) => ({
    place: spot!.place!,
    now: { ...c, sunAlt: sunAlt(spot!.lat, spot!.lon, t) },
    time: t,
    mode,
    view: v,
    shower: data?.shower ?? null,
    meteorRate: rateAt(data?.shower ?? null, spot!, c),
  })
  /** On the first page the window is already there, before anyone sits down at it. */
  const stand = () => {
    if (engine.current && spot?.place && cond) void engine.current.stand(scene(view, cond, timeNow()), spot.name)
  }
  const enter = async (v: View) => {
    const e = engine.current
    if (!e || !spot?.place || !cond || stage !== 'globe') return
    const c = hour > 0 && forecast ? forecast.hours[hour] : cond,
      t = hour > 0 ? c.time : timeNow()
    setStage('going')
    setSeated(true)
    setView(v)
    setIdle(false)
    setSheet(false)
    cast1(spot)
    if (snd) {
      sound.current ??= new Ambience()
      sound.current.set(c, v, lamp)
      sound.current.start()
    }
    const i = await e.enter(scene(v, c, t))
    setInfo(i)
    setStage('sky')
  }
  const leave = useCallback(async () => {
    if (stage !== 'sky') return
    setStage('going')
    setSeated(false)
    setSheet(false)
    sound.current?.stop()
    await engine.current?.leave()
    setStage('globe')
  }, [stage])
  const swap = useCallback(
    (v: View) => {
      setView(v)
      engine.current?.setView(v)
    },
    [stage],
  )
  const at: Conditions | null = forecast && hour > 0 ? forecast.hours[Math.min(hour, forecast.hours.length - 1)] : cond
  useEffect(() => {
    if (stage !== 'sky' || !at || !spot) return
    const time = hour > 0 ? at.time : timeNow()
    engine.current?.setConditions(
      { ...at, time, sunAlt: sunAlt(spot.lat, spot.lon, time) },
      rateAt(data?.shower ?? null, spot, { ...at, time }),
    )
  }, [hour, stage, forecast]) // eslint-disable-line
  // Leaving the pass, for whatever reason, puts the sky and the clock back
  useEffect(() => {
    if (stage !== 'sky' || flying || !at || !spot) return
    const t = hour > 0 ? at.time : timeNow()
    follow1(t)
    engine.current?.setConditions(
      { ...at, time: t, sunAlt: sunAlt(spot.lat, spot.lon, t) },
      rateAt(data?.shower ?? null, spot, { ...at, time: t }),
    )
  }, [flying, stage, follow1, hour]) // eslint-disable-line
  useEffect(() => {
    land()
  }, [stage, hour, spot?.key])
  useEffect(() => {
    if (at) sound.current?.set(at, view, lamp)
  }, [at, view, lamp])
  useEffect(() => {
    engine.current?.setLamp(lamp)
  }, [lamp])
  const toggleSound = useCallback(
    () =>
      setSnd((s) => {
        const n = !s
        if (n) {
          sound.current ??= new Ambience()
          sound.current.start()
        } else sound.current?.stop()
        return n
      }),
    [],
  )

  useEffect(() => {
    if (stage === 'globe') {
      setIdle(false)
      const k = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setSheet(false)
      }
      addEventListener('keydown', k)
      return () => removeEventListener('keydown', k)
    }
    if (stage !== 'sky') {
      setIdle(false)
      return
    }
    let t = window.setTimeout(() => setIdle(true), 6500)
    const wake = () => {
      setIdle(false)
      clearTimeout(t)
      t = window.setTimeout(() => setIdle(true), 4500)
    }
    const key = (e: KeyboardEvent) => {
      wake()
      if ((e.target as HTMLElement).tagName === 'INPUT' && e.key !== 'Escape') return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') {
        if (sheet) setSheet(false)
        else if (!led) void leave()
      } else if (e.key === 'v') swap(view === 'garden' ? 'window' : 'garden')
      else if (e.key === 'l') setLamp((x) => !x)
      else if (e.key === 'm') toggleSound()
    }
    addEventListener('pointermove', wake)
    addEventListener('pointerdown', wake)
    addEventListener('keydown', key)
    return () => {
      clearTimeout(t)
      removeEventListener('pointermove', wake)
      removeEventListener('pointerdown', wake)
      removeEventListener('keydown', key)
    }
  }, [stage, view, sheet, leave, swap, toggleSound, led])

  return { ...station, view, seated, idle, lamp, setLamp, snd, toggleSound, info, enter, stand, leave, swap, setView, at }
}
