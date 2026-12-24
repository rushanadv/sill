import { useRef, useState } from 'react'
import { journeys, type Journey } from '@/lib/journey'
import { LENSES } from '@/lib/lenses'
import type { Lens } from '@/lib/live/types'
import { writeSky } from '@/lib/skyLink'
import type { Screens } from './App'
import { CopyLink } from './Together'
const SHOWS: Record<Lens, string> = {
  sky: 'Aurora, clear nights and meteors',
  weather: 'Rain and snow on the move',
  internet: 'Countries dropping offline',
  electricity: 'How clean the power is',
  flights: 'Aircraft near 30 airports',
  radio: 'Stations from any city',
  air: 'Fine dust, rising and falling',
}
/** Everything that is not a window lives behind one button: seven ways to see the planet, and a few ways to stay. */
type Needs = Pick<
  Screens['Landing'],
  'explore' | 'digest' | 'noGl' | 'loaded' | 'together' | 'mine' | 'link' | 'leaveOn' | 'cam' | 'openSheet' | 'setSatOpen' | 'spot'
>
export function OtherModes({ explore, digest, noGl, loaded, together, mine, link, leaveOn, cam, openSheet, setSatOpen, spot, current }: Needs & { current?: Lens }) {
  const [kind, setKind] = useState<Journey>('best'),
    alone = !together.id && !together.state && !together.invite
  const box = useRef<HTMLDialogElement>(null),
    ask = useRef<HTMLButtonElement>(null),
    then = (f: () => void) => () => {
      box.current?.close()
      f()
    }
  return (
    <>
      <button className="more" ref={ask} aria-haspopup="dialog" onClick={() => box.current?.showModal()}>
        Other modes
        <i aria-hidden="true" />
      </button>
      <dialog className="modes-all" ref={box} aria-label="Other modes" onClick={(e) => e.target === box.current && box.current?.close()}>
        <div className="sheet-in">
          <header>
            <h2>Other modes</h2>
            <button className="more" onClick={() => box.current?.close()}>
              Close
            </button>
          </header>
          <ul className="planet">
            {LENSES.map((l) => (
              <li key={l.id}>
                <button disabled={together.led} aria-current={l.id === current ? 'page' : undefined} onClick={then(() => explore(l.id))}>
                  <b>{l.label}</b>
                  <span>{SHOWS[l.id]}</span>
                  <small>{digest[l.id]}</small>
                </button>
              </li>
            ))}
          </ul>
          <ul className="ways">
            {!noGl && alone && (
              <li>
                <button disabled={!loaded} onClick={then(() => leaveOn(kind))}>
                  Leave it on
                </button>
                <p>Fill the screen and drift to a new sky every five minutes.</p>
                <div className="journey-pick">
                  <select aria-label="Journey" value={kind} onChange={(e) => setKind(e.target.value as Journey)}>
                    {Object.entries(journeys).map(([id, title]) => (
                      <option key={id} value={id}>
                        {title}
                      </option>
                    ))}
                  </select>
                  <a
                    href={'./' + writeSky({ lens: 'sky', topic: 'aurora', view: 'globe', place: null, time: null, journey: kind })}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open this journey in a new tab"
                  >
                    New tab
                  </a>
                </div>
              </li>
            )}
            {alone && (
              <li>
                <button onClick={then(() => together.open(mine))}>Sit together</button>
                <p>Up to eight people under the same sky.</p>
              </li>
            )}
            {current && spot && (
              <li>
                <button onClick={then(() => setSatOpen(true))}>Satellites above</button>
                <p>What could see {spot.name} right now.</p>
              </li>
            )}
            {cam && (
              <li>
                <button onClick={then(() => ask.current && openSheet({ currentTarget: ask.current }))}>Real camera</button>
                <p>A public camera {cam.km} km from here.</p>
              </li>
            )}
            <li>
              <CopyLink link={() => link()} label="Share this sky" />
              <p>A link to this place, as you see it.</p>
            </li>
          </ul>
        </div>
      </dialog>
    </>
  )
}
