'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Engine } from '@/gl/engine'
import { Ambience } from '@/audio/ambience'
import { FUEL, LENSES, isPlaceLens, type Row } from '@/lib/lenses'
import { FUELS, type Lens } from '@/lib/live/types'
import type { Mode, SkyPayload } from '@/lib/types'
import { here, hourScore, pct, plainFacts } from '@/lib/words'
import { keepHome, nearestCity, readHome, type HomeCity } from '@/lib/home'
import { BarsPlot, Clock, DustPlot, MixPlot, UsualPlot } from './Charts'
import { Evidence } from './Evidence'
import { Night } from './Night'
import { RealWindow } from './RealWindow'
import { Ambient } from './Ambient'
import type { Journey } from '@/lib/journey'
import { SatellitePanel } from './SatellitePanel'
import { NearbyPlanes } from './Flights'
import { RadioPlayer } from './Radio'
import { Home } from './Home'
import { Landing } from './Landing'
import { Seat } from './Seat'
import { useFeeds, get } from './useFeeds'
import { placeAt, useSelectedPlace } from './useSelectedPlace'
import { useScene } from './useScene'
import { MODES, FIRST, rank } from './modes'
import { readSky, withRoom, writeSky, type SkyLink } from '@/lib/skyLink'
import { timeNow } from '@/lib/clock'
import { sunAlt } from '@/lib/astro'
import { plainSky, type Scene } from '@/lib/together/protocol'
import { useTogether } from './useTogether'
import { useSharedScene } from './useSharedScene'
import { RoomBar } from './Together'
/** As many names as the line holds, none of them cut short. */
const fit = (l: Row[]) => {
  const o: Row[] = []
  let n = 0
  for (const r of l) {
    n += Math.max(r.name.length * 1.1, r.value.length) + 4
    if (o.length >= 5 || n > 76) break
    o.push(r)
  }
  return o
}
const rowOf = (h: HomeCity) => placeAt(h.lat, h.lon, h.name, h.country)
const lastOf = (v: (unknown | null)[]) => {
  let i = v.length - 1
  while (i > 0 && v[i] === null) i--
  return i
}
const firstOf = (v: (unknown | null)[]) =>
  Math.max(
    0,
    v.findIndex((x) => x !== null),
  )
