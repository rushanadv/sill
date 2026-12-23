import { useEffect, useRef, useState } from 'react'
import type { TogetherState } from './useTogether'
import { SEATS, type Person } from '@/lib/together/protocol'
import { timeNow } from '@/lib/clock'
/** Anything in here that changes the shared sky waits while someone else is choosing. */
export const Held = ({ on, children }: { on: boolean; children: React.ReactNode }) => (
  <fieldset className="held" disabled={on}>
    {children}
  </fieldset>
)
export function CopyLink({
  link,
  label,
  done = 'Link copied',
  className,
}: {
  link: () => string
  label: string
  done?: string
  className?: string
}) {
  const [state, set] = useState<'idle' | 'done' | string>('idle'),
    box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (state === 'done') {
      const t = setTimeout(() => set('idle'), 2600)
      return () => clearTimeout(t)
    }
    if (state !== 'idle') box.current?.select()
  }, [state])
  const copy = async () => {
    const url = link()
    try {
      await navigator.clipboard.writeText(url)
      set('done')
    } catch {
      // No clipboard, for example over plain http. The link can still be copied by hand.
      set(url)
    }
  }
  return (
    <>
      <button className={className} onClick={() => void copy()}>
        <span aria-live="polite">{state === 'done' ? done : label}</span>
      </button>
      {state !== 'idle' && state !== 'done' && (
        <span className="by-hand">
          <input
            ref={box}
            readOnly
            value={state}
            aria-label="Link to copy"
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return
              e.stopPropagation()
              set('idle')
            }}
          />
          <button onClick={() => set('idle')}>Close</button>
        </span>
      )}
    </>
  )
}
const others = (n: number) => (n === 1 ? '1 other' : `${n} others`)
export function RoomBar({ t, link, privately }: { t: TogetherState; link: () => string; privately: boolean }) {
  const { state, room, me, invite, over } = t
  const said = useNews(t)
  let body: React.ReactNode = null
  if (invite && !state)
    body = (
      <>
        <p>
          <b>A seat is saved for you</b> Your host chooses the sky. You choose your view and your sound.
        </p>
        <button className="main" onClick={() => void t.join()}>
          Sit down
        </button>
        <button onClick={t.leave}>Look around alone</button>
      </>
    )
  else if (state && over)
    body = (
      <>
        <p>
          <b>
            {state.phase === 'full' ? 'This room is full' : state.phase === 'moved' ? 'Open in another tab' : 'This room has closed'}
          </b>{' '}
          {state.phase === 'full'
            ? `All ${SEATS} seats are taken.`
            : state.phase === 'moved'
              ? 'You are sitting here in a newer tab.'
              : 'Empty rooms close after ten minutes.'}
        </p>
        <button onClick={t.leave}>Close</button>
      </>
    )
  else if (state && !room)
    body = (
      <>
        <p>Finding your seat.</p>
        <button onClick={t.leave}>Cancel</button>
      </>
    )
  else if (state && room) {
    const n = room.people.filter((p) => p.id !== me?.id).length
    body = (
      <>
        <ul aria-label="Lanterns, one for each person here">
          {[...room.people]
            .sort((a, b) => a.seat - b.seat)
            .map((p) => (
              <Lantern key={p.id} p={p} mine={p.id === me?.id} host={p.id === room.host} tap={t.glow} />
            ))}
        </ul>
        <p>
          <b>{n ? `You and ${others(n)}` : 'Just you so far'}</b>{' '}
          {state.phase === 'lost'
            ? 'Reconnecting.'
            : t.led
              ? 'The host chooses the sky.'
              : privately
                ? 'Your own city stays private. Pick a place to show it.'
                : 'You choose the sky.'}
        </p>
        <CopyLink link={link} label="Invite" done="Copied" className={n ? '' : 'main'} />
        <button onClick={t.leave}>Leave</button>
      </>
    )
  }
  return (
    <>
      {body && (
        <aside className="room" aria-label="Sitting together">
          {body}
        </aside>
      )}
      <p className="sr" role="status">
        {said}
      </p>
    </>
  )
}
function Lantern({ p, mine, host, tap }: { p: Person; mine: boolean; host: boolean; tap: () => void }) {
  const [bright, set] = useState(false)
  useEffect(() => {
    const left = p.lit ? 2600 - (timeNow() - p.lit) : 0
    if (left <= 0) return
    set(true)
    const t = setTimeout(() => set(false), Math.min(left, 2600))
    return () => clearTimeout(t)
  }, [p.lit])
  const art = (
    <svg viewBox="0 0 20 28" width="20" height="28" aria-hidden="true">
      <path d="M10 0v6M7 6h6M7 23h6" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <ellipse cx="10" cy="14.500" rx="7" ry="8.500" />
    </svg>
  )
  const who = `${mine ? 'You' : `Person ${p.seat + 1}`}${host ? ', choosing the sky' : ''}${p.here ? '' : ', away for a moment'}${bright ? ', lantern bright' : ''}`
  return (
    <li className={`lantern ${bright ? 'bright' : ''} ${p.here ? '' : 'away'} ${mine ? 'mine' : ''}`}>
      {mine ? (
        <button onClick={tap} aria-label="Brighten your lantern" title="Brighten your lantern">
          {art}
        </button>
      ) : (
        art
      )}
      <span className="sr">{who}</span>
    </li>
  )
}
/** What a glance at the lanterns would tell you, in words. */
function useNews(t: TogetherState) {
  const [said, say] = useState(''),
    was = useRef<{ people: Person[]; host: boolean } | null>(null)
  const { room, me, host } = t
  useEffect(() => {
    if (!room || !me) {
      was.current = null
      return
    }
    const old = was.current
    was.current = { people: room.people, host }
    if (!old) return say(host ? 'The room is open. You choose the sky.' : 'You are sitting together. The host chooses the sky.')
    const n = room.people.length,
      count = `${n} ${n === 1 ? 'person' : 'people'} here.`,
      came = room.people.filter((p) => !old.people.some((q) => q.id === p.id)).length,
      went = old.people.filter((p) => !room.people.some((q) => q.id === p.id)).length,
      lit = room.people.find((p) => p.lit > (old.people.find((q) => q.id === p.id)?.lit ?? 0)),
      parts = [
        came ? `${came === 1 ? 'Someone' : `${came} people`} sat down. ${count}` : '',
        went ? `${went === 1 ? 'Someone' : `${went} people`} left. ${count}` : '',
        host && !old.host ? 'The host left, so you choose the sky now.' : '',
        lit ? (lit.id === me.id ? 'You brightened your lantern.' : `Person ${lit.seat + 1} brightened their lantern.`) : '',
      ].filter(Boolean)
    if (parts.length) say(parts.join(' '))
  }, [room, me, host])
  return said
}
