import { useEffect, useRef, useState } from 'react'
import type { Engine } from '@/gl/engine'
import { Ambience } from '@/audio/ambience'
import { sunAlt } from '@/lib/astro'
import { itinerary, type Journey, type Stop } from '@/lib/journey'
import type { SkyPayload, View } from '@/lib/types'
import type { Cam } from '@/lib/live/types'
import { placeRow } from '@/lib/lenses'
import { ago, clock, pct } from '@/lib/words'
import { get } from './useFeeds'
import { RealWindow } from './RealWindow'

export function Ambient({
  engine,
  data,
  kind,
  now,
  exit,
}: {
  engine: React.RefObject<Engine | null>
  data: SkyPayload | null
  kind: Journey
  now: number
  exit: () => void
}) {
  const latest = useRef(data)
  latest.current = data
  const [stop, setStop] = useState<(Stop & { view: View }) | null>(null)
  const [controls, show] = useState(false),
    [fade, setFade] = useState(false),
    [sound, on] = useState(false)
  const [cams, setCams] = useState<Cam[]>([])
  const audio = useRef<Ambience | null>(null),
    close = useRef(exit)
  close.current = exit
  const advance = useRef(() => {})
  useEffect(() => {
    const e = engine.current
    if (!e) return
    let dead = false,
      changing = false,
      index = 0,
      hadFull = !!document.fullscreenElement
    let hold: WakeLockSentinel | undefined,
      timer = 0,
      hide = 0,
      transition = 0,
      reveal = 0
    const seen = new Set<string>()
    const originalLamp=e.lampOn
    e.setLamp(true)
    const lock = async () => {
      try {
        const token = await navigator.wakeLock?.request('screen')
        if (dead || document.hidden) await token?.release()
        else hold = token
      } catch {}
    }
    const pick = () => {
      const choices = itinerary(kind, latest.current, Date.now())
      if (!choices.length) {
        setStop(null)
        setCams([])
        audio.current?.stop()
        return
      }
      let next = choices.find((s) => !seen.has(s.place.id))
      if (!next) {
        seen.clear()
        next = choices[0]
      }
      const { place: p, mode } = next,
        time = Date.now(),
        view = index++ % 2 ? 'window' : 'garden'
      seen.add(p.id)
      const conditions = { ...p.now, time, sunAlt: sunAlt(p.lat, p.lon, time) }
      e.setCraft(null)
      e.prepare({ place: p, view, mode, time, now: conditions, meteorRate: p.meteorRate, shower: latest.current?.shower ?? null })
      e.scene = 'sky'
      setStop({ ...next, view })
      setCams([])
      const ticket = index
      if (view === 'window')
        void get<{ cams: Cam[] }>(`/api/cams?lat=${p.lat}&lon=${p.lon}`)
          .then((d) => {
            if (!dead && ticket === index) setCams(d.cams)
          })
          .catch(() => {})
    }
    const schedule = () => {
      clearTimeout(timer)
      timer = window.setTimeout(advance.current, 300000)
    }
    advance.current = () => {
      if (dead || document.hidden || changing) return
      changing = true
      setFade(true)
      transition = window.setTimeout(
        () => {
          if (!document.hidden) pick()
          reveal = window.setTimeout(() => {
            setFade(false)
            changing = false
            if (!document.hidden) schedule()
          }, 100)
        },
        e.reduced ? 0 : 2500,
      )
    }
    const visibility = () => {
      if (document.hidden) {
        clearTimeout(timer)
        void hold?.release()
        audio.current?.stop()
      } else {
        void lock()
        schedule()
        if (audio.current && enabled.current) audio.current.start()
      }
    }
    const wake = () => {
      show(true)
      clearTimeout(hide)
      hide = window.setTimeout(() => show(false), 4500)
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current()
      else wake()
    }
    const full = () => {
      if (document.fullscreenElement) hadFull = true
      else if (hadFull) close.current()
    }
    document.addEventListener('fullscreenchange', full)
    document.addEventListener('visibilitychange', visibility)
    addEventListener('pointermove', wake)
    addEventListener('pointerdown', wake)
    addEventListener('keydown', key)
    void lock()
    pick()
    schedule()
    return () => {
      dead = true
      clearTimeout(timer)
      clearTimeout(hide)
      clearTimeout(transition)
      clearTimeout(reveal)
      document.removeEventListener('fullscreenchange', full)
      document.removeEventListener('visibilitychange', visibility)
      removeEventListener('pointermove', wake)
      removeEventListener('pointerdown', wake)
      removeEventListener('keydown', key)
      void hold?.release()
      audio.current?.dispose()
      audio.current = null
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
      e.setLamp(originalLamp)
      e.scene = 'globe'
      e.realWindow = false
    }
  }, [kind, engine])
  const enabled = useRef(sound)
  enabled.current = sound
  useEffect(() => {
    if (audio.current && stop) {audio.current.set(stop.place.now, stop.view, true);if(enabled.current&&!document.hidden)audio.current.start()}
  }, [stop])
  const p = stop?.place,
    shift = Math.floor(now / 60000)
  return (
    <>
      {stop?.view === 'window' && cams.length > 0 && (
        <RealWindow key={stop.place.id} engine={engine} spot={placeRow(stop.place)} cams={cams} now={now} automatic />
      )}
      <section className={'journey ' + (controls ? 'awake' : '')} aria-label="Journey">
        <div className="journey-controls">
          <button onClick={() => close.current()}>End journey</button>
          <button onClick={() => advance.current()}>Next place</button>
          <button
            disabled={!stop}
            aria-pressed={sound}
            onClick={() => {
              if (sound) audio.current?.stop()
              else if (stop) {
                audio.current ??= new Ambience()
                audio.current.set(stop.place.now, stop.view, true)
                audio.current.start()
              }
              on(!sound)
            }}
          >
            {sound ? 'Sound on' : 'Sound off'}
          </button>
        </div>
        <div
          className="journey-caption"
          style={{ transform: `translate(${12 * Math.sin(shift)}px,${8 * Math.cos(shift)}px)` }}
          role="status"
        >
          {p ? (
            <>
              <h2>
                {p.name} <small>{clock(now, p.utcOffset)}</small>
              </h2>
              <p>
                {kind === 'aurora' ? `${pct(p.now.aurora)} aurora chance · NOAA` : `${pct(p.now.cloud * 100)} cloud · Open-Meteo`} ·{' '}
                {ago(p.now.time, now)}
              </p>
            </>
          ) : (
            <p>No recent readings for this journey. Checking again in five minutes.</p>
          )}
        </div>
      </section>
      <div className={'journey-fade ' + (fade || !stop ? 'dark' : '')} />
    </>
  )
}
