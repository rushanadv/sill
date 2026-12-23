import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { RadioCity, Station, Headline } from '@/lib/radio'
import { stationUrl } from '@/lib/radio'
import { ago } from '@/lib/words'
import type { Row } from '@/lib/lenses'
import type { Ambience } from '@/audio/ambience'
import type Hls from 'hls.js'

type Play = { city: RadioCity; list: Station[]; index: number }
type Tuned = { city: string; station: string } | null
const Tune = createContext<{ tune: (p: Play) => void; led: boolean }>({ tune: () => {}, led: false })
export function RadioPlayer({
  engine,
  children,
  inside,
  sound,
  quiet,
  tuned,
  setTuned,
  together,
  led,
}: {
  engine: React.RefObject<import('@/gl/engine').Engine | null>
  children: React.ReactNode
  inside: boolean
  sound: React.RefObject<Ambience | null>
  quiet: boolean
  /** The station chosen for everyone. Whether to hear it is up to each person. */
  tuned: Tuned
  setTuned: (t: Tuned) => void
  together: boolean
  led: boolean
}) {
  const audio = useRef<HTMLAudioElement>(null),
    token = useRef(0),
    hls = useRef<Hls | null>(null),
    timer = useRef(0)
  const [play, setPlay] = useState<Play | null>(null),
    [state, status] = useState<'loading' | 'playing' | 'failed'>('loading')
  const s = play?.list[play.index]
  const [offer, setOffer] = useState<Play | null>(null)
  const mine = play && s ? play.city.id + s.id : null
  const theirs = tuned && tuned.city + tuned.station
  // The room only ever names a station. Its address comes from our own list.
  useEffect(() => {
    setOffer(null)
    if (!together || theirs === mine) return
    if (!tuned) {
      if (led && play) stop()
      return
    }
    let dead = false
    void Promise.all([
      fetch('/api/radio').then((r) => r.json()),
      fetch('/api/radio?city=' + tuned.city).then((r) => r.json()),
    ])
      .then(([all, one]: [{ cities: RadioCity[] }, { stations: Station[] }]) => {
        const city = all.cities.find((c) => c.id === tuned.city),
          index = one.stations?.findIndex((x) => x.id === tuned.station) ?? -1
        if (dead || !city || index < 0) return
        const p = { city, list: one.stations, index }
        if (play) void tune(p)
        else setOffer(p)
      })
      .catch(() => {})
    return () => {
      dead = true
    }
  }, [together, led, theirs, mine]) // eslint-disable-line
  function stop() {
    token.current++
    clearTimeout(timer.current)
    hls.current?.destroy()
    hls.current = null
    const a = audio.current
    if (a) {
      a.onplaying = a.onerror = a.onwaiting = null
      a.pause()
      a.removeAttribute('src')
      a.load()
    }
    sound.current?.duck(false)
    setPlay(null)
  }
  useEffect(() => () => stop(), [])
  useEffect(() => {
    if (!quiet) return
    stop()
    setTuned(null)
  }, [quiet])
  useEffect(() => {
    if (engine.current) engine.current.radioPlaying = !!play && state === 'playing'
    if (audio.current) audio.current.volume = inside ? 0.24 : 0.74
    sound.current?.duck(!!play && state === 'playing')
  }, [inside, state, play, sound])
  async function tune(p: Play) {
    stop()
    const t = token.current,
      a = audio.current!,
      station = p.list[p.index]
    setPlay(p)
    setOffer(null)
    if (!led) setTuned({ city: p.city.id, station: station.id })
    status('loading')
    let reported = false
    const fail = () => {
      if (token.current !== t) return
      token.current++
      clearTimeout(timer.current)
      status('failed')
      hls.current?.destroy()
      hls.current = null
      a.pause()
      a.removeAttribute('src')
      a.load()
      sound.current?.duck(false)
    }
    if (!stationUrl(station.url)) return fail()
    a.onerror = fail
    a.onwaiting = () => {
      if (reported && t === token.current) {
        clearTimeout(timer.current)
        timer.current = window.setTimeout(fail, 8000)
      }
    }
    a.onplaying = () => {
      if (t !== token.current) return
      clearTimeout(timer.current)
      status('playing')
      if (!reported) {
        reported = true
        void fetch('/api/radio?city=' + p.city.id + '&play=' + station.id, { method: 'POST' }).catch(() => {})
      }
    }
    timer.current = window.setTimeout(fail, 8000)
    try {
      if (station.hls && !a.canPlayType('application/vnd.apple.mpegurl')) {
        const { default: H } = await import('hls.js')
        if (t !== token.current) return
        if (!H.isSupported()) return fail()
        const client = (hls.current = new H({
          enableWorker: true,
          maxBufferLength: 12,
          xhrSetup: (xhr, url) => {
            if (!stationUrl(url)) throw Error('Unsupported media URL')
          },
        }))
        client.on(H.Events.ERROR, (_, d) => {
          if (d.fatal) fail()
        })
        client.attachMedia(a)
        client.loadSource(station.url)
      } else a.src = station.url
      await a.play()
    } catch {
      fail()
    }
  }
  return (
    <Tune.Provider value={{ tune, led }}>
      {children}
      <audio ref={audio} preload="none" aria-label="Radio" />
      {!play && offer && (
        <aside className={'radio-player ' + (inside ? 'room-set' : '')} aria-label="Radio player">
          <div role="status">
            <b>{offer.list[offer.index].name}</b>
            <small>Playing for this room from {offer.city.name}</small>
          </div>
          <button onClick={() => void tune(offer)}>Listen</button>
          <button onClick={() => (led ? setOffer(null) : setTuned(null))}>{led ? 'Not now' : 'Stop'}</button>
        </aside>
      )}
      {play && s && (
        <aside className={'radio-player ' + (inside ? 'room-set' : '')} aria-label="Radio player">
          <div role="status">
            <a href={s.site} target="_blank" rel="noreferrer">
              {s.name}
            </a>
            <small>
              {play.city.name} · {s.language || 'Language unknown'} ·{' '}
              {state === 'failed' ? 'Stream unavailable' : state === 'loading' ? 'Connecting' : 'Playing'}
            </small>
          </div>
          {!led && play.list.length > 1 && (
            <button onClick={() => void tune({ ...play, index: (play.index + 1) % play.list.length })}>Next station</button>
          )}
          <button
            onClick={() => {
              stop()
              if (!led) setTuned(null)
            }}
          >
            Stop
          </button>
        </aside>
      )}
    </Tune.Provider>
  )
}
export function RadioEvidence({ row }: { row: Row }) {
  const [list, set] = useState<Station[] | null>(null),
    [news, setNews] = useState<Headline[] | null>(null)
  const { tune, led } = useContext(Tune),
    city = row.radio
  useEffect(() => {
    if (!city) return
    let dead = false
    const url = '/api/radio?city=' + city.id
    set(null)
    setNews(null)
    void fetch(url)
      .then((r) => r.json())
      .then((d) => {
        if (!dead) set(d.stations ?? [])
      })
      .catch(() => !dead && set([]))
    void fetch(url + '&news=1')
      .then((r) => r.json())
      .then((d) => {
        if (!dead) setNews(d.items ?? [])
      })
      .catch(() => !dead && setNews([]))
    return () => {
      dead = true
    }
  }, [city?.id])
  if (!city) return <p>No station data for this place.</p>
  return (
    <div className="radio-list">
      <p>
        Locations from{' '}
        <a href="https://www.radio-browser.info/" target="_blank" rel="noreferrer">
          Radio Browser
        </a>{' '}
        volunteers are approximate. Streams play directly from broadcasters.
      </p>
      <h3>Published coverage</h3>
      <p>
        Regional headlines from{' '}
        <a href="https://www.gdeltproject.org/" target="_blank" rel="noreferrer">
          The GDELT Project
        </a>
        , independent of these stations.
      </p>
      {news === null
        ? 'Checking headlines.'
        : !news.length
          ? 'No reliable regional headlines available.'
          : news.map((h) => (
              <p key={h.link}>
                <a href={h.link} target="_blank" rel="noreferrer">
                  {h.title}
                </a>{' '}
                · {h.outlet} · Seen {new Date(h.date).toLocaleDateString()}
              </p>
            ))}
      <h3>Stations</h3>
      {list === null
        ? 'Checking stations.'
        : !list.length
          ? 'No stations available.'
          : list.map((s, index) => (
              <div key={s.id}>
                <button className="link" disabled={led} onClick={() => tune({ city, list, index })}>
                  Play {s.name}
                </button>
                <small>
                  {s.language || 'Language unknown'} · Checked {ago(s.checked)} ·{' '}
                  <a href={s.site} target="_blank" rel="noreferrer">
                    Station site
                  </a>
                </small>
              </div>
            ))}
    </div>
  )
}
