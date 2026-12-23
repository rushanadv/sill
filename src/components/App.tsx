'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Engine, EngineInfo } from '@/gl/engine'
import { Ambience } from '@/audio/ambience'
import { altAz, moonLit, moonEq, sunAlt } from '@/lib/astro'
import { FUEL, LENSES, bareRow, cityRow, countryRow, gridRow, isPlaceLens, paintNet, paintPower, placeRow, rank, regionOf, regions, type Feeds, type Follow, type Row } from '@/lib/lenses'
import { nextPass, stationAt } from '@/lib/station'
import { FUELS, type AirDetail, type Cam, type InternetDetail, type Lens, type Measured, type SpacePayload } from '@/lib/live/types'
import { PLACES, kmBetween } from '@/lib/places'
import type { Conditions, Mode, Place, PlaceForecast, ShowerNow, SkyPayload, View } from '@/lib/types'
import { ago, clock, cloudWord, coords, deg, here, hourScore, light, pct, reading, signed } from '@/lib/words'
import { BarsPlot, Clock, DustPlot, MixPlot, UsualPlot } from './Charts'
import { Evidence } from './Evidence'
import { Night } from './Night'
import { Search } from './Search'

const rateAt = (sh: ShowerNow | null, p: { lat: number; lon: number }, c: Conditions) => {
  const dark = Math.min(1, Math.max(0, (-7 - c.sunAlt) / 9)), m = moonEq(c.time), mAlt = altAz(m.ra, m.dec, p.lat, p.lon, c.time).alt
  const r = 7 + (sh ? sh.zhr * Math.max(0, Math.sin((altAz(sh.ra, sh.dec, p.lat, p.lon, c.time).alt * Math.PI) / 180)) : 0)
  return r * dark * (1 - 0.6 * moonLit(c.time) * Math.min(1, Math.max(0, (mAlt + 2) / 27))) * (1 - c.cloud)
}
const moonWord = (p: { lat: number; lon: number }, c: Conditions) => {
  if (c.sunAlt > -10) return 'not dark yet'
  const m = moonEq(c.time), up = altAz(m.ra, m.dec, p.lat, p.lon, c.time).alt > 0, lit = moonLit(c.time)
  return !up || lit < 0.04 ? 'no moonlight' : `moon is up, ${pct(lit * 100)} full`
}
/** As many names as the line holds, none of them cut short. */
const fit = (l: Row[]) => { const o: Row[] = []; let n = 0; for (const r of l) { n += Math.max(r.name.length * 1.1, r.value.length) + 4; if (o.length >= 5 || n > 76) break; o.push(r) } return o }
const FIRST: Record<Lens, string> = { sky: 'aurora', weather: 'rain', internet: 'drops', electricity: 'clean', air: 'change' }
const URLS: Record<Lens, string> = { sky: '/api/sky', weather: '/api/weather', internet: '/api/internet', electricity: '/api/electricity', air: '/api/air' }
const ORDER: Lens[] = ['sky', 'weather', 'electricity', 'air', 'internet']
const lastOf = (v: (unknown | null)[]) => { let i = v.length - 1; while (i > 0 && v[i] === null) i--; return i }
const firstOf = (v: (unknown | null)[]) => Math.max(0, v.findIndex((x) => x !== null))
const get = <T,>(u: string): Promise<T> => fetch(u).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() })

