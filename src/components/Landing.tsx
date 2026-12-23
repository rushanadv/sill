import { useState } from 'react'
import type { Report } from '@/lib/satellites'
import { clock, skyCss } from '@/lib/words'
import { LENSES } from '@/lib/lenses'
import type { View } from '@/lib/types'
import type { Screens } from './App'
import { Dome } from './Dome'
import { Mark } from './Home'
import { Search } from './Search'
import { CopyLink } from './Together'
import { useOrbits } from './useOrbits'
/** The first page. Things to do along the top, one sky in the middle, and the rest of the planet on a shelf below. */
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
  digest,
  together,
  mine,
  link,
  leaveOn,
}: Screens['Landing']) {
  const [report, setReport] = useState<Report | null | undefined>(),
    [status, setStatus] = useState('')
  useOrbits(loaded && spot && stage === 'globe' && !sky && !satOpen ? spot : null, engine, setReport, true)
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
        <nav className="acts" aria-label="Do more">
          {!noGl && !together.id && (
            <button disabled={!loaded} onClick={leaveOn}>
              Leave it on
            </button>
          )}
          {!together.id && <button onClick={() => together.open(mine)}>Sit together</button>}
          <CopyLink link={() => link()} label="Share" />
        </nav>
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
          {cam && (
            <li>
              <button onClick={openSheet}>Real camera, {cam.km} km away</button>
            </li>
          )}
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
          <p className="hint" role="status">
            {status || (atHome && home?.guessed ? 'Guessed from your clock' : '')}
          </p>
        </div>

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
      </div>

      <div className="shelf">
        {elsewhere.length > 0 && (
          <div className="others">
            <h2>Other windows</h2>
            <ul>
              {elsewhere.map(({ row, pic, what }) => (
                <li key={row.key}>
                  <button aria-pressed={row.key === spot?.key} onClick={() => setPicked(row)}>
                    <img src={`/views/${pic}-window.webp`} alt="" width={420} height={520} />
                    <span>
                      <b title={row.name}>{row.name}</b>
                      <small>{what}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <nav className="planet" aria-label="The planet, live">
          <h2>The planet, live</h2>
          <ul>
            {LENSES.map((l) => (
              <li key={l.id}>
                <button onClick={() => explore(l.id)}>
                  <b>{l.label}</b>
                  <small title={digest[l.id]}>{digest[l.id]}</small>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </section>
  )
}