function useWindow(first: SkyPayload | null) {
  const canvas = useRef<HTMLCanvasElement>(null),
    engine = useRef<Engine | null>(null),
    sound = useRef<Ambience | null>(null)
  const [noGl, setNoGl] = useState(false),
    [loaded, setLoaded] = useState(false)
  const [lens, setLens] = useState<Lens>('sky'),
    [topics, setTopics] = useState(FIRST)
  const [dud, setDud] = useState<Set<string>>(new Set())
  const [stage, setStage] = useState<'globe' | 'going' | 'sky'>('globe')
  const [hour, setHour] = useState(0),
    [sheet, setSheet] = useState(false)
  const [satOpen, setSatOpen] = useState(false)
  const [ambient, setAmbient] = useState(false)
  const together = useTogether()
  /** The first page shows one sky, yours. Everything that ranks the planet is one step further in. */
  const [opened, setOpened] = useState(true),
    [home, setHome] = useState<HomeCity | null>(null),
    front = opened && !together.led && !together.invite
  /** Looking up from the first page, at the globe and what circles it. */
  const [aloft, setAloft] = useState(false),
    [lit, setLit] = useState(false)
  const [tuned, setTuned] = useState<Scene['radio']>(null)
  const onGlobe = useRef(true)
  onGlobe.current = stage === 'globe'
  const { feeds, failed, load, initial, space, now } = useFeeds(first, lens, engine, onGlobe, ambient)
  /** The moment being looked at, in unix seconds. Null means the latest reading. */
  const [moment, setMoment] = useState<number | null>(null),
    [hover, setHover] = useState<number | null>(null),
    /** When the replay was started, so that everyone in a room sees the same moment of it. */
    [playAt, setPlayAt] = useState<number | null>(null),
    [frames, setFrames] = useState(0),
    playing = playAt !== null
  const topic = topics[lens],
    ranked = (isPlaceLens(lens) ? topic : 'aurora') as Mode,
    onPlace = isPlaceLens(lens),
    data = feeds.sky
  const selection = useSelectedPlace(feeds, lens, topic, loaded && !ambient, engine)
  useEffect(() => {
    if (loaded)
      engine.current?.globe.locations(
        lens === 'flights' ? (feeds.flights?.fields ?? []) : lens === 'radio' ? (feeds.radio?.cities ?? []) : [],
      )
  }, [loaded, lens, feeds.radio, feeds.flights])
  const { picked, setPicked, follow, setFollow, spot, rows, cast, forecast, cond, offset, rate, choose, meas, net, near, cams } =
    selection
  // At home nobody chose what to look for, so the sky itself decides
  const mode: Mode = !front || !cond ? ranked : cond.sunAlt > -7 ? 'clear' : cond.aurora >= 5 ? 'aurora' : 'stars'
  const {
    pass,
    passSky,
    passHidden,
    passLasts,
    fly,
    flight,
    flying,
    land,
    view,
    seated,
    idle,
    lamp,
    setLamp,
    snd,
    toggleSound,
    info,
    enter,
    stand,
    leave,
    swap,
    at,
  } = useScene(selection, engine, sound, stage, setStage, hour, sheet, setSheet, now, space, lens, data, mode, together.led)
  const live = useRef({ stage, spot, feeds, lens, mode: ranked, picked })
  live.current = { stage, spot, feeds, lens, mode: ranked, picked }
  useEffect(() => {
    let dead = false
    const sky = initial.current
    import('@/gl/engine')
      .then(async ({ Engine, bytes }) => {
        if (dead || !canvas.current) return
        let e: Engine
        try {
          e = new Engine(canvas.current)
        } catch {
          setNoGl(true)
          setLoaded(true)
          return
        }
        engine.current = e
        e.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
        const window1 = location.hash.length < 2
        await Promise.all([e.load(() => {}, window1), window1 ? null : Promise.race([sky, new Promise((f) => setTimeout(f, 6000))])])
        if (window1) void sky?.then(() => !dead && live.current.feeds.sky?.ovation && e.setData(live.current.feeds.sky))
        if (dead) return
        const L = live.current
        if (L.feeds.sky?.ovation) e.setData(L.feeds.sky)
        e.setMode(L.mode, L.lens)
        if (L.spot) e.focus(L.spot, L.spot.zoom)
        e.intro()
        setLoaded(true)
        get<{ cams: [number, number][] }>('/api/cams')
          .then((d) => !dead && e.globe.setCams(d.cams))
          .catch(() => {})
        void bytes
        if (process.env.NODE_ENV !== 'production') (window as unknown as { __e: Engine }).__e = e
      })
      .catch((err) => {
        console.error(err)
        if (!dead) {
          setNoGl(true)
          setLoaded(true)
        }
      })
    const rs = () => engine.current?.resize()
    addEventListener('resize', rs)
    return () => {
      dead = true
      removeEventListener('resize', rs)
      engine.current?.dispose()
      engine.current = null
      sound.current?.dispose()
      sound.current = null
    }
  }, [load])

  // ---- the globe follows what is chosen
  const wide = spot?.zoom ?? 1
  useEffect(() => {
    if (loaded && spot && stage === 'globe') engine.current?.focus(spot, wide)
  }, [spot?.key, wide, loaded]) // eslint-disable-line
  useEffect(() => {
    engine.current?.setMode(ranked, lens)
  }, [ranked, lens, loaded])
  const perched = front && !aloft && !ambient && loaded && !noGl && stage === 'globe',
    minute = Math.floor(now / 60000)
  useEffect(() => {
    const e = engine.current
    if (!loaded || noGl || ambient || stage !== 'globe' || !e) return
    if (!front || aloft || cast === 'error') {
      setLit(true)
      void e.rise()
    } else if (!cond) {
      if (spot) e.breathe()
    } else {
      stand()
      setLit(true)
    }
  }, [loaded, noGl, ambient, stage, front, aloft, cast, spot?.key, cond, view, minute]) // eslint-disable-line
  const times = MODES[lens].times(feeds, topic)
  const seen = hover ?? moment
  const indexAt = useCallback((t: number | null, ts: number[]) => {
    if (t === null) return ts.length - 1
    let b = 0
    ts.forEach((x, i) => {
      if (Math.abs(x - t) < Math.abs(ts[b] - t)) b = i
    })
    return b
  }, [])
  const show = useCallback((f: number) => {
    const g = engine.current?.globe,
      L = live.current
    if (!g) return
    MODES[L.lens].draw(g, L.feeds, L.spot, f)
  }, [])
  useEffect(() => {
    if (loaded && times?.length && !playing) {
      show(indexAt(seen, times))
      engine.current?.globe?.setSun(seen === null ? timeNow() : seen * 1e3)
    }
  }, [loaded, seen, times, spot?.key, playing, frames, show, indexAt])
  useEffect(() => {
    const h = hour > 0 ? forecast?.hours[hour] : null
    if (loaded && !times && stage === 'globe') engine.current?.globe?.setSun(h ? h.time : timeNow())
  }, [loaded, hour, times, forecast, stage])
  useEffect(() => {
    setMoment(null)
    setHover(null)
    setPlayAt(null)
    setHour(0)
  }, [lens, topic])
  useEffect(() => {
    setHour(0)
  }, [spot?.key])
  useEffect(() => {
    const g = engine.current?.globe
    if (g) g.tShift = (satOpen || sheet) && innerWidth > 1000 ? 0.8 : 0
  }, [sheet, satOpen, loaded])

  // air stations and radar pictures go to the graphics card once
  useEffect(() => {
    const a = feeds.air,
      g = engine.current?.globe
    if (!loaded || !a || !g) return
    const n = a.times.length
    g.setAir(
      a.dots.map((d) => [d[0], d[1]]),
      (i, k) => (k >= n - 1 ? a.dots[i][2] : a.dots[i][4] ? (a.dots[i][4][k] ?? -1) : -1),
    )
    g.airTime(n - 1)
  }, [loaded, feeds.air])
  const radar = useRef(new Map<number, Uint8Array>())
  useEffect(() => {
    const ts = feeds.weather?.radarOk && lens === 'weather' ? feeds.weather.frames : null
    if (!loaded || !ts) return
    let dead = false
    void import('@/gl/engine').then(async ({ bytes }) => {
      const put = async (t: number) => {
        let b = radar.current.get(t)
        if (!b) {
          b = await bytes(`/api/radar/${t}`).catch(() => undefined)
          if (!b) return
          radar.current.set(t, b)
        }
        if (!dead) {
          engine.current?.globe?.setRadar(ts.indexOf(t), ts.length, b)
          setFrames((x) => x + 1)
        }
      }
      await put(ts.at(-1)!)
      bytes('/api/radar/coverage')
        .then((b) => !dead && engine.current?.globe?.setCover(b))
        .catch(() => {})
      const rest = ts.slice(0, -1).reverse()
      while (rest.length && !dead) await Promise.all(rest.splice(0, 2).map(put))
      for (const k of radar.current.keys()) if (!ts.includes(k)) radar.current.delete(k)
    })
    return () => {
      dead = true
    }
  }, [loaded, lens === 'weather', feeds.weather?.frames.at(-1)]) // eslint-disable-line

  // ---- replay
  const replayLasts = lens === 'weather' ? 5200 : 7000
  useEffect(() => {
    if (playAt === null || !times?.length) return
    const n = times.length,
      t0 = performance.now() - Math.max(0, timeNow() - playAt),
      dur = replayLasts,
      slow = matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0,
      last = -1
    const f = (t: number) => {
      const k = Math.min(1, (t - t0) / dur),
        i = k * (n - 1),
        j = Math.floor(i + 1e-6)
      if (!slow) show(i)
      if (j !== last) {
        last = j
        setMoment(times[j])
        if (slow) show(j)
        engine.current?.globe?.setSun(times[j] * 1e3)
      }
      if (k < 1) raf = requestAnimationFrame(f)
      else {
        setPlayAt(null)
        setMoment(null)
      }
    }
    setHover(null)
    raf = requestAnimationFrame(f)
    return () => cancelAnimationFrame(raf)
  }, [playAt, !!times?.length]) // eslint-disable-line
  const [restore, setRestore] = useState<ReturnType<typeof readSky> | null>(null)
  const [journey, setJourney] = useState<Journey | undefined>()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const link = readSky(location.hash),
      mine = readHome()
    setHome(mine)
    if (location.hash.length > 1) setOpened(false)
    else if (mine) link.place = rowOf(mine)
    setJourney(link.journey)
    setLens(link.lens)
    setTopics((q) => ({ ...q, [link.lens]: link.topic }))
    setPicked(link.place)
    setRestore(link)
  }, [])
  useEffect(() => {
    if (!restore) return
    if (lens === restore.lens && topic === restore.topic && picked === restore.place) {
      if (restore.time && onPlace && forecast?.hours.length) {
        const i = indexAt(
          restore.time,
          forecast.hours.map((h) => h.time),
        )
        if (hour !== i) {
          setHour(i)
          return
        }
      } else if (restore.time && !onPlace) setMoment(restore.time / 1000)
      if (!noGl && cast !== 'error' && (restore.view !== 'globe' || (restore.time && onPlace))) {
        if (!loaded || !cond || (restore.time && !forecast)) return
        if (restore.view !== 'globe') void enter(restore.view)
      }
    }
    setRestore(null)
    setReady(true)
  }, [restore, lens, topic, picked, loaded, cond, forecast, hour, cast, noGl])
  const time = playing ? null : moment ? moment * 1000 : hour ? (at?.time ?? null) : null
  useEffect(() => {
    if (!ready || stage === 'going' || playing) return
    // Your own city stays out of the address until you sit down in it
    const hash = front && stage === 'globe' ? withRoom('', together.id) : withRoom(
      writeSky({ journey, lens, topic, place: stage === 'sky' || hour ? spot : picked, view: stage === 'sky' ? view : 'globe', time }),
      together.id,
    ) || '#sky'
    if (location.hash !== hash) history.replaceState(history.state, '', location.pathname + location.search + hash)
  }, [journey, ready, stage, lens, topic, picked, view, hour, time, playing, spot, together.id, front])
  // ---- sharing: a link always names the place, because tomorrow's top answer may be somewhere else
  const shown: SkyLink = { lens, topic, place: spot, view: seated ? view : 'globe', time }
  const link = (room?: string | null) => location.origin + location.pathname + withRoom(writeSky(shown), room)
  /** The city someone follows is often home, so a room is not told about it. */
  const privately = lens === 'air' && topic === 'near' && !picked
  const sky1 = plainSky(writeSky(shown))
  const mine = useMemo<Scene | null>(
    () => (privately ? null : { sky: sky1, seated, play: playAt, pass: flight, radio: tuned }),
    [privately, sky1, seated, playAt, flight, tuned],
  )
  // pointer on the canvas: drag to turn, wheel or pinch to come closer, tap to choose
  const touch = useRef(new Map<number, { x: number; y: number }>()),
    moved = useRef(0)
  const down = (e: React.PointerEvent) => {
    if (!touch.current.size) moved.current = 0
    touch.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    engine.current?.pointer((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1))
    const m = touch.current,
      d = m.get(e.pointerId)
    if (!d) return
    const span = () => {
        const [a, b] = [...m.values()]
        return Math.hypot(a.x - b.x, a.y - b.y)
      },
      was = m.size === 2 ? span() : 0
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    d.x = e.clientX
    d.y = e.clientY
    moved.current += Math.abs(dx) + Math.abs(dy)
    if (m.size === 2) {
      engine.current?.zoomBy(span() / Math.max(1, was))
      return
    }
    engine.current?.drag(dx, dy)
  }
  const up = (e: React.PointerEvent) => {
    const was = touch.current.delete(e.pointerId)
    if (was && !touch.current.size && moved.current < 6) {
      const x = (e.clientX / innerWidth) * 2 - 1,
        y = -((e.clientY / innerHeight) * 2 - 1)
      if (stage === 'sky' && together.me && engine.current?.onLantern(together.me.seat, x, y)) together.glow()
      if (stage !== 'globe' || together.led || perched) return
      const h = engine.current?.globe?.pick(x, y)
      if (h) choose(h.lat, h.lon)
    }
  }

  // ---- the first page
  const elsewhere = useMemo(() => {
    const out: { row: Row; pic: string; what: string }[] = [],
      add = (l: Lens, topic: string, pic: string, what: (r: Row) => string) => {
        const row = rank(l, topic, feeds, null).find((r) => r.live && !out.some((o) => o.row.key === r.key))
        if (row) out.push({ row, pic, what: what(row) })
      }
    add('sky', 'aurora', 'aurora', (r) => `Aurora, ${pct(r.live!.now.aurora)}`)
    add('weather', 'snow', 'snow', () => 'Snowing now')
    add('weather', 'rain', 'rain', () => 'Raining now')
    add('sky', 'stars', 'meteors', () => 'Clearest night')
    add('weather', 'clear', 'clear', () => 'Clear and bright')
    add('sky', 'meteors', 'meteors', () => 'Shooting stars')
    return out
  }, [feeds.sky, feeds.weather]) // eslint-disable-line
  const settle = (h: HomeCity, keep = true) => {
    if (keep) keepHome(h)
    setHome(h)
    setPicked(rowOf(h))
  }
  const locate = () =>
    new Promise<string>((done) => {
      const no = () => done('Your location is not available. Type your city instead.')
      if (!navigator.geolocation) return no()
      navigator.geolocation.getCurrentPosition(
        (p) =>
          void nearestCity(p.coords.latitude, p.coords.longitude).then((h) => {
            settle(h)
            done('')
          }, no),
        no,
        { timeout: 12000, maximumAge: 3600e3 },
      )
    })
  const toFront = () => {
    go('sky')
    setTopics((q) => ({ ...q, sky: FIRST.sky }))
    setJourney(undefined)
    setAloft(false)
    setPicked(home ? rowOf(home) : null)
    setOpened(true)
  }
  const explore = (l: Lens) => {
    go(l)
    setOpened(false)
  }
  useEffect(() => {
    if (front && stage === 'globe') setHour(0)
  }, [front, stage])
  const label = useCallback(
    (p: Row) => (el: HTMLElement | null) => {
      const m = engine.current?.labels
      if (!m) return
      if (el) m.set(p.key, { el, lat: p.lat, lon: p.lon })
      else m.delete(p.key)
    },
    [],
  )
  const pins = useMemo(() => {
    const l = front ? [] : rows.slice(0, 5)
    return spot && !l.some((p) => p.key === spot.key) ? [spot, ...l.slice(0, 4)] : l
  }, [rows, spot, front])
  // closing the sheet hands focus back to whatever opened it
  const opener = useRef<HTMLElement | null>(null),
    openSheet = (e: { currentTarget: HTMLElement }) => {
      if (lens === 'flights' && spot) setPicked(spot)
      opener.current = e.currentTarget
      setSatOpen(false)
      setSheet(true)
    }
  useEffect(() => {
    if (sheet || !opener.current) return
    const o = opener.current
    opener.current = null
    if (o.isConnected && (!document.activeElement || document.activeElement === document.body)) o.focus({ preventScroll: true })
  }, [sheet])
  const go = (l: Lens) => {
    setSatOpen(false)
    setLens(l)
    setPicked(null)
    setSheet(false)
    if (l !== 'flights' && !feeds[l]) void load(l)
  }
  useSharedScene({
    together,
    engine,
    ready,
    loaded,
    noGl,
    stage,
    mine,
    lens,
    topic,
    picked,
    spot,
    hour,
    moment,
    cond,
    forecast,
    times,
    playAt,
    replayLasts,
    passLasts,
    passReady: !!pass && !!passSky,
    flight,
    view,
    setTuned,
    setTopic: (l, t) => setTopics((q) => ({ ...q, [l]: t })),
    setPicked,
    setHour,
    setMoment,
    setPlayAt,
    go,
    cast1: selection.cast1,
    enter,
    leaveSky: leave,
    fly,
    land,
    nearest: indexAt,
  })

  // ---- words
  const sh = data?.shower,
    c = spot?.country,
    g = spot?.grid,
    a = spot?.city,
    det = spot ? (near[spot.key] ?? null) : null,
    sky = stage !== 'globe'
  const probes = useMemo(() => {
    const l = (feeds.internet?.countries ?? []).flatMap((c) => c.signals.filter((s) => s.s === 'atlas'))
    return { of: feeds.internet?.sources.length ?? 0, up: l.reduce((p, s) => p + s.now, 0), all: l.reduce((p, s) => p + s.usual, 0) }
  }, [feeds.internet])
  const digest = useMemo(
    () =>
      Object.fromEntries(
        LENSES.map((l) => {
          const r = rank(l.id, FIRST[l.id], feeds, null)[0]
          return [
            l.id,
            r
              ? l.id === 'radio'
                ? r.name
                : `${r.name}, ${r.value.split(',')[0]}`
              : failed[l.id]
                ? 'Not answering'
                : l.id === 'flights'
                  ? 'Explore airports'
                  : !feeds[l.id]
                    ? 'Checking'
                    : l.id === 'internet'
                      ? 'No drops seen'
                      : 'Quiet right now',
          ]
        }),
      ) as Record<Lens, string>,
    [feeds, failed],
  )
  const lead = front && (picked || !spot) ? 'The sky over' : picked
    ? {
        sky: 'The sky over',
        weather: 'The weather over',
        internet: 'The internet in',
        electricity: 'The power made in',
        flights: 'Aircraft near',
        radio: 'Stations you can tune into in',
        air: 'The air in',
      }[lens]
    : lens === 'air'
      ? topic === 'near'
        ? 'The air in'
        : a && a.change < 0
          ? 'The air is clearing fastest in'
          : 'The air is getting worse fastest in'
      : {
          aurora: 'Tonight the aurora is over',
          stars: 'The clearest night sky is over',
          meteors: sh ? `The ${sh.name} are falling over` : 'Shooting stars over',
          rain: 'Rain is moving over',
          snow: 'It is snowing now in',
          clear: 'Clear skies and good light over',
          observed: rows.filter((r) => r.airport?.count != null).length > 1 ? 'Most aircraft observed near' : 'Aircraft near',
          stations: 'Stations you can tune into now in',
          drops: 'Internet has fallen furthest in',
          clean: 'The cleanest power is made in',
          moving: 'Power is changing fastest in',
        }[topic]
  const facts = front && at && spot ? plainFacts({ ...at, sunAlt: hour > 0 ? at.sunAlt : sunAlt(spot.lat, spot.lon, now || at.time) }, hour > 0 ? at.time : now || at.time, offset) : spot ? MODES[lens].facts({ spot, at, mode, sh, hour, now, offset, det, rows }) : []
  const empty =
    lens === 'air' && topic === 'near' && !follow && !picked
      ? 'Which city do you want to keep an eye on? This page will remember it on this device.'
      : spot
        ? facts.length
          ? null
          : cast === 'error' && onPlace
            ? 'The forecast for this spot did not load. Pick another, or try again in a minute.'
            : onPlace
              ? 'Reading the sky there.'
              : lens === 'internet'
                ? 'Nobody is measuring this country closely enough to compare it with its usual level.'
                : lens === 'electricity'
                  ? 'This country does not publish an open live feed of its power mix.'
                  : det
                    ? 'No open station within 40 km. The line below is a model, not a measurement.'
                    : 'Collecting the stations.'
        : failed[lens]
          ? 'It tries again every ten minutes. You can also reload.'
          : !feeds[lens]
            ? null
            : lens === 'internet'
              ? feeds.internet!.missing.length > 2
                ? feeds.internet!.sources.length
                  ? `Only ${probes.of} of six sources ${probes.of === 1 ? 'is' : 'are'} answering right now, so a drop could be missed. ${probes.up.toLocaleString('en')} of ${probes.all.toLocaleString('en')} test devices in ${feeds.internet!.countries.length} countries are online. Tap any country to look closer.`
                  : 'None of the six sources is answering right now. The page keeps asking.'
                : 'Every country we can check is close to its usual level. Tap any country to look closer.'
              : topic === 'near'
                ? `No open stations within 200 km of ${follow?.name}.`
                : 'Nothing stands out right now. Tap the globe to look anywhere.'
  const none =
    failed[lens] || (lens === 'internet' && feeds.internet && !feeds.internet.sources.length)
      ? ['These readings are', 'not answering']
      : !feeds[lens]
        ? ['Reading the planet for', LENSES.find((l) => l.id === lens)!.label.toLowerCase()]
        : lens === 'internet'
          ? ['The internet is', 'holding steady']
          : topic === 'near'
            ? ['The air near', follow ? follow.name : 'your city']
            : ['Right now it is', 'quiet']
  const speed = info?.meteorSpeedup ?? 1
  // The doors show the weather that is really there, not the weather being browsed
  const pic = !cond
    ? mode === 'stars'
      ? 'meteors'
      : mode
    : cond.sunAlt > -3 && cond.rain < 0.05 && cond.snow < 0.02
      ? 'clear'
      : cond.snow > 0.02
        ? 'snow'
        : cond.rain > 0.05
          ? 'rain'
          : cond.aurora > 3 && cond.cloud < 0.8 && cond.sunAlt < -7
            ? 'aurora'
            : 'meteors'
  const near1 = spot ? cams[spot.key] : undefined,
    cam = near1?.find((q) => !dud.has(q.id)),
    rest = fit(rows.filter((r) => r.key !== spot?.key))

  // ---- the chart that is also a clock
  const play = () => {
    if (playing) {
      setPlayAt(null)
      setMoment(null)
    } else setPlayAt(Math.round(timeNow()))
  }
  const clockFor = (v: (unknown | null)[], ts: number[]) => {
    const i0 = firstOf(v),
      i1 = lastOf(v),
      t = ts.slice(i0, i1 + 1)
    return {
      i0,
      t,
      at: Math.min(t.length - 1, indexAt(seen, t)),
      on: {
        onAt: (i: number) => {
          setPlayAt(null)
          setMoment(i === t.length - 1 ? null : t[i])
        },
        onHover: (i: number | null) => {
          if (!playing) setHover(i === null ? null : t[i])
        },
        playing,
        onPlay: play,
      },
    }
  }
  let chart: React.ReactNode = null,
    mixAt = 0
  if (c && feeds.internet) {
    const k = clockFor(c.h, feeds.internet.times),
      v = c.h.slice(k.i0, k.i0 + k.t.length),
      q = v[k.at]
    if (v.filter((x) => x !== null).length > 2)
      chart = (
        <Clock
          times={k.t}
          at={k.at}
          {...k.on}
          label={`Connectivity in ${c.name} over the last day`}
          say={(i) => (v[i] === null ? 'no reading' : `${Math.round(v[i]! * 100)}% of usual`)}
          read={
            <p>
              {q == null ? (
                'No reading at this time.'
              ) : (
                <>
                  <b>{Math.round(q * 100)}%</b> of the usual level, averaged over {c.of} {c.of === 1 ? 'source' : 'sources'}
                </>
              )}
            </p>
          }
        >
          {(x, w, h) => <UsualPlot v={v} at={k.at} x={x} w={w} h={h} />}
        </Clock>
      )
  }
  if (g && feeds.electricity && g.h.some((x) => x !== null)) {
    const k = clockFor(g.h, feeds.electricity.times),
      v = g.h.slice(k.i0, k.i0 + k.t.length),
      mx = g.mix.slice(k.i0, k.i0 + k.t.length),
      m = mx[k.at],
      tot = m?.reduce((p, q) => p + q, 0) || 1
    mixAt = k.i0 + k.at
    chart = (
      <Clock
        times={k.t}
        at={k.at}
        {...k.on}
        h={170}
        label={`Power mix in ${g.name} over the last day`}
        say={(i) => (v[i] === null ? 'no reading' : `${v[i]} grams per kWh`)}
        read={
          <>
            <p>
              {v[k.at] === null ? (
                'No full reading this hour.'
              ) : (
                <>
                  <b>{v[k.at]} g</b> of CO₂ per kWh
                </>
              )}
            </p>
            {m && (
              <ul className="legend">
                {FUELS.map((f, i) => ({ f, s: m[i] / tot }))
                  .filter((z) => z.s > 0.008)
                  .sort((p, q) => q.s - p.s)
                  .map(({ f, s }) => (
                    <li key={f}>
                      <i style={{ background: FUEL[f].hex }} />
                      {FUEL[f].name} <b>{s < 0.01 ? 'under 1%' : pct(s * 100)}</b>
                    </li>
                  ))}
              </ul>
            )}
          </>
        }
      >
        {(x, _, h) => <MixPlot mix={mx} at={k.at} x={x} h={h} />}
      </Clock>
    )
  }
  if (lens === 'air' && spot && feeds.air) {
    const has = a?.h ?? (det?.measuredN ? det.measured : null),
      base = has ?? det?.model
    if (base && base.filter((x) => x !== null).length > 2) {
      const k = clockFor(has ?? feeds.air.times, feeds.air.times),
        v = (has ?? feeds.air.times.map(() => null)).slice(k.i0, k.i0 + k.t.length),
        md = det?.model?.slice(k.i0, k.i0 + k.t.length) ?? null,
        q = has ? v[k.at] : md?.[k.at]
      chart = (
        <Clock
          times={k.t}
          at={k.at}
          {...k.on}
          label={`Fine dust in ${spot.name} over the last day`}
          say={(i) => {
            const z = has ? v[i] : md?.[i]
            return z == null ? 'no reading' : `${Math.round(z)} micrograms`
          }}
          read={
            <>
              <p>
                {q == null ? (
                  'No reading at this time.'
                ) : has ? (
                  <>
                    <b>{Math.round(q)} µg/m³</b> measured{md?.[k.at] != null ? `, ${Math.round(md[k.at]!)} in the model` : ''}
                  </>
                ) : a && k.at === k.t.length - 1 ? (
                  <>
                    <b>{Math.round(a.now)} µg/m³</b> measured, {Math.round(q)} in the model
                  </>
                ) : (
                  <>
                    <b>{Math.round(q)} µg/m³</b> in the model
                  </>
                )}
              </p>
              {!has && a && (
                <p className="fine">
                  These stations publish only the last hour and the daily average. The dotted line is the Copernicus model.
                </p>
              )}
            </>
          }
        >
          {(x, w, h) => (
            <DustPlot v={v} model={md} mean={a?.avg ?? null} last={has ? null : (a?.now ?? null)} at={k.at} x={x} w={w} h={h} />
          )}
        </Clock>
      )
    }
  }
  let strip: React.ReactNode = null
  if (lens === 'weather' && topic !== 'clear' && spot && times?.length) {
    const v = (frames && engine.current?.globe?.radarOver(spot.lat, spot.lon)) || times.map(() => null),
      i = indexAt(seen, times),
      on = v.findIndex((x) => (x ?? 0) >= 50),
      wet = (v.at(-1) ?? 0) >= 50
    let from = v.length - 1
    while (from > 0 && (v[from - 1] ?? 0) >= 50) from--
    strip = (
      <Clock
        times={times}
        at={i}
        onAt={(q) => {
          setPlayAt(null)
          setMoment(q === times.length - 1 ? null : times[q])
        }}
        onHover={(q) => {
          if (!playing) setHover(q === null ? null : times[q])
        }}
        playing={playing}
        onPlay={play}
        h={64}
        inset={12}
        replay="Replay the radar"
        label={`Radar over ${spot.name}, last two hours`}
        say={(q) => ((v[q] ?? 0) >= 50 ? 'falling' : 'dry')}
        read={
          <p>
            {v.every((x) => x === null) ? (
              'Loading the radar.'
            ) : wet ? (
              from > 0 ? (
                <>
                  It reached {spot.name} at about <b>{here(times[from] * 1e3)}</b>
                </>
              ) : (
                'It has been falling here for over two hours'
              )
            ) : on >= 0 ? (
              'It has passed over'
            ) : (
              'Radar shows nothing over this spot in the last two hours'
            )}
          </p>
        }
      >
        {(x, w, h) => <BarsPlot v={v} at={i} x={x} w={w} h={h} />}
      </Clock>
    )
  } else if (onPlace && spot && stage === 'globe' && loaded && (forecast || cast === 'error'))
    strip = (
      <Night
        hours={forecast?.hours ?? null}
        failed={cast === 'error'}
        offset={offset}
        mode={mode}
        value={hour}
        onChange={setHour}
        now={now}
        score={hourScore}
      />
    )

  const screens = {
    Home: {
      satOpen,
      setSatOpen,
      rows,
      journey,
      setJourney,
      ambient,
      setAmbient,
      sky,
      choose,
      lens,
      topic,
      setTopics,
      setPicked,
      spot,
      none,
      lead,
      facts,
      empty,
      picked,
      follow,
      setFollow,
      onPlace,
      cond,
      loaded,
      noGl,
      enter,
      pic,
      cam,
      openSheet,
      setDud,
      now,
      chart,
      sheet,
      rest,
      go,
      digest,
      space,
      strip,
      together,
      link,
      mine,
      toFront,
    },
    Landing: {
      sky,
      spot: ready ? spot : null,
      home,
      atHome: !!home && spot?.key === rowOf(home).key,
      lead: ready ? lead : 'The sky over',
      facts: ready ? facts : [],
      failed: cast === 'error',
      cond,
      loaded,
      noGl,
      pic,
      cam,
      offset,
      pass,
      passHidden,
      elsewhere,
      engine,
      satOpen,
      stage,
      setSatOpen,
      openSheet,
      choose,
      setPicked,
      settle,
      locate,
      enter,
      explore,
      digest,
      together,
      mine,
      link,
      leaveOn: () => {
        setSatOpen(false)
        setAloft(false)
        engine.current?.away()
        setJourney('best')
        setAmbient(true)
        void document.documentElement.requestFullscreen?.().catch(() => {})
      },
      ended: () => setJourney(undefined),
      goHome: () => home && setPicked(rowOf(home)),
      view,
      swap,
      perched,
      lit: lit || noGl,
      up: aloft,
      setUp: (v: boolean) => {
        setSatOpen(false)
        setAloft(v)
      },
    },
    Seat: {
      front,
      idle,
      sky,
      spot,
      stage,
      leave,
      cam,
      sheet,
      setSheet,
      openSheet,
      lamp,
      setLamp,
      snd,
      toggleSound,
      view,
      swap,
      flying,
      pass,
      passHidden,
      at,
      facts,
      info,
      mode,
      speed,
      rate,
      hour,
      meas,
      passSky,
      land,
      fly,
      offset,
      forecast,
      cast,
      setHour,
      now,
      together,
      link,
      mine,
    },
  }
  return { front, together, link, privately, tuned, setTuned, screens, sound, canvas, engine, down, move, up, touch, pins, label, near1, net, det, mixAt, feeds }
}
export type Screens = ReturnType<typeof useWindow>['screens']
export function App({ first }: { first: SkyPayload | null }) {
  const { front, together, link, privately, tuned, setTuned, screens, sound, canvas, engine, down, move, up, touch, pins, label, near1, net, det, mixAt, feeds } = useWindow(first)
  const { satOpen, setSatOpen, ambient, setAmbient, journey, loaded, noGl, lens, topic, lead, setPicked, space } = screens.Home
  const { stage, spot, sheet, setSheet, mode, view, at, rate, pass, offset, forecast, meas, facts } = screens.Seat

  return (
    <RadioPlayer
      engine={engine}
      sound={sound}
      quiet={ambient}
      inside={stage !== 'globe'}
      tuned={tuned}
      setTuned={setTuned}
      together={together.inside}
      led={together.led}
    >
      <main
        className={`app ${ambient ? 'ambient' : ''} ${loaded ? 'is-loaded' : ''} stage-${stage} ${screens.Seat.idle ? 'is-idle' : ''} ${noGl ? 'no-gl' : ''} ${front && !screens.Landing.lit ? 'is-dark' : ''} ${screens.Landing.perched ? 'is-perched' : ''} ${sheet ? 'has-sheet' : ''}`}
        data-lens={lens}
        data-mode={mode}
        data-view={view}
      >
        {ambient && journey && (
          <Ambient
            kind={journey}
            engine={engine}
            data={feeds.sky}
            now={screens.Seat.now}
            exit={() => {
              engine.current?.setMode(front ? 'aurora' : mode, lens)
              setAmbient(false)
              if (front) screens.Landing.ended()
            }}
          />
        )}
        <a className="skip" href="#choose">
          Skip to the answer
        </a>
        {stage === 'sky' && spot && !screens.Seat.hour && !screens.Seat.flying && !ambient && (
          <NearbyPlanes elevation={forecast?.elevation} key={`planes-${spot.key}`} spot={spot} engine={engine} />
        )}
        {stage === 'sky' && view === 'window' && spot && near1 && screens.Seat.hour === 0 && !screens.Seat.flying && (
          <RealWindow key={`window-${spot.key}`} spot={spot} engine={engine} cams={near1} now={screens.Seat.now} />
        )}
        <canvas
          ref={canvas}
          className="sky"
          aria-hidden="true"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={(e) => touch.current.delete(e.pointerId)}
          onWheel={(e) => engine.current?.zoomBy(Math.exp(-e.deltaY * 0.0016))}
        />

        <div className="pins" aria-hidden="true">
          {loaded &&
            !noGl &&
            pins.map((p) => (
              <div key={p.key} ref={label(p)} className={`pin ${p.key === spot?.key ? 'on' : ''}`}>
                <button tabIndex={-1} disabled={together.led} onClick={() => setPicked(p)}>
                  <i />
                  <span>{p.name}</span>
                </button>
              </div>
            ))}
        </div>

        {spot &&
          !ambient &&
          ((satOpen && !sheet && stage === 'globe') ||
            (stage === 'sky' && view === 'garden' && !screens.Seat.hour && !screens.Seat.flying)) && (
            <SatellitePanel
              key={spot.key}
              engine={engine}
              spot={spot}
              open={satOpen && stage === 'globe'}
              close={() => setSatOpen(false)}
            />
          )}
        {front ? <Landing {...screens.Landing} sky={ambient || screens.Landing.sky} /> : <Home {...screens.Home} sky={ambient || screens.Home.sky} />}
        {sheet && spot && (
          <Evidence
            body={MODES[lens].evidence}
            lens={lens}
            topic={topic}
            row={spot}
            feeds={feeds}
            cond={at}
            rate={rate}
            cams={near1 ?? null}
            net={net[spot.key] ?? null}
            air={det}
            space={space}
            measured={meas[spot.key] ?? null}
            pass={pass}
            offset={offset}
            wx={forecast}
            at={mixAt}
            onClose={() => setSheet(false)}
          />
        )}
        <Seat {...screens.Seat} />
        {!ambient && <RoomBar t={together} link={() => link(together.id)} privately={privately} />}
        <p className="sr" role="status">
          {stage === 'sky' && spot && at
            ? `Watching ${spot.name} from the ${view}. ${pct(at.cloud * 100)} cloud.`
            : spot
              ? `${lead} ${spot.name}. ${facts.join(', ')}`
              : ''}
        </p>
      </main>
    </RadioPlayer>
  )
}