export function App({ first }: { first: SkyPayload | null }) {
  const canvas = useRef<HTMLCanvasElement>(null), engine = useRef<Engine | null>(null), sound = useRef<Ambience | null>(null)
  const [feeds, setFeeds] = useState<Feeds>({ sky: first, weather: null, internet: null, electricity: null, air: null })
  const [failed, setFailed] = useState<Partial<Record<Lens, boolean>>>({})
  const [noGl, setNoGl] = useState(false), [loaded, setLoaded] = useState(false)
  const [lens, setLens] = useState<Lens>('sky'), [topics, setTopics] = useState(FIRST)
  const [picked, setPicked] = useState<Row | null>(null), [follow, setFollow] = useState<Follow | null>(null)
  const [fc, setFc] = useState<Record<string, PlaceForecast | 'error'>>({}), [cams, setCams] = useState<Record<string, Cam[]>>({})
  const [space, setSpace] = useState<SpacePayload | null>(null), [meas, setMeas] = useState<Record<string, Measured | null>>({}), [flying, setFlying] = useState(false)
  const [dud, setDud] = useState<Set<string>>(new Set())
  const [net, setNet] = useState<Record<string, InternetDetail>>({}), [near, setNear] = useState<Record<string, AirDetail>>({})
  const [stage, setStage] = useState<'globe' | 'going' | 'sky'>('globe'), [view, setView] = useState<View>('garden')
  const [lamp, setLamp] = useState(true), [snd, setSnd] = useState(true), [info, setInfo] = useState<EngineInfo | null>(null)
  const [hour, setHour] = useState(0), [idle, setIdle] = useState(false), [sheet, setSheet] = useState(false), [now, setNow] = useState(first?.updated ?? 0)
  /** The moment being looked at, in unix seconds. Null means the latest reading. */
  const [moment, setMoment] = useState<number | null>(null), [hover, setHover] = useState<number | null>(null), [playing, setPlaying] = useState(false), [frames, setFrames] = useState(0)
  const topic = topics[lens], mode = (isPlaceLens(lens) ? topic : 'aurora') as Mode, onPlace = isPlaceLens(lens), data = feeds.sky

  const rows = useMemo(() => rank(lens, topic, feeds, follow), [lens, topic, feeds, follow])
  const byId = useMemo(() => new Map([...(data?.places ?? []), ...(lens === 'weather' ? feeds.weather?.places ?? [] : [])].map((p) => [p.id, p])), [data, feeds.weather, lens])
  const spot = useMemo<Row | null>(() => {
    if (!picked) return rows[0] ?? null
    const k = picked.key
    if (onPlace) { const p = byId.get(k); return p ? { ...placeRow(p, p, mode), zoom: picked.zoom } : picked }
    if (lens === 'internet') { const c = feeds.internet?.countries.find((x) => x.code === k); return c ? countryRow(c) : picked }
    if (lens === 'electricity') { const g = feeds.electricity?.grids.find((x) => x.code === k); return g ? gridRow(g, topic === 'moving') : picked }
    const c = feeds.air?.cities.find((x) => x.id === k); return c ? cityRow(c) : picked
  }, [picked, rows, byId, feeds, lens, topic, mode, onPlace])
  const live = useRef({ stage, spot, feeds, lens, mode, picked }); live.current = { stage, spot, feeds, lens, mode, picked }

  const cast = spot ? fc[spot.key] : undefined, forecast = cast && cast !== 'error' ? cast : null
  const cond: Conditions | null = onPlace ? spot?.live?.now ?? forecast?.hours[0] ?? null : null
  const offset = spot?.live?.utcOffset ?? forecast?.utcOffset ?? 0, rate = spot && cond ? rateAt(data?.shower ?? null, spot, cond) : 0

  // ---- feeds
  const load = useCallback((l: Lens): Promise<void> => get<Feeds[Lens]>(URLS[l]).then((d) => {
    setFeeds((f) => ({ ...f, [l]: d })); setFailed((f) => ({ ...f, [l]: l === 'sky' ? !(d as SkyPayload).weatherOk : false }))
    if (l === 'sky') engine.current?.setData(d as SkyPayload)
  }).catch(() => setFailed((f) => ({ ...f, [l]: true }))), [])

  // boot
  useEffect(() => {
    let dead = false
    setNow(Date.now())
    const far = () => get<SpacePayload>('/api/space').then((d) => !dead && setSpace(d)).catch(() => {})
    void far()
    const tick = setInterval(() => setNow(Date.now()), 20000), sky = load('sky')
    const want = location.hash.slice(1) as Lens
    if (LENSES.some((l) => l.id === want)) setLens(want)
    try { const f = JSON.parse(localStorage.getItem('follow') ?? 'null'); if (f?.name) setFollow(f) } catch {}
    // The other four answers load quietly after the first, one at a time
    void sky.then(async () => { for (const l of [...ORDER].sort((a, b) => Number(b === want) - Number(a === want))) { if (dead) return; if (l !== 'sky') await load(l) } })
    const poll = setInterval(async () => { if (live.current.stage !== 'globe' || document.hidden) return; void far(); for (const l of ORDER) { if (dead) return; await load(l) } }, 600000)
    import('@/gl/engine').then(async ({ Engine, bytes }) => {
      if (dead || !canvas.current) return
      let e: Engine
      try { e = new Engine(canvas.current) } catch { setNoGl(true); setLoaded(true); return }
      engine.current = e
      e.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      await Promise.all([e.load(() => {}), Promise.race([sky, new Promise((f) => setTimeout(f, 6000))])])
      if (dead) return
      const L = live.current
      if (L.feeds.sky?.ovation) e.setData(L.feeds.sky)
      e.setMode(L.mode, L.lens)
      if (L.spot) e.focus(L.spot, L.spot.zoom)
      e.intro(); setLoaded(true)
      get<{ cams: [number, number][] }>('/api/cams').then((d) => !dead && e.globe.setCams(d.cams)).catch(() => {})
      void bytes
      if (process.env.NODE_ENV !== 'production') (window as unknown as { __e: Engine }).__e = e
    }).catch((err) => { console.error(err); if (!dead) { setNoGl(true); setLoaded(true) } })
    const rs = () => engine.current?.resize()
    addEventListener('resize', rs)
    return () => { dead = true; clearInterval(tick); clearInterval(poll); removeEventListener('resize', rs); engine.current?.dispose(); engine.current = null; sound.current?.dispose(); sound.current = null }
  }, [load])
  // An answer that is still filling in is asked for again
  const partial = feeds[lens] && 'partial' in feeds[lens]! && (feeds[lens] as { partial: boolean }).partial
  useEffect(() => { if (!partial) return; const t = setTimeout(() => void load(lens), 12000); return () => clearTimeout(t) }, [partial, feeds, lens, load])

  // ---- the globe follows what is chosen
  const wide = spot?.zoom ?? 1
  useEffect(() => { if (loaded && spot && stage === 'globe') engine.current?.focus(spot, wide) }, [spot?.key, wide, loaded]) // eslint-disable-line
  useEffect(() => { engine.current?.setMode(mode, lens) }, [mode, lens, loaded])
  const times = lens === 'weather' && topic !== 'clear' ? feeds.weather?.frames : lens === 'internet' ? feeds.internet?.times : lens === 'electricity' ? feeds.electricity?.times : lens === 'air' ? feeds.air?.times : undefined
  const seen = hover ?? moment
  const indexAt = useCallback((t: number | null, ts: number[]) => { if (t === null) return ts.length - 1; let b = 0; ts.forEach((x, i) => { if (Math.abs(x - t) < Math.abs(ts[b] - t)) b = i }); return b }, [])
  const show = useCallback((f: number) => {
    const g = engine.current?.globe, L = live.current
    if (!g) return
    if (L.lens === 'weather') g.radarTime(f)
    else if (L.lens === 'air') g.airTime(f)
    else if (L.lens === 'internet' && L.feeds.internet) g.paint(paintNet(L.feeds.internet, Math.floor(f)), L.spot ? regionOf.get(L.spot.key)?.id ?? 0 : 0)
    else if (L.lens === 'electricity' && L.feeds.electricity) g.paint(paintPower(L.feeds.electricity, Math.floor(f)), L.spot ? regionOf.get(L.spot.key)?.id ?? 0 : 0)
  }, [])
  useEffect(() => { if (loaded && times?.length && !playing) { show(indexAt(seen, times)); engine.current?.globe?.setSun(seen === null ? Date.now() : seen * 1e3) } }, [loaded, seen, times, spot?.key, playing, frames, show, indexAt])
  useEffect(() => { const h = hour > 0 ? forecast?.hours[hour] : null; if (loaded && !times && stage === 'globe') engine.current?.globe?.setSun(h ? h.time : Date.now()) }, [loaded, hour, times, forecast, stage])
  useEffect(() => { setMoment(null); setHover(null); setPlaying(false); setHour(0) }, [lens, topic])
  useEffect(() => { setHour(0) }, [spot?.key])
  useEffect(() => { const g = engine.current?.globe; if (g) g.tShift = sheet && innerWidth > 1000 ? 0.8 : 0 }, [sheet, loaded])

  // air stations and radar pictures go to the graphics card once
  useEffect(() => { const a = feeds.air, g = engine.current?.globe; if (!loaded || !a || !g) return; const n = a.times.length; g.setAir(a.dots.map((d) => [d[0], d[1]]), (i, k) => (k >= n - 1 ? a.dots[i][2] : a.dots[i][4] ? a.dots[i][4][k] ?? -1 : -1)); g.airTime(n - 1) }, [loaded, feeds.air])
  const radar = useRef(new Map<number, Uint8Array>())
  useEffect(() => {
    const ts = feeds.weather?.radarOk && lens === 'weather' ? feeds.weather.frames : null
    if (!loaded || !ts) return
    let dead = false
    void import('@/gl/engine').then(async ({ bytes }) => {
      const put = async (t: number) => { let b = radar.current.get(t); if (!b) { b = await bytes(`/api/radar/${t}`).catch(() => undefined); if (!b) return; radar.current.set(t, b) } if (!dead) { engine.current?.globe?.setRadar(ts.indexOf(t), ts.length, b); setFrames((x) => x + 1) } }
      await put(ts.at(-1)!)
      bytes('/api/radar/coverage').then((b) => !dead && engine.current?.globe?.setCover(b)).catch(() => {})
      const rest = ts.slice(0, -1).reverse(); while (rest.length && !dead) await Promise.all(rest.splice(0, 2).map(put))
      for (const k of radar.current.keys()) if (!ts.includes(k)) radar.current.delete(k)
    })
    return () => { dead = true }
  }, [loaded, lens === 'weather', feeds.weather?.frames.at(-1)]) // eslint-disable-line

  // ---- details for the chosen place
  const cast1 = useCallback((s: { key: string; lat: number; lon: number }) => { setFc((f) => { if (f[s.key] && f[s.key] !== 'error') return f; get<PlaceForecast>(`/api/place?lat=${s.lat}&lon=${s.lon}`).then((d) => setFc((q) => ({ ...q, [s.key]: d }))).catch(() => setFc((q) => ({ ...q, [s.key]: 'error' }))); return f }) }, [])
  useEffect(() => {
    if (!spot || !loaded) return
    const k = spot.key, q = `lat=${spot.lat}&lon=${spot.lon}`
    // Passing over a place quickly should not ask anyone anything
    const t = setTimeout(() => {
      if (onPlace) { if (!(k in meas)) get<{ measured: Measured | null }>(`/api/measured?${q}`).then((d) => setMeas((m) => ({ ...m, [k]: d.measured }))).catch(() => {}); if (lens === 'sky' || !spot.live) cast1(spot); if (!cams[k]) get<{ cams: Cam[] }>(`/api/cams?${q}`).then((d) => setCams((c) => ({ ...c, [k]: d.cams }))).catch(() => setCams((c) => ({ ...c, [k]: [] }))) }
      else if (lens === 'electricity') cast1(spot)
      else if (lens === 'internet' && spot.country && !net[k]) get<InternetDetail>(`/api/internet/${k}`).then((d) => setNet((c) => ({ ...c, [k]: d }))).catch(() => {})
      else if (lens === 'air' && !near[k]) get<AirDetail>(`/api/air/near?${q}${spot.city ? `&id=${k}` : ''}`).then((d) => setNear((c) => ({ ...c, [k]: d }))).catch(() => {})
    }, 350)
    return () => clearTimeout(t)
  }, [spot?.key, lens, loaded]) // eslint-disable-line

  const choose = useCallback((lat: number, lon: number, name?: string, country?: string) => {
    if (lens === 'internet' || lens === 'electricity') {
      const id = engine.current?.globe?.regionAt(lat, lon) ?? 0, r = regions[id - 1]
      if (!r) return
      const usa = lens === 'internet' && r.code.startsWith('US-') ? regionOf.get('US')! : r
      if (!usa.code.startsWith('-')) setPicked(bareRow(usa))
      return
    }
    if (lens === 'air') {
      if (topic === 'near' && name) { const f = { name, lat, lon }; setFollow(f); setPicked(null); try { localStorage.setItem('follow', JSON.stringify(f)) } catch {} return }
      let best: Row | null = null, km = 120
      for (const c of feeds.air?.cities ?? []) { const d = kmBetween(lat, lon, c.lat, c.lon); if (d < km) { km = d; best = cityRow(c) } }
      setPicked(best && (!name || km < 25) ? best : { key: `at-${lat.toFixed(2)}-${lon.toFixed(2)}`, name: name ?? coords(lat, lon), sub: country ?? '', lat, lon, value: '', zoom: 1.9 })
      return
    }
    let nearP = PLACES[0], km = 1e9
    for (const p of PLACES) { const d = kmBetween(lat, lon, p.lat, p.lon); if (d < km) { km = d; nearP = p } }
    if (!name && km < 90) { setPicked({ ...placeRow(nearP), zoom: 1.2 }); return }
    const L = Math.abs(lat)
    const p: Place = { id: `at-${lat.toFixed(2)}-${lon.toFixed(2)}`, name: name ?? coords(lat, lon), country: country || (name && regions[(engine.current?.globe?.regionAt(lat, lon) ?? 0) - 1]?.name) || `${Math.round(km)} km from ${nearP.name}`, lat, lon, relief: km < 250 ? nearP.relief : 0.35, flora: km < 600 ? nearP.flora : L > 48 ? 'conifer' : L < 22 ? 'palm' : 'broadleaf' }
    setPicked({ ...placeRow(p), zoom: 1.2 })
  }, [lens, topic, feeds.air])

  // ---- replay
  useEffect(() => {
    if (!playing || !times?.length) return
    const n = times.length, t0 = performance.now(), dur = lens === 'weather' ? 5200 : 7000, slow = matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = -1
    const f = (t: number) => { const k = Math.min(1, (t - t0) / dur), i = k * (n - 1), j = Math.floor(i + 1e-6); if (!slow) show(i); if (j !== last) { last = j; setMoment(times[j]); if (slow) show(j); engine.current?.globe?.setSun(times[j] * 1e3) } if (k < 1) raf = requestAnimationFrame(f); else { setPlaying(false); setMoment(null) } }
    setHover(null); raf = requestAnimationFrame(f)
    return () => cancelAnimationFrame(raf)
  }, [playing]) // eslint-disable-line

  // ---- the Space Station, when it can be seen from here
  const minute = Math.floor((now || 0) / 300e3), iss = space?.iss ?? null
  const pass = useMemo(() => (iss && spot && onPlace && lens === 'sky' && minute ? nextPass(iss, spot.lat, spot.lon, minute * 300e3) : null), [iss, spot?.key, onPlace, lens, minute]) // eslint-disable-line
  const passSky = pass && forecast ? forecast.hours.reduce((a, b) => (Math.abs(b.time - pass.peak) < Math.abs(a.time - pass.peak) ? b : a)) : null, passHidden = !!passSky && passSky.cloud > 0.75
  const follow1 = useCallback((t = Date.now(), r = 1) => engine.current?.setCraft(iss && spot ? (ms) => stationAt(iss, spot.lat, spot.lon, ms) : null, t, r), [iss, spot?.key]) // eslint-disable-line
  const fly = () => {
    if (!pass || !passSky || !spot) return
    const t0 = Math.max(pass.start - 15e3, 0), r = 8
    engine.current?.setConditions({ ...passSky, time: pass.peak, sunAlt: sunAlt(spot.lat, spot.lon, pass.peak) }, rateAt(data?.shower ?? null, spot, passSky))
    setSheet(false); setFlying(true); engine.current?.lookTo(pass); follow1(t0, r)
  }
  useEffect(() => { if (!flying || !pass) return; const t = setTimeout(() => setFlying(false), (pass.end - pass.start) / 8 + 6000); return () => clearTimeout(t) }, [flying]) // eslint-disable-line

  // ---- garden and window
  const enter = async (v: View) => {
    const e = engine.current
    if (!e || !spot?.place || !cond || stage !== 'globe') return
    const c = hour > 0 && forecast ? forecast.hours[hour] : cond, t = hour > 0 ? c.time : Date.now()
    setStage('going'); setView(v); setIdle(false); setSheet(false); cast1(spot)
    if (snd) { sound.current ??= new Ambience(); sound.current.set(c, v, lamp); sound.current.start() }
    const i = await e.enter({ place: spot.place, now: { ...c, sunAlt: sunAlt(spot.lat, spot.lon, t) }, time: t, mode, view: v, shower: data?.shower ?? null, meteorRate: rateAt(data?.shower ?? null, spot, c) })
    setInfo(i); setStage('sky')
  }
  const leave = useCallback(async () => {
    if (live.current.stage !== 'sky') return
    setStage('going'); setSheet(false); sound.current?.stop()
    await engine.current?.leave()
    setStage('globe')
  }, [])
  const swap = useCallback((v: View) => { setView(v); engine.current?.setView(v) }, [])
  const at: Conditions | null = forecast && hour > 0 ? forecast.hours[Math.min(hour, forecast.hours.length - 1)] : cond
  useEffect(() => {
    if (stage !== 'sky' || !at || !spot) return
    const time = hour > 0 ? at.time : Date.now()
    engine.current?.setConditions({ ...at, time, sunAlt: sunAlt(spot.lat, spot.lon, time) }, rateAt(data?.shower ?? null, spot, { ...at, time }))
  }, [hour, stage, forecast]) // eslint-disable-line
  // Leaving the pass, for whatever reason, puts the sky and the clock back
  useEffect(() => { if (stage !== 'sky' || flying || !at || !spot) return; const t = hour > 0 ? at.time : Date.now(); follow1(t); engine.current?.setConditions({ ...at, time: t, sunAlt: sunAlt(spot.lat, spot.lon, t) }, rateAt(data?.shower ?? null, spot, { ...at, time: t })) }, [flying, stage, follow1, hour]) // eslint-disable-line
  useEffect(() => { setFlying(false) }, [stage, hour, spot?.key])
  useEffect(() => { if (at) sound.current?.set(at, view, lamp) }, [at, view, lamp])
  useEffect(() => { engine.current?.setLamp(lamp) }, [lamp])
  const toggleSound = useCallback(() => setSnd((s) => { const n = !s; if (n) { sound.current ??= new Ambience(); sound.current.start() } else sound.current?.stop(); return n }), [])

  useEffect(() => {
    if (stage === 'globe') { setIdle(false); const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheet(false) }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }
    if (stage !== 'sky') { setIdle(false); return }
    let t = window.setTimeout(() => setIdle(true), 6500)
    const wake = () => { setIdle(false); clearTimeout(t); t = window.setTimeout(() => setIdle(true), 4500) }
    const key = (e: KeyboardEvent) => {
      wake()
      if ((e.target as HTMLElement).tagName === 'INPUT' && e.key !== 'Escape') return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') { if (sheet) setSheet(false); else void leave() }
      else if (e.key === 'v') swap(view === 'garden' ? 'window' : 'garden')
      else if (e.key === 'l') setLamp((x) => !x)
      else if (e.key === 'm') toggleSound()
    }
    addEventListener('pointermove', wake); addEventListener('pointerdown', wake); addEventListener('keydown', key)
    return () => { clearTimeout(t); removeEventListener('pointermove', wake); removeEventListener('pointerdown', wake); removeEventListener('keydown', key) }
  }, [stage, view, sheet, leave, swap, toggleSound])

  // pointer on the canvas: drag to turn, wheel or pinch to come closer, tap to choose
  const touch = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0)
  const down = (e: React.PointerEvent) => { if (!touch.current.size) moved.current = 0; touch.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); e.currentTarget.setPointerCapture(e.pointerId) }
  const move = (e: React.PointerEvent) => {
    engine.current?.pointer((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1))
    const m = touch.current, d = m.get(e.pointerId)
    if (!d) return
    const span = () => { const [a, b] = [...m.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }, was = m.size === 2 ? span() : 0
    const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY; moved.current += Math.abs(dx) + Math.abs(dy)
    if (m.size === 2) { engine.current?.zoomBy(span() / Math.max(1, was)); return }
    engine.current?.drag(dx, dy)
  }
  const up = (e: React.PointerEvent) => {
    const was = touch.current.delete(e.pointerId)
    if (was && !touch.current.size && moved.current < 6 && stage === 'globe') { const h = engine.current?.globe?.pick((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1)); if (h) choose(h.lat, h.lon) }
  }

  const label = useCallback((p: Row) => (el: HTMLElement | null) => { const m = engine.current?.labels; if (!m) return; if (el) m.set(p.key, { el, lat: p.lat, lon: p.lon }); else m.delete(p.key) }, [])
  const pins = useMemo(() => { const l = rows.slice(0, 5); return spot && !l.some((p) => p.key === spot.key) ? [spot, ...l.slice(0, 4)] : l }, [rows, spot])
  // closing the sheet hands focus back to whatever opened it
  const opener = useRef<HTMLElement | null>(null), openSheet = (e: { currentTarget: HTMLElement }) => { opener.current = e.currentTarget; setSheet(true) }
  useEffect(() => { if (sheet || !opener.current) return; const o = opener.current; opener.current = null; if (o.isConnected && (!document.activeElement || document.activeElement === document.body)) o.focus({ preventScroll: true }) }, [sheet])
  const go = (l: Lens) => { setLens(l); setPicked(null); setSheet(false); history.replaceState(null, '', l === 'sky' ? location.pathname : `#${l}`); if (!feeds[l]) void load(l) }

  // ---- words
  const sh = data?.shower, c = spot?.country, g = spot?.grid, a = spot?.city, det = spot ? near[spot.key] ?? null : null, sky = stage !== 'globe'
  const probes = useMemo(() => { const l = (feeds.internet?.countries ?? []).flatMap((c) => c.signals.filter((s) => s.s === 'atlas')); return { of: feeds.internet?.sources.length ?? 0, up: l.reduce((p, s) => p + s.now, 0), all: l.reduce((p, s) => p + s.usual, 0) } }, [feeds.internet])
  const digest = useMemo(() => Object.fromEntries(LENSES.map((l) => { const r = rank(l.id, FIRST[l.id], feeds, null)[0]; return [l.id, r ? `${r.name}, ${r.value.split(',')[0]}` : failed[l.id] ? 'not answering' : !feeds[l.id] ? 'checking' : l.id === 'internet' ? 'no drops seen' : 'quiet right now'] })) as Record<Lens, string>, [feeds, failed])
  const lead = picked
    ? { sky: 'The sky over', weather: 'The weather over', internet: 'The internet in', electricity: 'The power made in', air: 'The air in' }[lens]
    : lens === 'air' ? (topic === 'near' ? 'The air in' : a && a.change < 0 ? 'The air is clearing fastest in' : 'The air is getting worse fastest in')
    : { aurora: 'Tonight the aurora is over', stars: 'The clearest night sky is over', meteors: sh ? `The ${sh.name} are falling over` : 'Shooting stars over', rain: 'Rain is moving over', snow: 'It is snowing now in', clear: 'Clear skies and good light over', drops: 'Internet has fallen furthest in', clean: 'The cleanest power is made in', moving: 'Power is changing fastest in' }[topic]
  const facts: string[] = !spot ? [] : onPlace
    ? (at ? [mode === 'stars' ? moonWord(spot, at) : reading(mode, at, rateAt(sh ?? null, spot, at)), mode === 'clear' ? `${pct(at.cloud * 100)} cloud` : cloudWord(at.cloud), deg(at.temp), `${clock(hour > 0 ? at.time : now || at.time, offset)} there, ${light(at.sunAlt)}`] : [])
    : lens === 'internet' ? (c ? [c.agree ? `${Math.round(c.drop * 100)}% below usual` : 'at its usual level', c.agree ? `${c.agree} of ${c.of} sources agree` : `${c.of} ${c.of === 1 ? 'source' : 'sources'} checked`, ...(c.agree ? [c.since ? `since about ${here(c.since * 1e3)}` : 'for more than a day', c.trend === 'steady' ? 'holding steady' : c.trend] : [])] : [])
    : lens === 'electricity' ? (g && g.ci !== null ? [`${g.ci} g of CO₂ per kWh`, `${pct(g.low * 100)} low carbon`, Math.abs(g.change) >= 3 ? `${Math.abs(g.change)} g ${g.change > 0 ? 'dirtier' : 'cleaner'} in 3 h` : 'steady for 3 h', `read ${ago((now || Date.now()) - g.age * 1e3, now || Date.now())}`] : [])
    : a ? [`${Math.round(a.now)} µg/m³ of fine dust`, `${Math.abs(Math.round(a.change))} ${a.change > 0 ? 'above' : 'below'} its 24 hour average`, `${a.n} stations`] : det?.stations.length ? [`${Math.round(det.stations[0].now)} µg/m³ at the nearest station`, `${det.stations[0].km} km away`] : []
  const empty = lens === 'air' && topic === 'near' && !follow && !picked ? 'Which city do you want to keep an eye on? This page will remember it on this device.'
    : spot ? (facts.length ? null : cast === 'error' && onPlace ? 'The forecast for this spot did not load. Pick another, or try again in a minute.' : onPlace ? 'Reading the sky there.' : lens === 'internet' ? 'Nobody is measuring this country closely enough to compare it with its usual level.' : lens === 'electricity' ? 'This country does not publish an open live feed of its power mix.' : det ? 'No open station within 40 km. The line below is a model, not a measurement.' : 'Collecting the stations.')
    : failed[lens] ? 'It tries again every ten minutes. You can also reload.' : !feeds[lens] ? null
    : lens === 'internet' ? (feeds.internet!.missing.length > 2 ? (feeds.internet!.sources.length ? `Only ${probes.of} of six sources ${probes.of === 1 ? 'is' : 'are'} answering right now, so a drop could be missed. ${probes.up.toLocaleString('en')} of ${probes.all.toLocaleString('en')} test devices in ${feeds.internet!.countries.length} countries are online. Tap any country to look closer.` : 'None of the six sources is answering right now. The page keeps asking.') : 'Every country we can check is close to its usual level. Tap any country to look closer.')
    : topic === 'near' ? `No open stations within 200 km of ${follow?.name}.` : 'Nothing stands out right now. Tap the globe to look anywhere.'
  const none = failed[lens] || (lens === 'internet' && feeds.internet && !feeds.internet.sources.length) ? ['These readings are', 'not answering'] : !feeds[lens] ? ['Reading the planet for', LENSES.find((l) => l.id === lens)!.label.toLowerCase()] : lens === 'internet' ? ['The internet is', 'holding steady'] : topic === 'near' ? ['The air near', follow ? follow.name : 'your city'] : ['Right now it is', 'quiet']
  const speed = info?.meteorSpeedup ?? 1
  // The doors show the weather that is really there, not the weather being browsed
  const pic = !cond ? (mode === 'stars' ? 'meteors' : mode) : cond.sunAlt > -3 && cond.rain < 0.05 && cond.snow < 0.02 ? 'clear' : cond.snow > 0.02 ? 'snow' : cond.rain > 0.05 ? 'rain' : cond.aurora > 3 && cond.cloud < 0.8 && cond.sunAlt < -7 ? 'aurora' : 'meteors'
  const near1 = spot ? cams[spot.key] : undefined, cam = near1?.find((q) => !dud.has(q.id)), rest = fit(rows.filter((r) => r.key !== spot?.key))

  // ---- the chart that is also a clock
  const play = () => { if (playing) { setPlaying(false); setMoment(null) } else setPlaying(true) }
  const clockFor = (v: (unknown | null)[], ts: number[]) => { const i0 = firstOf(v), i1 = lastOf(v), t = ts.slice(i0, i1 + 1); return { i0, t, at: Math.min(t.length - 1, indexAt(seen, t)), on: { onAt: (i: number) => { setPlaying(false); setMoment(i === t.length - 1 ? null : t[i]) }, onHover: (i: number | null) => { if (!playing) setHover(i === null ? null : t[i]) }, playing, onPlay: play } } }
  let chart: React.ReactNode = null, mixAt = 0
  if (c && feeds.internet) { const k = clockFor(c.h, feeds.internet.times), v = c.h.slice(k.i0, k.i0 + k.t.length), q = v[k.at]
    if (v.filter((x) => x !== null).length > 2) chart = <Clock times={k.t} at={k.at} {...k.on} label={`Connectivity in ${c.name} over the last day`} say={(i) => (v[i] === null ? 'no reading' : `${Math.round(v[i]! * 100)}% of usual`)} read={<p>{q == null ? 'No reading at this time.' : <><b>{Math.round(q * 100)}%</b> of the usual level, averaged over {c.of} {c.of === 1 ? 'source' : 'sources'}</>}</p>}>{(x, w, h) => <UsualPlot v={v} at={k.at} x={x} w={w} h={h} />}</Clock> }
  if (g && feeds.electricity && g.h.some((x) => x !== null)) { const k = clockFor(g.h, feeds.electricity.times), v = g.h.slice(k.i0, k.i0 + k.t.length), mx = g.mix.slice(k.i0, k.i0 + k.t.length), m = mx[k.at], tot = m?.reduce((p, q) => p + q, 0) || 1; mixAt = k.i0 + k.at
    chart = <Clock times={k.t} at={k.at} {...k.on} h={170} label={`Power mix in ${g.name} over the last day`} say={(i) => (v[i] === null ? 'no reading' : `${v[i]} grams per kWh`)} read={<><p>{v[k.at] === null ? 'No full reading this hour.' : <><b>{v[k.at]} g</b> of CO₂ per kWh</>}</p>{m && <ul className="legend">{FUELS.map((f, i) => ({ f, s: m[i] / tot })).filter((z) => z.s > 0.008).sort((p, q) => q.s - p.s).map(({ f, s }) => <li key={f}><i style={{ background: FUEL[f].hex }} />{FUEL[f].name} <b>{s < 0.01 ? 'under 1%' : pct(s * 100)}</b></li>)}</ul>}</>}>{(x, _, h) => <MixPlot mix={mx} at={k.at} x={x} h={h} />}</Clock> }
  if (lens === 'air' && spot && feeds.air) { const has = a?.h ?? (det?.measuredN ? det.measured : null), base = has ?? det?.model
    if (base && base.filter((x) => x !== null).length > 2) { const k = clockFor(has ?? feeds.air.times, feeds.air.times), v = (has ?? feeds.air.times.map(() => null)).slice(k.i0, k.i0 + k.t.length), md = det?.model?.slice(k.i0, k.i0 + k.t.length) ?? null, q = has ? v[k.at] : md?.[k.at]
      chart = <Clock times={k.t} at={k.at} {...k.on} label={`Fine dust in ${spot.name} over the last day`} say={(i) => { const z = has ? v[i] : md?.[i]; return z == null ? 'no reading' : `${Math.round(z)} micrograms` }} read={<><p>{q == null ? 'No reading at this time.' : has ? <><b>{Math.round(q)} µg/m³</b> measured{md?.[k.at] != null ? `, ${Math.round(md[k.at]!)} in the model` : ''}</> : a && k.at === k.t.length - 1 ? <><b>{Math.round(a.now)} µg/m³</b> measured, {Math.round(q)} in the model</> : <><b>{Math.round(q)} µg/m³</b> in the model</>}</p>{!has && a && <p className="fine">These stations publish only the last hour and the daily average. The dotted line is the Copernicus model.</p>}</>}>{(x, w, h) => <DustPlot v={v} model={md} mean={a?.avg ?? null} last={has ? null : a?.now ?? null} at={k.at} x={x} w={w} h={h} />}</Clock> } }
  let strip: React.ReactNode = null
  if (lens === 'weather' && topic !== 'clear' && spot && times?.length) { const v = (frames && engine.current?.globe?.radarOver(spot.lat, spot.lon)) || times.map(() => null), i = indexAt(seen, times), on = v.findIndex((x) => (x ?? 0) >= 50), wet = (v.at(-1) ?? 0) >= 50
    let from = v.length - 1; while (from > 0 && (v[from - 1] ?? 0) >= 50) from--
    strip = <Clock times={times} at={i} onAt={(q) => { setPlaying(false); setMoment(q === times.length - 1 ? null : times[q]) }} onHover={(q) => { if (!playing) setHover(q === null ? null : times[q]) }} playing={playing} onPlay={play} h={64} inset={12} replay="Replay the radar" label={`Radar over ${spot.name}, last two hours`} say={(q) => ((v[q] ?? 0) >= 50 ? 'falling' : 'dry')} read={<p>{v.every((x) => x === null) ? 'Loading the radar.' : wet ? from > 0 ? <>It reached {spot.name} at about <b>{here(times[from] * 1e3)}</b></> : 'It has been falling here for over two hours' : on >= 0 ? 'It has passed over' : 'Radar shows nothing over this spot in the last two hours'}</p>}>{(x, w, h) => <BarsPlot v={v} at={i} x={x} w={w} h={h} />}</Clock> }
  else if (onPlace && spot && stage === 'globe' && loaded && (forecast || cast === 'error')) strip = <Night hours={forecast?.hours ?? null} failed={cast === 'error'} offset={offset} mode={mode} value={hour} onChange={setHour} now={now} score={hourScore} />

  return (
    <main className={`app ${loaded ? 'is-loaded' : ''} stage-${stage} ${idle ? 'is-idle' : ''} ${noGl ? 'no-gl' : ''} ${sheet ? 'has-sheet' : ''}`} data-lens={lens} data-mode={mode} data-view={view}>
      <a className="skip" href="#choose">Skip to the answer</a>
      <canvas ref={canvas} className="sky" aria-hidden="true" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => touch.current.delete(e.pointerId)} onWheel={(e) => engine.current?.zoomBy(Math.exp(-e.deltaY * 0.0016))} />

      <div className="pins" aria-hidden="true">
        {loaded && !noGl && pins.map((p) => (
          <div key={p.key} ref={label(p)} className={`pin ${p.key === spot?.key ? 'on' : ''}`}><button tabIndex={-1} onClick={() => setPicked(p)}><i /><span>{p.name}</span></button></div>
        ))}
      </div>

      <section className="home" aria-hidden={sky} inert={sky}>
        <header className="top">
          <p className="mark"><Mark />Aurora Window</p>
          <Search onPick={(r) => choose(r.lat, r.lon, r.name, r.country)} label={lens === 'internet' || lens === 'electricity' ? 'Find a country' : lens === 'air' ? 'Find a city' : 'Find a place'} />
        </header>

        <div className="say" id="choose">
          {LENSES.find((l) => l.id === lens)!.topics.length > 1 && (
            <div className="topics" role="group" aria-label="What to rank">{LENSES.find((l) => l.id === lens)!.topics.map((t) => <button key={t.id} aria-pressed={t.id === topic} onClick={() => { setTopics((q) => ({ ...q, [lens]: t.id })); setPicked(null) }}>{t.label}</button>)}</div>
          )}
          <h1 className={(spot?.name ?? none[1]).length > 12 ? 'long' : ''}>
            <span className="lead">{spot ? lead : none[0]}</span>{' '}
            <span className="where" key={`${lens}${spot?.key ?? 'none'}`}>{spot ? spot.name : none[1]}</span>
          </h1>
          {(facts.length > 0 || spot?.sub) && <ul className="facts" key={`f${lens}${spot?.key}`}>{spot?.sub && <li className="land">{spot.sub}</li>}{facts.map((f, i) => <li key={i} className={i ? undefined : 'main'}>{f}</li>)}</ul>}
          {empty && <p className="note">{empty}</p>}
          {lens === 'air' && topic === 'near' && !picked && (follow ? <p className="also"><button onClick={() => { setFollow(null); try { localStorage.removeItem('follow') } catch {} }}>Follow a different city</button></p> : <Search inline onPick={(r) => choose(r.lat, r.lon, r.name, r.country)} label="Type your city" />)}

          {onPlace && spot && (
            <div className="doors">
              {(['garden', 'window'] as View[]).map((v) => (
                <button key={v} className={`door ${v}`} disabled={!cond || !loaded || noGl} onClick={() => void enter(v)}>
                  <span className="pic" aria-hidden="true"><img src={`/views/${pic}-${v}.webp`} alt="" width={420} height={520} />{v === 'window' && <b />}</span>
                  <span className="cap">{v === 'garden' ? 'Sit in the garden' : 'Stay by the window'}</span>
                </button>
              ))}
              {cam && <button className={`door real ${cam.kind}`} onClick={openSheet}><span className="pic" aria-hidden="true"><img key={cam.id} src={cam.img} alt="" referrerPolicy="no-referrer" onError={() => setDud((q) => new Set(q).add(cam.id))} /></span><span className="cap">See the real camera</span><small>{cam.km} km away, {ago(cam.taken ?? 0, now || Date.now())}</small></button>}
            </div>
          )}
          {chart}
          {noGl && <p className="note">This browser has WebGL turned off, so the globe and skies cannot be drawn. The live readings still work.</p>}
          {spot && <p className="also"><button onClick={openSheet} aria-expanded={sheet}>{onPlace ? 'Why this place' : 'See the evidence'}</button>{picked && <button onClick={() => setPicked(null)}>Back to the top answer</button>}</p>}
          {rest.length > 0 && <ol className="rest" aria-label="Next in the ranking" start={2}>{rest.map((r) => <li key={r.key}><button onClick={() => setPicked(r)}><b>{r.name}</b><small>{r.value}</small></button></li>)}</ol>}
        </div>

        <div className="low">
          <nav className="modes" aria-label="What to look at">
            {LENSES.map((l) => <button key={l.id} aria-pressed={l.id === lens} onClick={() => go(l.id)}><strong>{l.label}</strong><small>{digest[l.id]}</small></button>)}
          </nav>
          <div className="side">{lens === 'sky' && topic === 'aurora' && space && <Wind s={space} />}{strip}{!onPlace && <Scale lens={lens} />}</div>
        </div>
      </section>

      {sheet && spot && <Evidence lens={lens} topic={topic} row={spot} feeds={feeds} cond={at} rate={rate} cams={near1 ?? null} net={net[spot.key] ?? null} air={det} space={space} measured={meas[spot.key] ?? null} pass={pass} offset={offset} wx={forecast} at={mixAt} onClose={() => setSheet(false)} />}

      {sky && spot && (
        <section className="seat" aria-label={`Watching the sky over ${spot.name}`} inert={stage !== 'sky'}>
          <div className="seat-top">
            <button className="plain" onClick={() => void leave()}><Arrow />Back to the globe</button>
            <div className="tools">
              {cam && <button className="plain" aria-expanded={sheet} onClick={(e) => { if (sheet) setSheet(false); else openSheet(e) }}>Real camera</button>}
              <button className="plain" aria-pressed={lamp} onClick={() => setLamp(!lamp)}>{lamp ? 'Lights on' : 'Lights off'}</button>
              <button className="plain" aria-pressed={snd} onClick={toggleSound}>{snd ? 'Sound on' : 'Sound off'}</button>
              <div className="flip" role="group" aria-label="Where you are sitting" data-v={view}>
                {(['garden', 'window'] as View[]).map((v) => <button key={v} aria-pressed={view === v} onClick={() => swap(v)}>{v === 'garden' ? 'Garden' : 'Window'}</button>)}
              </div>
            </div>
          </div>
          <div className="seat-low">
            <div className="here">
              <h2>{spot.name}</h2>
              {flying && pass ? <p>The Space Station, from {pass.from} to {pass.to}. Shown 8 times faster than life.{passHidden ? ' The forecast says cloud will probably hide it.' : ''}</p> : at && <p>{[...facts.slice(0, 3), info ? `facing ${info.facing}` : ''].filter(Boolean).join(', ')}.{mode === 'meteors' && speed > 1 && rate > 0.5 ? ` Shown ${speed} times faster than life.` : ''}{hour === 0 && meas[spot.key] ? ` ${said(meas[spot.key]!)}` : ''}</p>}
              {pass && passSky && view === 'garden' && <p className="craft"><button onClick={() => (flying ? setFlying(false) : fly())}>{flying ? 'Back to now' : `Watch the Space Station at ${clock(pass.start, offset)}`}</button>{passHidden && !flying && <span>Cloud is likely to hide it.</span>}</p>}
            </div>
            <Night hours={forecast?.hours ?? null} failed={cast === 'error'} offset={offset} mode={mode} value={hour} onChange={setHour} now={now} score={hourScore} />
          </div>
        </section>
      )}
      <p className="sr" role="status">{stage === 'sky' && spot && at ? `Watching ${spot.name} from the ${view}. ${pct(at.cloud * 100)} cloud.` : spot ? `${lead} ${spot.name}. ${facts.join(', ')}` : ''}</p>
    </main>
  )
}

