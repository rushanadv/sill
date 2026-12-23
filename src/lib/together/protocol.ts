import { readSky, writeSky } from '../skyLink'
export const SEATS = 8
export const MAX_BODY = 4096
/** How long a dropped connection keeps its seat, and its control. */
export const GRACE = 12_000
/** A connection that has said nothing for this long is gone, even if nobody saw it close. */
export const SILENT = 35_000
/** A line every PULSE keeps the connection honest. Only every other one is written down. */
export const PULSE = 5_000
export const EMPTY_ROOM = 10 * 60_000
export interface Scene {
  /** The same fragment a shared link uses, without the view. */
  sky: string
  /** Sitting under the sky, rather than looking at the globe. */
  seated: boolean
  /** When the replay was started, on the shared clock. */
  play: number | null
  /** The Space Station pass: the first moment shown, and when it was started. */
  pass: { from: number; at: number } | null
  radio: { city: string; station: string } | null
}
export interface Person {
  id: string
  seat: number
  here: boolean
  /** When they last brightened their lantern, on the shared clock. */
  lit: number
}
export interface PublicRoom {
  rev: number
  host: string
  people: Person[]
  scene: Scene | null
}
export type Ask =
  | { op: 'open'; scene: Scene | null }
  | { op: 'join'; room: string }
  | { op: 'watch' | 'glow' | 'leave'; room: string; key: string }
  | { op: 'scene'; room: string; key: string; scene: Scene }
/** 128 random bits, so a room cannot be found by guessing. */
export const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{22}$/.test(v)
const only = (o: object, keys: string[]) => Object.keys(o).every((k) => keys.includes(k))
const time = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Rebuilds the link from its parsed parts, so nothing unknown is ever passed on. */
export function plainSky(sky: string) {
  const s = readSky(sky)
  return writeSky({ ...s, journey: undefined, view: 'globe' })
}
export function readScene(v: unknown, now: number): Scene | null {
  if (!record(v) || !only(v, ['sky', 'seated', 'play', 'pass', 'radio'])) return null
  if (typeof v.sky !== 'string' || v.sky.length > 2048 || typeof v.seated !== 'boolean') return null
  const recent = (t: number) => t <= now + 5000 && t > now - 15 * 60_000
  const play = v.play ?? null,
    pass = v.pass ?? null,
    radio = v.radio ?? null
  if (play !== null && !(time(play) && recent(play))) return null
  if (
    pass !== null &&
    !(record(pass) && only(pass, ['from', 'at']) && time(pass.from) && time(pass.at) && recent(pass.at) && Math.abs(pass.from - now) < 7 * 86400e3)
  )
    return null
  if (
    radio !== null &&
    !(
      record(radio) &&
      only(radio, ['city', 'station']) &&
      typeof radio.city === 'string' &&
      /^city-\d{1,12}$/.test(radio.city) &&
      typeof radio.station === 'string' &&
      /^[-a-f0-9]{36}$/.test(radio.station)
    )
  )
    return null
  return {
    sky: plainSky(v.sky),
    seated: v.seated,
    play: play as number | null,
    pass: pass as Scene['pass'],
    radio: radio as Scene['radio'],
  }
}
export function readAsk(text: string, now: number): Ask | null {
  if (text.length > MAX_BODY) return null
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return null
  }
  if (!record(v)) return null
  if (v.op === 'open') {
    if (!only(v, ['op', 'scene'])) return null
    const scene = v.scene == null ? null : readScene(v.scene, now)
    return v.scene != null && !scene ? null : { op: 'open', scene }
  }
  if (!isId(v.room)) return null
  if (v.op === 'join') return only(v, ['op', 'room']) ? { op: 'join', room: v.room } : null
  if (!isId(v.key)) return null
  if (v.op === 'watch' || v.op === 'glow' || v.op === 'leave')
    return only(v, ['op', 'room', 'key']) ? { op: v.op, room: v.room, key: v.key } : null
  if (v.op === 'scene' && only(v, ['op', 'room', 'key', 'scene'])) {
    const scene = readScene(v.scene, now)
    return scene ? { op: 'scene', room: v.room, key: v.key, scene } : null
  }
  return null
}
/** What a page has to understand from the stream. Anything else is ignored. */
export type News = { now: number; you?: string; room?: PublicRoom; over?: 'ended' | 'moved' | 'gone' }
