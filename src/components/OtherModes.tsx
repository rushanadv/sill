import { useRef } from 'react'
import { LENSES } from '@/lib/lenses'
import type { Lens } from '@/lib/live/types'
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
export function OtherModes({ explore, digest, noGl, loaded, together, mine, link, leaveOn, cam, openSheet }: Screens['Landing']) {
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
                <button onClick={then(() => explore(l.id))}>
                  <b>{l.label}</b>
                  <span>{SHOWS[l.id]}</span>
                  <small>{digest[l.id]}</small>
                </button>
              </li>
            ))}
          </ul>
          <ul className="ways">
            {!noGl && !together.id && (
              <li>
                <button disabled={!loaded} onClick={then(leaveOn)}>
                  Leave it on
                </button>
                <p>Fill the screen and drift to a new sky every five minutes.</p>
              </li>
            )}
            {!together.id && (
              <li>
                <button onClick={then(() => together.open(mine))}>Sit together</button>
                <p>Up to eight people under the same sky.</p>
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