const said = (m: Measured) => `${m.name} measured ${deg(m.temp)}${m.sky ?? m.cover ? ` and ${m.sky ?? m.cover}` : ''}, ${ago(m.t)}.`
/** What is on its way from the Sun, in one breath. */
function Wind({ s }: { s: SpacePayload }) {
  const w = s.wind, b = w?.bz
  if (!w && !s.power) return null
  return <p className="wind">{w?.speed != null && <>Solar wind <b>{w.speed} km/s</b></>}{b != null && (Math.abs(b) < 1 ? <>, field close to zero</> : <>, field <b>{Math.abs(b)} nT {b < 0 ? 'south' : 'north'}</b>{b < -3 ? ', which feeds the aurora' : b > 0 ? ', which holds it back' : ''}</>)}{w ? '. ' : ''}{s.storm && <>NOAA has a <b>G{s.storm.level} storm {s.storm.kind}</b> out.</>}</p>
}
function Scale({ lens }: { lens: Lens }) {
  const s = { internet: ['Lights dim and turn red as signals fall', 'usual', 'lost'], electricity: ['Grams of CO₂ per kWh', '30, clean', '650, dirty'], air: ['Fine dust, µg/m³', '5', '250'] }[lens as 'internet' | 'electricity' | 'air']
  return <figure className={`scale ${lens}`}><figcaption>{s[0]}</figcaption><i /><div><span>{s[1]}</span><span>{s[2]}</span></div></figure>
}
const Mark = () => (<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 21V11a8 8 0 0 1 16 0v10Z" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M7.6 17.5c1-6 2.6 1 4.2-5.2s2.600 1.400 4.600-3.800" fill="none" stroke="var(--glow)" strokeWidth="1.900" strokeLinecap="round" /></svg>)
const Arrow = () => (<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M13 8H3m4-4L3 8l4 4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>)
