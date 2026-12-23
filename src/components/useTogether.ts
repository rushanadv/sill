import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Together, keptSeat, type RoomState } from '@/lib/together/client'
import type { Scene } from '@/lib/together/protocol'
import { readRoom } from '@/lib/skyLink'
/** Which room this page is in, and the ways in and out of it. */
export function useTogether() {
  const [state, setState] = useState<RoomState | null>(null),
    /** A room named in the link, before anyone has agreed to sit down in it. */
    [invite, setInvite] = useState<string | null>(null)
  const line = useRef<Together | null>(null)
  const start = useCallback((how: Parameters<Together['start']>[0]) => {
    line.current?.stop()
    setInvite(null)
    const t: Together = new Together((s) => line.current === t && setState(s))
    line.current = t
    t.start(how)
  }, [])
  useEffect(() => {
    const room = readRoom(location.hash),
      kept = keptSeat()
    if (room && kept?.room === room) start(kept)
    else setInvite(room)
    // A link opened over an already open page only changes the fragment
    const again = () => location.reload()
    addEventListener('hashchange', again)
    return () => {
      removeEventListener('hashchange', again)
      line.current?.stop()
      line.current = null
    }
  }, [start])
  const open = useCallback((scene: Scene | null) => start({ scene }), [start])
  const join = useCallback(() => invite && start({ room: invite }), [invite, start])
  const leave = useCallback(() => {
    line.current?.leave()
    line.current = null
    setState(null)
    setInvite(null)
  }, [])
  const glow = useCallback(() => line.current?.glow(), [])
  const publish = useCallback((s: Scene) => line.current?.publish(s), [])
  const room = state?.room ?? null,
    over = !!state && (state.phase === 'ended' || state.phase === 'full' || state.phase === 'moved')
  const me = room?.people.find((p) => p.id === state?.you) ?? null
  return useMemo(
    () => ({
      state,
      invite,
      room,
      me,
      over,
      id: over ? null : (state?.id ?? invite),
      /** In a room, whether or not the line is up this second. */
      inside: !!room && !over,
      host: !!room && room.host === state?.you,
      led: !!room && !over && room.host !== state?.you,
      open,
      join,
      leave,
      glow,
      publish,
    }),
    [state, invite, room, me, over, open, join, leave, glow, publish],
  )
}
export type TogetherState = ReturnType<typeof useTogether>
