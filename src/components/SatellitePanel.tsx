import { useEffect, useState, useRef } from 'react'
import { mission, roles, type Report, type Site, type Track } from '@/lib/satellites'
import type { Engine } from '@/gl/engine'
import { compass } from '@/lib/astro'
import { ago } from '@/lib/words'
import type { Row } from '@/lib/lenses'
import { useOrbits } from './useOrbits'

function Reading({ s }: { s: Track }) {
  const info = mission(s.name)
  return (
    <li>
      <strong>{s.name}</strong> · {Math.round(s.alt)}° {compass(s.az)} · {Math.round(s.height)} km high
      <small>
        <a href={'https://celestrak.org/satcat/table-satcat.php?CATNR=' + s.id} target="_blank" rel="noreferrer">
          CelesTrak
        </a>{' '}
        · Epoch {new Date(s.epoch).toISOString().slice(0,16).replace('T',' ')} UTC
      </small>
      {info ? (
        <>
          <p>
            {s.covers ? 'Could see you' : 'Outside the estimated strip'} · {info.swath} km swath
          </p>
          <a href={info.link} target="_blank" rel="noreferrer">
            {info.owner} · {info.purpose} · {info.detail} m detail
          </a>
          <small>
            Next rise{' '}
            {s.next
              ? new Date(s.next).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })
              : 'not found within 24 hours'}{' '}
            · SGP4 estimate
          </small>
        </>
      ) : (
        s.role < 2 && <small>Viewing range unknown</small>
      )}
    </li>
  )
}
export function SatellitePanel({
  spot,
  engine,
  open,
  close,
}: {
  spot: Row
  engine: React.RefObject<Engine | null>
  open: boolean
  close: () => void
}) {
  const [local, setLocal] = useState<(Site & { name: string }) | null>(null)
  const [status, setStatus] = useState(''),
    [q, setQ] = useState(''),
    [cities, setCities] = useState<(string | number)[][]>([])
  const [result, setResult] = useState<Report | null | undefined>()
  const focus = useRef<HTMLButtonElement>(null)
  const site = open && local ? local : spot
  useEffect(() => {
    if (!open) return
    focus.current?.focus()
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [open])
  useEffect(() => {
    let dead = false
    if (q.trim().length > 1)
      void import('@/data/cities.json').then((d) => {
        if (!dead) setCities(d.default.filter((c) => String(c[0]).toLowerCase().startsWith(q.trim().toLowerCase())).slice(0, 5))
      })
    else setCities([])
    return () => {
      dead = true
    }
  }, [q])
  useEffect(() => {
    if (!open || !local) return
    engine.current?.focus(local, 1)
    return () => engine.current?.focus(spot, spot.zoom)
  }, [local, open, engine]) // eslint-disable-line
  useEffect(() => setResult(undefined), [site.lat, site.lon, open])
  useOrbits(site, engine, (r) => open && setResult(r), open)
  if (!open) return null
  return (
    <aside className="evidence satellites" aria-label="What could see this place">
      <header>
        <h2>{site.name}</h2>
        <button ref={focus} className="link" onClick={close}>
          Close
        </button>
      </header>
      <div className="body">
        <button
          className="link"
          onClick={() => {
            if (!navigator.geolocation) {
              setStatus('Location unavailable. Choose a city.')
              return
            }
            setStatus('Waiting for location permission.')
            navigator.geolocation.getCurrentPosition(
              (p) => {
                setLocal({ name: 'Your location', lat: p.coords.latitude, lon: p.coords.longitude })
                setStatus('')
              },
              () => setStatus('Location unavailable. Choose a city.'),
              { timeout: 12000 },
            )
          }}
        >
          Use my location
        </button>
        {local && (
          <button className="link" onClick={() => setLocal(null)}>
            Return to {spot.name}
          </button>
        )}
        <p role="status">{status || 'Your coordinates stay in this browser.'}</p>
        <input aria-label="Find a city" placeholder="Find a city" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        {cities.map(([name, code, lat, lon]) => (
          <button
            key={String(name) + lat + lon}
            className="link"
            onClick={() => {
              setLocal({ lat: +lat, lon: +lon, name: String(name) })
              setQ('')
            }}
          >
            {name}, {code}
          </button>
        ))}
        <h3>Above you</h3>
        <p>
          Above the horizon. Public data does not show where cameras point. Ordinary cameras need daylight and clear sky. Radar does
          not. The bright arc in the circle is the ring of satellites that turn with the Earth.
        </p>
        {result === undefined ? (
          <p>Calculating orbits.</p>
        ) : !result ? (
          <p>Orbit data unavailable.</p>
        ) : (
          <>
            <p>
              <a href="https://celestrak.org/NORAD/elements/" target="_blank" rel="noreferrer">
                CelesTrak · Space-Track
              </a>{' '}
              · Retrieved {ago(result.fetched)}. SGP4 estimate at {new Date(result.at).toLocaleTimeString()}.
            </p>
            {!!result.missing.length && <p>Incomplete catalog. Missing {result.missing.join(', ')}.</p>}
            {!!result.skipped && <p>{result.skipped} old or invalid orbits excluded.</p>}
            {!local && (
              <p>Globe dots mark ground positions. Short lines show published swath widths. Coverage assumes a downward view.</p>
            )}
            {roles.map((label, i) => (
              <section key={label}>
                <h3>
                  {label} · {result.totals[i]}
                </h3>
                {i < 3 && (
                  <ul>
                    {result.above
                      .filter((s) => s.role === i)
                      .map((s) => (
                        <Reading key={s.id} s={s} />
                      ))}
                  </ul>
                )}
              </section>
            ))}
          </>
        )}
      </div>
    </aside>
  )
}
