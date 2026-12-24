import { LENSES } from '@/lib/lenses'
import { type Lens } from '@/lib/live/types'
import type { Screens } from './App'
import { SEATS } from './Landing'
import { OtherModes } from './OtherModes'
import { Search } from './Search'
import { Held } from './Together'
import { usePopover } from './usePopover'
/** What each mode looks for, and what its one lamplight button opens. Sky and weather open a seat instead. */
const WORDS: Record<Lens, { one: string; more: string; open: string }> = {
  sky: { one: 'Find a place', more: 'More places', open: 'Why this place' },
  weather: { one: 'Find a place', more: 'More places', open: 'Why this place' },
  internet: { one: 'Find a country', more: 'More countries', open: 'See the evidence' },
  electricity: { one: 'Find a country', more: 'More countries', open: 'See the evidence' },
  flights: { one: 'Find an airport', more: 'More airports', open: 'See the runways' },
  radio: { one: 'Find a city', more: 'More cities', open: 'Listen' },
  air: { one: 'Find a city', more: 'More cities', open: 'See the evidence' },
}
const countries = new Intl.DisplayNames('en', { type: 'region', fallback: 'code' })
const landOf = (lens: Lens, sub: string) => (lens === 'radio' && /^[A-Z]{2}$/.test(sub) ? countries.of(sub) : sub)
/** One mode: one answer on the left, the planet on the right, and one thing to press. */
export function Home(p: Screens['Home']) {
  const { rows, sky, choose, lens, topic, setTopics, setPicked, spot, none, lead, facts, empty, picked, follow, setFollow } = p
  const { onPlace, cond, loaded, noGl, enter, openSheet, chart, sheet, rest, strip, together, toFront, view, setView } = p
  const led = together.led,
    words = WORDS[lens],
    topics = LENSES.find((l) => l.id === lens)!.topics,
    near = lens === 'air' && topic === 'near' && !picked
  const { open, setOpen, panel, button, close } = usePopover()
  return (
    <section className="home mode" aria-hidden={sky} inert={sky}>
      <header className="top">
        <button className="mark" onClick={toFront} disabled={led || !!together.invite} aria-label="Sill, back to your sky">
          <Mark />
          Sill
        </button>
        <OtherModes {...p} current={lens} />
      </header>

      <div className="answer" id="choose">
        {topics.length > 1 && (
          <div className="topics" role="group" aria-label="What to rank">
            {topics.map((t) => (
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
            {spot?.sub && <li className="land">{landOf(lens, spot.sub)}</li>}
            {facts.map((f, i) => (
              <li key={i} className={i ? undefined : 'main'}>
                {f}
              </li>
            ))}
          </ul>
        )}
        {empty && <p className="note">{empty}</p>}
        {near && !follow && (
          <Held on={led}>
            <Search inline onPick={(r) => choose(r.lat, r.lon, r.name, r.country)} label="Type your city" />
          </Held>
        )}
        <Held on={led}>{chart}</Held>
        {noGl && (
          <p className="note">This browser has WebGL turned off, so the globe and skies cannot be drawn. The live readings still work.</p>
        )}
        {spot && (
          <div className="go">
            {onPlace ? (
              <>
                <div className="sit">
                  <div className="flip" data-v={view === 'window' ? 'garden' : 'window'} role="group" aria-label="Where to sit">
                    {SEATS.map(([v, label]) => (
                      <button key={v} aria-pressed={view === v} disabled={led} onClick={() => setView(v)}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <button className="press" disabled={!cond || !loaded || noGl || led} onClick={() => void enter(view)}>
                    Sit down
                  </button>
                </div>
                <button className="quiet" onClick={openSheet} aria-expanded={sheet}>
                  {words.open}
                </button>
              </>
            ) : (
              <button className="press" onClick={openSheet} aria-expanded={sheet}>
                {words.open}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="ledge">
        <div className="place">
        {!picked && rest.length > 1 && (
          <p className="now">
            Next: {rest.slice(0, 3).map((r) => r.name).join(', ')}
          </p>
        )}
        <p className="from">
          <button ref={button} disabled={led} aria-expanded={open} aria-controls="places" onClick={() => setOpen(!open)}>
            {words.more}
          </button>
          {picked && !led && <button onClick={() => setPicked(null)}>Back to the top answer</button>}
          {near && follow && (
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
          )}
        </p>
        </div>
        <div className="side">
          <Held on={led}>{strip}</Held>
          {!onPlace && lens !== 'flights' && lens !== 'radio' && <Scale lens={lens} />}
        </div>
      </div>

      {open && !led && (
        <div
          className="cities"
          id="places"
          ref={panel}
          role="dialog"
          aria-label={words.more}
          onKeyDown={(e) => e.key === 'Escape' && !e.defaultPrevented && close()}
        >
          <Search
            choices={lens === 'flights' || lens === 'radio' ? rows : undefined}
            onPick={(r) => {
              choose(r.lat, r.lon, r.name, r.country)
              close()
            }}
            label={words.one}
          />
          {rest.length > 0 && (
            <>
              <h2>Next in the ranking</h2>
              <ol>
                {rest.map((r) => (
                  <li key={r.key}>
                    <button
                      onClick={() => {
                        setPicked(r)
                        close()
                      }}
                    >
                      <b>{r.name}</b>
                      <small>{r.value}</small>
                    </button>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      )}
    </section>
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
