import { useState } from 'react'
import type { Report } from '@/lib/satellites'
import { clock, skyCss } from '@/lib/words'
import type { View } from '@/lib/types'
import type { Screens } from './App'
import { Dome } from './Dome'
import { Mark } from './Home'
import { Search } from './Search'
import { useOrbits } from './useOrbits'
/** The first page: one sky, three ways to look at it, and a few other windows that are worth a look now. */
export function Landing({
  sky,
  spot,
  home,
  atHome,
  lead,
  facts,
  failed,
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
  goHome,
}: Screens['Landing']) {
  const [report, setReport] = useState<Report | null | undefined>(),
    [status, setStatus] = useState('')
  useOrbits(loaded && spot && stage === 'globe' && !satOpen ? spot : null, engine, setReport, true)
  const above = report?.totals.reduce((a, b) => a + b, 0) ?? 0,
    where = atHome ? 'you' : (spot?.name ?? 'you'),
    ready = !!cond && loaded && !noGl
  return (
    <section className="home front" aria-hidden={sky} inert={sky}>
      <header className="top">
        <p className="mark">
          <Mark />
          Sill
        </p>
        <button className="onward" onClick={explore}>
          Explore the planet
          <svg viewBox="0 0 20 12" width="20" height="12" aria-hidden="true">
            <path d="M0 6h18M13 1l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </header>

      <div className="say" id="choose">
        <h1 className={(spot?.name ?? '').length > 12 ? 'long' : ''}>
          <span className="lead">{lead}</span>{' '}
          <span className="where" key={spot?.key ?? 'you'}>
            {spot?.name ?? 'you'}
          </span>
        </h1>
        <ul className="facts" key={`f${spot?.key}`}>
          {facts.map((f, i) => (
            <li key={i} className={i ? undefined : 'main'}>
              {f}
            </li>
          ))}
          {!facts.length && <li>{failed ? 'The forecast for this spot did not load. Try another city.' : 'Reading the sky there.'}</li>}
        </ul>

        <div className="whose">
          <Search
            label="Find any city"
            onPick={(r) => {
              setStatus('')
              choose(r.lat, r.lon, r.name, r.country)
            }}
          />
          {atHome || !spot ? (
            <button
              onClick={() => {
                setStatus('Waiting for your permission.')
                void locate().then(setStatus)
              }}
            >
              Use my location
            </button>
          ) : (
            <>
              <button onClick={() => settle({ name: spot.name, country: spot.sub, lat: spot.lat, lon: spot.lon })}>Make this my city</button>
              {home && <button onClick={goHome}>Back to {home.name}</button>}
            </>
          )}
        </div>
        <p className="hint" role="status">
          {status || (atHome && home?.guessed ? 'Guessed from your clock.' : '')}
        </p>

        <div className={`doors ${(cond?.cloud ?? 0) > 0.7 ? 'dull' : ''}`}>
          {(['window', 'garden'] as View[]).map((v) => (
            <button key={v} className={`door ${v}`} disabled={!ready} onClick={() => void enter(v)}>
              <span className="pic" aria-hidden="true">
                <img src={`/views/${pic}-${v}.webp`} alt="" width={420} height={520} />
              </span>
              <span className="cap">{v === 'garden' ? 'Sit in the garden' : atHome ? 'Look out your window' : 'Look out the window'}</span>
            </button>
          ))}
          <button className="door above" disabled={!spot} aria-expanded={satOpen} onClick={() => setSatOpen(true)}>
            <span className="pic" aria-hidden="true">
              <Dome report={report} tint={cond ? skyCss(cond.sunAlt, cond.cloud) : '#101e3a'} />
            </span>
            <span className="cap">{above ? `${above.toLocaleString('en')} satellites above ${where}` : `Satellites above ${where}`}</span>
            <small>
              {pass
                ? `Space Station ${passHidden ? 'passes' : 'visible'} at ${clock(pass.start, offset)}${passHidden ? ', behind cloud' : ''}`
                : report === null
                  ? 'Orbits are not answering'
                  : above
                    ? 'Live estimate'
                    : 'Working out the orbits'}
            </small>
          </button>
        </div>
        {noGl && (
          <p className="note">This browser has WebGL turned off, so the globe and skies cannot be drawn. The live readings still work.</p>
        )}
        {cam && (
          <p className="also">
            <button onClick={openSheet}>See a real camera {cam.km} km away</button>
          </p>
        )}
      </div>

      {elsewhere.length > 0 && (
        <div className="others">
          <h2>Other windows, right now</h2>
          <ul>
            {elsewhere.map(({ row, pic, what }) => (
              <li key={row.key}>
                <button aria-pressed={row.key === spot?.key} onClick={() => setPicked(row)}>
                  <img src={`/views/${pic}-window.webp`} alt="" width={420} height={520} />
                  <span>
                    <b>{row.name}</b>
                    <small>{what}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
