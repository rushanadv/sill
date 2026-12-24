import { type Measured } from '@/lib/live/types'
import type { View } from '@/lib/types'
import { ago, clock, deg, hourScore } from '@/lib/words'
import { Night } from './Night'
import type { Screens } from './App'
import { CopyLink, Held } from './Together'
export function Seat({
  sky,
  spot,
  stage,
  leave,
  cam,
  sheet,
  setSheet,
  openSheet,
  lamp,
  setLamp,
  snd,
  toggleSound,
  view,
  swap,
  flying,
  pass,
  passHidden,
  at,
  facts,
  info,
  mode,
  speed,
  rate,
  hour,
  meas,
  passSky,
  land,
  fly,
  offset,
  forecast,
  cast,
  setHour,
  now,
  together,
  link,
  mine,
  front,
}: Screens['Seat']) {
  const led = together.led,
    alone = !together.state && !together.invite
  return (
    <>
      {sky && spot && (
        <section className="seat" aria-label={`Watching the sky over ${spot.name}`} inert={stage !== 'sky'}>
          <div className="seat-top">
            {led ? (
              <span />
            ) : (
              <button className="plain" onClick={() => void leave()}>
                <Arrow />
                {front ? 'Get up' : 'Back to the globe'}
              </button>
            )}
            <div className="tools">
              {cam && (
                <button
                  className="plain"
                  aria-expanded={sheet}
                  onClick={(e) => {
                    if (sheet) setSheet(false)
                    else openSheet(e)
                  }}
                >
                  Real camera
                </button>
              )}
              <button className="plain" aria-pressed={lamp} onClick={() => setLamp(!lamp)}>
                {lamp ? 'Lights on' : 'Lights off'}
              </button>
              <button className="plain" aria-pressed={snd} onClick={toggleSound}>
                {snd ? 'Sound on' : 'Sound off'}
              </button>
              <CopyLink className="plain" link={() => link()} label="Share" />
              {alone && (
                <button className="plain" onClick={() => together.open(mine)}>
                  Sit together
                </button>
              )}
              <div className="flip" role="group" aria-label="Where you are sitting" data-v={view}>
                {(['garden', 'window'] as View[]).map((v) => (
                  <button key={v} aria-pressed={view === v} onClick={() => swap(v)}>
                    {v === 'garden' ? 'Garden' : 'Window'}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="seat-low">
            <div className="here">
              <h2>{spot.name}</h2>
              {flying && pass ? (
                <p>
                  The Space Station, from {pass.from} to {pass.to}. Shown 8 times faster than life.
                  {passHidden ? ' The forecast says cloud will probably hide it.' : ''}
                </p>
              ) : (
                at && (
                  <p>
                    {[...facts.slice(0, 3), info ? `facing ${info.facing}` : ''].filter(Boolean).join(', ')}.
                    {mode === 'meteors' && speed > 1 && rate > 0.5 ? ` Shown ${speed} times faster than life.` : ''}
                    {hour === 0 && meas[spot.key] ? ` ${said(meas[spot.key]!)}` : ''}
                  </p>
                )
              )}
              {pass && passSky && view === 'garden' && (
                <p className="craft">
                  <button disabled={led} onClick={() => (flying ? land() : fly())}>
                    {flying ? 'Back to now' : `Watch the Space Station at ${clock(pass.start, offset)}`}
                  </button>
                  {passHidden && !flying && <span>Cloud is likely to hide it.</span>}
                </p>
              )}
            </div>
            <Held on={led}>
            <Night
              hours={forecast?.hours ?? null}
              failed={cast === 'error'}
              offset={offset}
              mode={mode}
              value={hour}
              onChange={setHour}
              now={now}
              score={hourScore}
            />
            </Held>
          </div>
        </section>
      )}
    </>
  )
}
const said = (m: Measured) => `${m.name} measured ${deg(m.temp)}${(m.sky ?? m.cover) ? ` and ${m.sky ?? m.cover}` : ''}, ${ago(m.t)}.`
const Arrow = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <path d="M13 8H3m4-4L3 8l4 4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
