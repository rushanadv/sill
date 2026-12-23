import { EMPTY_ROOM, GRACE, SEATS, SILENT, type PublicRoom, type Scene } from './protocol'
export interface Member {
  id: string
  /** A hash. The key itself is only ever held by the person it belongs to. */
  key: string
  seat: number
  joined: number
  seen: number
  /** When the connection dropped, while the seat is being kept. */
  gone: number | null
  /** The stream that speaks for them now. A newer one replaces it. */
  line: string | null
  lit: number
}
/** Plain data on purpose, so a shared service can hold it as it is. */
export interface Room {
  rev: number
  host: string
  people: Member[]
  scene: Scene | null
  empty: number | null
}
const touch = (r: Room, change: Partial<Room>): Room => ({ ...r, ...change, rev: r.rev + 1 })
const swap = (r: Room, m: Member) => r.people.map((p) => (p.id === m.id ? m : p))
export const find = (r: Room, key: string) => r.people.find((p) => p.key === key)

/** Lets go of anyone who has not come back. Whoever has been there longest takes over from the host. */
export function tidy(r: Room, now: number): Room | null {
  const people = r.people.filter((p) => (p.gone === null ? now - p.seen < SILENT : now - p.gone < GRACE))
  if (people.length === r.people.length) return r.empty !== null && now - r.empty > EMPTY_ROOM ? null : r
  return settle(touch(r, { people }), now)
}
function settle(r: Room, now: number): Room {
  if (!r.people.length) return { ...r, host: '', empty: r.empty ?? now }
  if (r.people.some((p) => p.id === r.host)) return r
  const longest = [...r.people].sort((a, b) => Number(a.gone !== null) - Number(b.gone !== null) || a.joined - b.joined)[0]
  return { ...r, host: longest.id }
}
export function open(id: string, key: string, scene: Scene | null, now: number): Room {
  return join({ rev: 0, host: id, people: [], scene, empty: null }, id, key, now)!
}
export function join(r: Room, id: string, key: string, now: number): Room | null {
  if (r.people.length >= SEATS) return null
  let seat = 0
  while (r.people.some((p) => p.seat === seat)) seat++
  // Two people can arrive in the same millisecond, and one of them still came first
  const joined = Math.max(now, ...r.people.map((p) => p.joined + 1))
  const me: Member = { id, key, seat, joined, seen: now, gone: now, line: null, lit: 0 }
  return settle(touch(r, { people: [...r.people, me], empty: null }), now)
}
export const connect = (r: Room, m: Member, line: string, now: number) =>
  touch(r, { people: swap(r, { ...m, line, gone: null, seen: now }) })
/** A heartbeat is not news, so it does not raise the revision. */
export const beat = (r: Room, m: Member, now: number): Room => ({ ...r, people: swap(r, { ...m, seen: now }) })
export const drop = (r: Room, m: Member, line: string, now: number) =>
  m.line === line ? touch(r, { people: swap(r, { ...m, line: null, gone: now }) }) : r
export const leave = (r: Room, m: Member, now: number) =>
  settle(touch(r, { people: r.people.filter((p) => p.id !== m.id) }), now)
export const glow = (r: Room, m: Member, now: number) => touch(r, { people: swap(r, { ...m, lit: now }) })
export const setScene = (r: Room, m: Member, scene: Scene) => (m.id === r.host ? touch(r, { scene }) : null)
export const show = (r: Room): PublicRoom => ({
  rev: r.rev,
  host: r.host,
  scene: r.scene,
  people: r.people.map(({ id, seat, gone, lit }) => ({ id, seat, here: gone === null, lit })),
})
