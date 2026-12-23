import { useEffect, useState, useRef } from 'react'
import type { Engine } from '@/gl/engine'
import { airports, xy, type Plane, type Airport, type Observation, type Point } from '@/lib/flights'
import type { Row } from '@/lib/lenses'
import { kmBetween } from '@/lib/places'
import { ago } from '@/lib/words'

function useAirport(code: string | undefined) {
  const [d, set] = useState<Observation | null>(null)
  useEffect(() => {
    set(null)
    if (!code) return
    let dead = false,
      busy = false,
      t = 0
    const load = async () => {
      if (dead || busy || document.hidden) return
      busy = true
      clearTimeout(t)
      let delay = 60000
      try {
        const r = await fetch('/api/flights?airport=' + code)
        if (!r.ok) throw Error()
        const data: Observation = await r.json()
        if (!dead) set(data)
        delay = data.retry
      } catch {
        if (!dead) set((x) => (x ? { ...x, error: true } : { at: 0, planes: [], approaches: [], start: 0, error: true, retry: delay }))
      } finally {
        busy = false
        if (!dead) t = window.setTimeout(load, delay)
      }
    }
    const resume = () => {
      if (!document.hidden) void load()
    }
    document.addEventListener('visibilitychange', resume)
    void load()
    return () => {
      dead = true
      clearTimeout(t)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [code])
  return d
}
export function NearbyPlanes({ spot, engine, elevation }: { spot: Row; elevation?: number; engine: React.RefObject<Engine | null> }) {
  const near = airports.map((a) => ({ a, d: kmBetween(a.lat, a.lon, spot.lat, spot.lon) })).sort((a, b) => a.d - b.d)[0]
  const field = near.d < 28 ? near.a : null
  const data = useAirport(field?.code)
  useEffect(() => {
    const e = engine.current
    if (!e || !field || !data || data.error) return
    e.flights.set(data.planes, spot, elevation == null ? field.elevation : elevation * 3.28084)
    return () => e.flights.clear()
  }, [data, field, spot, engine, elevation])
  if (!data || !data.at || !data.planes.length || data.error || Date.now() - data.at > 60000) return null
  return (
    <a className="plane-credit" href="https://www.adsb.lol/" target="_blank" rel="noreferrer">
      Estimated lights near {field?.code} · adsb.lol · {ago(data.at)}
    </a>
  )
}

function RunwayMap({ a, planes, select, active }: { a: Airport; planes: Plane[]; select: (i: number) => void; active: number }) {
  const refs = useRef(new Map<string, SVGGElement>())
  const points = useRef(new Map<string, Point>())
  const [zoom, setZoom] = useState(true)
  const scale = zoom ? 12 : 4.4
  const coord = (p: Point) => {
    const { x, y } = xy(a, p)
    return [200 + x * scale, 170 - y * scale]
  }
  useEffect(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const old = points.current
    const from = performance.now()
    const tracks = planes.map((p) => ({ p, prev: old.get(p.call) ?? p }))
    const current = new Map<string, Point>()
    points.current = current
    let raf = 0
    const move = (time: number) => {
      const t = reduced ? 1 : Math.max(0, Math.min(1, (time - from) / 20000))
      for (const { p, prev } of tracks) {
        const k = p.call
        const pos = { lat: prev.lat + (p.lat - prev.lat) * t, lon: prev.lon + (p.lon - prev.lon) * t }
        const [x, y] = coord(pos)
        refs.current.get(k)?.setAttribute('transform', `translate(${x} ${y}) rotate(${p.heading})`)
        current.set(k, pos)
      }
      if (t < 1) raf = requestAnimationFrame(move)
    }
    move(from)
    return () => cancelAnimationFrame(raf)
  }, [a, planes, scale])
  return (
    <>
      <svg className="runway-map" viewBox="0 0 400 340" aria-label={'Runways at ' + a.name}>
        {[5, 10, 15, 25, 37].map((n) => (
          <circle key={n} cx="200" cy="170" r={n * scale} stroke="#284353" fill="none" />
        ))}
        <text x="14" y="22">
          N ↑
        </text>
        <path d={`M14 319h${scale * 5}`} stroke="currentColor" />
        <text x="14" y="310">
          5 km
        </text>
        {a.runways.map(([l, r], i) => {
          const [x1, y1] = coord(l),
            [x2, y2] = coord(r)
          return (
            <g key={l.name} onClick={() => select(i)} style={{ cursor: 'pointer' }}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={12} />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={active === i ? '#f4b877' : '#91b3c1'} strokeWidth={active === i ? 4 : 2} />
              <title>
                {l.name} / {r.name}
              </title>
            </g>
          )
        })}
        {planes.map((p) => (
          <g
            key={p.call}
            ref={(el) => {
              if (el) refs.current.set(p.call, el)
              else refs.current.delete(p.call)
            }}
            style={{ opacity: Math.max(0, Math.min(1, (90000 - Date.now() + p.at) / 30000)) }}
          >
            <path fill="#bce8ff" d="M0 -6L1 -1L6 2V3L1 2L.7 5H-.7L-1 2L-6 3V2L-1 -1Z" />
            <title>{p.call}</title>
          </g>
        ))}
      </svg>
      <button className="link" onClick={() => setZoom(!zoom)}>
        {zoom ? 'See all aircraft' : 'Zoom to runways'}
      </button>
    </>
  )
}
const empty: Plane[] = []
export function FlightEvidence({ row }: { row: Row }) {
  const a = row.airport
  const d = useAirport(a?.code)
  const [active, select] = useState(0),
    [now, time] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) time(Date.now())
    }, 2000)
    return () => clearInterval(t)
  }, [])
  if (!a) return <p>Choose an airport in the sample.</p>
  const runway = a.runways[active] ?? a.runways[0],
    ends = runway.map((e) => e.name)
  const events = d?.approaches.filter((e) => ends.includes(e.end)) ?? []
  const places = (d?.places ?? []).filter((p) => p.airport === a.code && p.runway === ends.join('/'))
  return (
    <div className="airport">
      <p>
        {a.name} ·{' '}
        <a href={'https://ourairports.com/airports/' + a.code + '/'} target="_blank" rel="noreferrer">
          OurAirports
        </a>
      </p>
      <p>
        <a href="https://www.adsb.lol/docs/privacy-license" target="_blank" rel="noreferrer">
          adsb.lol · ODbL
        </a>{' '}
        · {d?.at ? Math.max(0, Math.floor((now - d.at) / 1000)) + ' s ago' : d ? 'No recent observation' : 'Checking receivers'}.
        Coverage varies. Not for navigation.
      </p>
      {d?.error && <p>Feed unavailable or rate limited. Older readings fade away.</p>}
      <RunwayMap a={a} planes={d?.planes ?? empty} select={select} active={active} />
      <div className="runways" role="group" aria-label="Select runway">
        {a.runways.map((r, i) => (
          <button key={r[0].name} aria-pressed={active === i} onClick={() => select(i)}>
            {r.map((e) => e.name).join('/')}
          </button>
        ))}
      </div>
      <h3>Recent approaches · {ends.join('/')}</h3>
      {!!events.length && (
        <p>
          {events.length} observed in the last 24 hours. Showing the latest {Math.min(12, events.length)}.
        </p>
      )}
      {!!d?.start && (
        <p>
          Watching since {new Date(d.start).toLocaleString()}. Last 24 hours, only while sampled. An approach does not confirm a
          landing.
        </p>
      )}
      {events.length ? (
        events
          .slice(-12)
          .reverse()
          .map((e, i) => (
            <span key={i}>
              {' '}
              {e.end} · {ago(e.at, now)}{' '}
            </span>
          ))
      ) : (
        <p>No confirmed approaches in the observed samples.</p>
      )}
      <h3>Places to watch</h3>
      {places.length ? (
        places.map((p) => (
          <p key={p.name}>
            <a href={p.source} rel="noreferrer" target="_blank">
              {p.name}
            </a>{' '}
            · {p.light}. {p.access}
          </p>
        ))
      ) : (
        <p>No approved viewing place for this runway.</p>
      )}
      <h3>Aircraft observed within 20 nautical miles</h3>
      <p>Positions interpolate between readings. The map is centred on the runways. Heights above sea level.</p>
      {d && !d.planes.some((p) => now - p.at < 90000) && <p>No recent public positions. This does not mean the sky is empty.</p>}
      {d?.planes
        .filter((p) => now - p.at < 90000)
        .map((p) => (
          <p key={p.call}>
            <b>{p.call}</b> · {p.type} · {Math.round(p.feet)} ft · {Math.round(p.speed)} kt ·{' '}
            {Math.max(0, Math.floor((now - p.at) / 1000))} s ago
          </p>
        ))}
    </div>
  )
}
