import { useEffect, useRef, useState } from 'react'
import type { Report } from '@/lib/satellites'
import { clock, skyCss } from '@/lib/words'
import type { View } from '@/lib/types'
import type { Screens } from './App'
import { Dome } from './Dome'
import { Mark } from './Home'
import { OtherModes } from './OtherModes'
import { Search } from './Search'
import { useOrbits } from './useOrbits'
/** The same six kinds the full list uses, in fewer words. */
const KINDS = ['photograph the Earth', 'watch the weather', 'carry people', 'help you navigate', 'carry the internet', 'do everything else']
const SEATS: [View, string][] = [
  ['window', 'Window sill'],
  ['garden', 'Garden'],
]
/** The first page is the window itself. The city is written on the glass, and everything to press lies on the ledge below. */
export function Landing(p: Screens['Landing']) {
  const { sky, spot, home, atHome, facts, failed, cond, loaded, noGl, pic, offset, pass, passHidden, elsewhere, engine, satOpen } = p
  const { stage, view, perched, lit, up } = p
  const [report, setReport] = useState<Report | null | undefined>(),
    [picking, setPicking] = useState(false),
    [status, setStatus] = useState(''),
    [wiped, setWiped] = useState(false)
  const panel = useRef<HTMLDivElement>(null),
    asked = useRef<HTMLButtonElement>(null)
  useOrbits(loaded && spot && stage === 'globe' && !sky && !satOpen ? spot : null, engine, setReport, true)
  const above = report?.totals.reduce((a, b) => a + b, 0) ?? 0,
    count = above ? above.toLocaleString('en') : null,
    /** Part of the catalogue did not answer, so the count is only a floor. */
    part = !!report?.missing.length,
    name = spot?.name ?? 'your city',
    ready = !!cond && loaded && !noGl,
    glass = perched && lit && view === 'window'
  useEffect(() => {
    if (!glass || wiped) return
    const t = setInterval(() => (engine.current?.wiped ?? 0) > 0.6 && setWiped(true), 400)
    return () => clearInterval(t)
  }, [glass, wiped, engine])
  useEffect(() => {
    if (!picking) return
    if (matchMedia('(pointer: fine)').matches) panel.current?.querySelector('input')?.focus()
    const off = (e: PointerEvent) => {
      const at = e.target as Node
      if (!panel.current?.contains(at) && !asked.current?.contains(at)) setPicking(false)
    }
    addEventListener('pointerdown', off)
    return () => removeEventListener('pointerdown', off)
  }, [picking])
  const shut = () => {
      setPicking(false)
      setStatus('')
      asked.current?.focus({ preventScroll: true })
    },
    station = pass
      ? `Space Station ${passHidden ? 'passes' : 'visible'} at ${clock(pass.start, offset)}${passHidden ? ', behind cloud' : ''}`
      : null
  return (
    <section
      className={`home front ${glass ? 'on-glass' : ''} ${up ? 'is-up' : ''} ${noGl ? 'flat' : ''}`}
      data-seat={view}
      aria-hidden={sky}
      inert={sky}
    >
      {noGl ? (
        <img key="flat" className="flat-view" src={`/views/${pic}-${view}.webp`} alt="" width={420} height={520} />
      ) : (
        <img key="mist" className="misted" src="/views/meteors-window.webp" alt="" width={420} height={520} />
      )}
      <header className="top">
        <p className="mark">
          <Mark />
          Sill
        </p>
        <OtherModes {...p} />
      </header>

      <div className="title" id="choose">
        <h1 className={name.length > 11 ? 'long' : ''}>
          {up ? (
            <>
              {part && count && <span className="least">At least </span>}
              <span className="count">{count ?? 'Counting'}</span> <span className="rest-of">satellites above {name}, right now</span>
            </>
          ) : (
            <>
              <span className="sr">The sky over </span>
              <span className="name" key={spot?.key ?? 'you'}>
                {spot?.name ?? 'Sill'}
              </span>
            </>
          )}
        </h1>
        {up && (
          <>
            <div className="overhead">
              <Dome report={report} tint={cond ? skyCss(cond.sunAlt, cond.cloud) : '#101e3a'} />
              <ul>
                {KINDS.map((r, i) =>
                  report?.totals[i] ? (
                    <li key={r}>
                      <b>{report.totals[i].toLocaleString('en')}</b> {r}
                    </li>
                  ) : null,
                )}
              </ul>
            </div>
            <p className="note">
              {part
                ? 'Part of the satellite catalogue is not answering, so many more are up there than this.'
                : station ?? (report === null ? 'The orbit data is not answering.' : 'The circle is your whole sky: straight up in the middle, the horizon at the edge.')}
            </p>
            <div className="go">
              <button className="press" onClick={() => p.setUp(false)}>
                Back down to the {view === 'garden' ? 'garden' : 'window'}
              </button>
              <button className="quiet" aria-expanded={satOpen} onClick={() => p.setSatOpen(true)}>
                See the list
              </button>
            </div>
          </>
        )}
      </div>

      {glass && !wiped && !picking && (
        <p className="hint" aria-hidden="true">
          Wipe the glass
        </p>
      )}

      {!up && (
        <div className="ledge">
          <div className="place">
            <p className="now">
              The real sky over <b>{name}</b>, right now
            </p>
            <ul className="facts" key={`f${spot?.key}`}>
              {facts.map((f, i) => (
                <li key={i} className={i ? undefined : 'main'}>
                  {f}
                </li>
              ))}
              {!facts.length && <li>{failed ? 'The forecast did not load. Try another city.' : 'Reading the sky there.'}</li>}
            </ul>
            <p className="from">
              <button ref={asked} aria-expanded={picking} aria-controls="cities" onClick={() => setPicking(!picking)}>
                Look out from any city
              </button>
              {!atHome && home && <button onClick={p.goHome}>Back to {home.name}</button>}
            </p>
          </div>

          <div className="sit">
            <div className="flip" data-v={view === 'window' ? 'garden' : 'window'} role="group" aria-label="Where to sit">
              {SEATS.map(([v, label]) => (
                <button key={v} aria-pressed={view === v} onClick={() => p.swap(v)}>
                  {label}
                </button>
              ))}
            </div>
            <button className="press" disabled={!ready} onClick={() => void p.enter(view)}>
              Sit down
            </button>
          </div>

          <button className="lookup" disabled={!spot} onClick={() => (noGl ? p.setSatOpen(true) : p.setUp(true))}>
            <span>
              <b>{count ? `${part ? 'At least ' : ''}${count} satellites` : 'Satellites'}</b> above {atHome ? 'you' : name}
              <small>{station ?? (report === null ? 'Orbits are not answering' : 'Look up')}</small>
            </span>
            <span className="eye" aria-hidden="true">
              <Dome report={report} tint={cond ? skyCss(cond.sunAlt, cond.cloud) : '#101e3a'} />
            </span>
          </button>
        </div>
      )}

      {picking && !up && (
        <div
          className="cities"
          id="cities"
          ref={panel}
          role="dialog"
          aria-label="Look out from any city"
          onKeyDown={(e) => e.key === 'Escape' && !e.defaultPrevented && shut()}
        >
          <Search
            label="Type any city on Earth"
            onPick={(r) => {
              p.choose(r.lat, r.lon, r.name, r.country)
              shut()
            }}
          />
          {elsewhere.length > 0 && (
            <>
              <h2>Worth a look this minute</h2>
              <ul>
                {elsewhere.map(({ row, what }) => (
                  <li key={row.key}>
                    <button
                      aria-pressed={row.key === spot?.key}
                      onClick={() => {
                        p.setPicked(row)
                        shut()
                      }}
                    >
                      <b>{row.name}</b>
                      <small>{what}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mine">
            {atHome || !spot ? (
              <button
                onClick={() => {
                  setStatus('Waiting for your permission.')
                  void p.locate().then((s) => (s ? setStatus(s) : shut()))
                }}
              >
                Use my location
              </button>
            ) : (
              <button
                onClick={() => {
                  p.settle({ name: spot.name, country: spot.sub, lat: spot.lat, lon: spot.lon })
                  shut()
                }}
              >
                Make {spot.name} my city
              </button>
            )}
            <span role="status">{status || (atHome && home?.guessed ? `${home.name} is a guess from your clock` : '')}</span>
          </div>
        </div>
      )}
    </section>
  )
}
