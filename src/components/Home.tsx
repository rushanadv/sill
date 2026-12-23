import { writeSky } from '@/lib/skyLink'
import { journeys, type Journey } from '@/lib/journey'
import { credit } from '@/lib/windowCamera'
import { LENSES } from '@/lib/lenses'
import { type Lens, type SpacePayload } from '@/lib/live/types'
import type { View } from '@/lib/types'
import { ago } from '@/lib/words'
import { Search } from './Search'
import type { Screens } from './App'
import { CopyLink, Held } from './Together'
export function Home({
  rows,
  satOpen,
  setSatOpen,
  journey,
  setJourney,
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
}: Screens['Home']) {
  const led = together.led,
    alone = !together.state && !together.invite
  return (
    <>
      <section className="home" aria-hidden={sky} inert={sky}>
        <header className="top">
          <button className="mark" onClick={toFront} disabled={led || !!together.invite} aria-label="Sill, back to your sky">
            <Mark />
            Sill
          </button>
          <Held on={led}>
          <Search
            choices={lens === 'flights' || lens === 'radio' ? rows : undefined}
            onPick={(r) => choose(r.lat, r.lon, r.name, r.country)}
            label={
              lens === 'internet' || lens === 'electricity'
                ? 'Find a country'
                : lens === 'flights'
                  ? 'Find an airport'
                  : lens === 'air' || lens === 'radio'
                    ? 'Find a city'
                    : 'Find a place'
            }
          />
          </Held>
        </header>

        <div className="say" id="choose">
          {LENSES.find((l) => l.id === lens)!.topics.length > 1 && (
            <div className="topics" role="group" aria-label="What to rank">
              {LENSES.find((l) => l.id === lens)!.topics.map((t) => (
                <button
                  key={t.id}
                  disabled={led}
                  aria-pressed={t.id === topic}
                  onClick={() => {
                    setTopics((q) => ({ ...q, [lens]: t.id }))
                    setPicked(null)
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
          <h1 className={(spot?.name ?? none[1]).length > 12 ? 'long' : ''}>
            <span className="lead">{spot ? lead : none[0]}</span>{' '}
            <span className="where" key={`${lens}${spot?.key ?? 'none'}`}>
              {spot ? spot.name : none[1]}
            </span>
          </h1>
          {(facts.length > 0 || spot?.sub) && (
            <ul className="facts" key={`f${lens}${spot?.key}`}>
              {spot?.sub && <li className="land">{spot.sub}</li>}
              {facts.map((f, i) => (
                <li key={i} className={i ? undefined : 'main'}>
                  {f}
                </li>
              ))}
            </ul>
          )}
          {empty && <p className="note">{empty}</p>}
          {lens === 'air' &&
            topic === 'near' &&
            !picked &&
            (follow ? (
              <p className="also">
                <button
                  disabled={led}
                  onClick={() => {
                    setFollow(null)
                    try {
                      localStorage.removeItem('follow')
                    } catch {}
                  }}
                >
                  Follow a different city
                </button>
              </p>
            ) : (
              <Held on={led}>
              <Search inline onPick={(r) => choose(r.lat, r.lon, r.name, r.country)} label="Type your city" />
              </Held>
            ))}

          {onPlace && spot && (
            <div className="doors">
              {(['garden', 'window'] as View[]).map((v) => (
                <button key={v} className={`door ${v}`} disabled={!cond || !loaded || noGl || led} onClick={() => void enter(v)}>
                  <span className="pic" aria-hidden="true">
                    <img src={`/views/${pic}-${v}.webp`} alt="" width={420} height={520} />
                    {v === 'window' && <b />}
                  </span>
                  <span className="cap">{v === 'garden' ? 'Sit in the garden' : 'Stay by the window'}</span>
                </button>
              ))}
              {cam && (
                <div className={`door real ${cam.kind}`}>
                  <button onClick={openSheet}>
                    <span className="pic" aria-hidden="true">
                      <img
                        key={cam.id}
                        src={cam.img}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => setDud((q) => new Set(q).add(cam.id))}
                      />
                    </span>
                    <span className="cap">See the real camera</span>
                    <small>
                      {cam.km} km away, {ago(cam.taken ?? 0, now || Date.now())}
                    </small>
                  </button>
                  <a href={cam.link} target="_blank" rel="noreferrer">
                    {credit(cam)}
                  </a>
                </div>
              )}
            </div>
          )}
          {lens === 'sky' && !noGl && alone && (
            <div className="leave-on">
              <select aria-label="Journey" value={journey ?? 'best'} onChange={(e) => setJourney(e.target.value as Journey)}>
                {Object.entries(journeys).map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </select>
              <button
                disabled={!loaded}
                onClick={() => {
                  setJourney(journey ?? 'best')
                  setAmbient(true)
                  void document.documentElement.requestFullscreen?.().catch(() => {})
                }}
              >
                Leave it on
              </button>
              <a
                href={
                  './' + writeSky({ lens: 'sky', topic: 'aurora', view: 'globe', place: null, time: null, journey: journey ?? 'best' })
                }
                target="_blank"
                rel="noreferrer"
                aria-label="Open journey link in a new tab"
              >
                Link
              </a>
            </div>
          )}
          <Held on={led}>{chart}</Held>
          {noGl && (
            <p className="note">
              This browser has WebGL turned off, so the globe and skies cannot be drawn. The live readings still work.
            </p>
          )}
          <p className="also">
            {spot && (
              <>
              <button onClick={openSheet} aria-expanded={sheet}>
                {lens === 'flights'
                  ? 'Runways and approaches'
                  : lens === 'radio'
                    ? 'Listen and see coverage'
                    : onPlace
                      ? 'Why this place'
                      : 'See the evidence'}
              </button>
              <button aria-expanded={satOpen} onClick={() => setSatOpen(true)}>
                What could see this place
              </button>
              {picked && !led && <button onClick={() => setPicked(null)}>Back to the top answer</button>}
              </>
            )}
              <CopyLink link={() => link()} label="Share this sky" />
              {alone && <button onClick={() => together.open(mine)}>Sit together</button>}
          </p>
          {rest.length > 0 && (
            <ol className="rest" aria-label="Next in the ranking" start={2}>
              {rest.map((r) => (
                <li key={r.key}>
                  <button disabled={led} onClick={() => setPicked(r)}>
                    <b>{r.name}</b>
                    <small>{r.value}</small>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="low">
          <nav className="modes" aria-label="What to look at">
            {LENSES.map((l) => (
              <button key={l.id} aria-pressed={l.id === lens} disabled={led} onClick={() => go(l.id)}>
                <strong>{l.label}</strong>
                <small>{digest[l.id]}</small>
              </button>
            ))}
          </nav>
          <div className="side">
            {lens === 'sky' && topic === 'aurora' && space && <Wind s={space} />}
            <Held on={led}>{strip}</Held>
            {!onPlace && lens !== 'flights' && lens !== 'radio' && <Scale lens={lens} />}
          </div>
        </div>
      </section>
    </>
  )
}
/** What is on its way from the Sun, in one breath. */
function Wind({ s }: { s: SpacePayload }) {
  const w = s.wind,
    b = w?.bz
  if (!w && !s.power) return null
  return (
    <p className="wind">
      {w?.speed != null && (
        <>
          Solar wind <b>{w.speed} km/s</b>
        </>
      )}
      {b != null &&
        (Math.abs(b) < 1 ? (
          <>, field close to zero</>
        ) : (
          <>
            , field{' '}
            <b>
              {Math.abs(b)} nT {b < 0 ? 'south' : 'north'}
            </b>
            {b < -3 ? ', which feeds the aurora' : b > 0 ? ', which holds it back' : ''}
          </>
        ))}
      {w ? '. ' : ''}
      {s.storm && (
        <>
          NOAA has a{' '}
          <b>
            G{s.storm.level} storm {s.storm.kind}
          </b>{' '}
          out.
        </>
      )}
    </p>
  )
}
function Scale({ lens }: { lens: Lens }) {
  const s = {
    internet: ['Lights dim and turn red as signals fall', 'usual', 'lost'],
    electricity: ['Grams of CO₂ per kWh', '30, clean', '650, dirty'],
    air: ['Fine dust, µg/m³', '5', '250'],
  }[lens as 'internet' | 'electricity' | 'air']
  return (
    <figure className={`scale ${lens}`}>
      <figcaption>{s[0]}</figcaption>
      <i />
      <div>
        <span>{s[1]}</span>
        <span>{s[2]}</span>
      </div>
    </figure>
  )
}
export const Mark = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path d="M4 21V11a8 8 0 0 1 16 0v10Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path
      d="M7.6 17.5c1-6 2.6 1 4.2-5.2s2.600 1.400 4.600-3.800"
      fill="none"
      stroke="var(--glow)"
      strokeWidth="1.900"
      strokeLinecap="round"
    />
  </svg>
)
