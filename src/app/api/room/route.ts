import { createHash, randomBytes } from 'node:crypto'
import { GRACE, MAX_BODY, PULSE, readAsk, type Ask, type News } from '@/lib/together/protocol'
import * as room from '@/lib/together/room'
import { MemoryRooms, RoomsFull, type RoomStore } from '@/lib/together/store'
import { Limit } from '@/lib/together/limits'
export const dynamic = 'force-dynamic'

/** One copy per server, kept through hot reloads. A shared service would be chosen here. */
const held = globalThis as unknown as {
  rooms?: { store: RoomStore; doors: Limit; talk: Limit; clock: Limit; lines: Map<string, number> }
}
const { store, doors, talk, clock, lines } = (held.rooms ??= {
  store: new MemoryRooms(),
  doors: new Limit(30, 30 / 600),
  talk: new Limit(25, 8),
  clock: new Limit(60, 2),
  lines: new Map(),
})
const LINES_EACH = 24
const random = (bytes = 16) => randomBytes(bytes).toString('base64url')
const hash = (key: string) => createHash('sha256').update(key).digest('base64url')
const send = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
const no = (status: number, why: string) => send({ error: why }, status)
/** Only as trustworthy as the proxy in front, so it is used for limits and never for identity. */
const from = (req: Request) => hash(req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown')

export async function GET(req: Request) {
  if (!clock.take(from(req))) return no(429, 'slow down')
  return send({ now: Date.now() })
}
export async function POST(req: Request) {
  if (!ours(req)) return no(403, 'other site')
  const text = await body(req)
  if (text === null) return no(413, 'too long')
  const ask = readAsk(text, Date.now())
  if (!ask) return no(400, 'not understood')
  if (!('key' in ask)) {
    if (!doors.take(from(req))) return no(429, 'slow down')
  } else if (!talk.take(hash(ask.room + ask.key))) return no(429, 'slow down')
  try {
    if (ask.op === 'open' || ask.op === 'join') return await arrive(ask)
    if (ask.op === 'watch') return await watch(req, ask)
    return await tell(ask)
  } catch (e) {
    if (e instanceof RoomsFull) return no(503, 'no rooms left')
    throw e
  }
}
function ours(req: Request) {
  const site = req.headers.get('sec-fetch-site'),
    origin = req.headers.get('origin')
  if (!req.headers.get('content-type')?.startsWith('application/json') || (site && site !== 'same-origin')) return false
  try {
    return !origin || new URL(origin).host === (req.headers.get('x-forwarded-host') ?? req.headers.get('host'))
  } catch {
    return false
  }
}
async function body(req: Request) {
  const reader = req.body?.getReader()
  if (!reader) return ''
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return Buffer.concat(parts).toString('utf8')
    size += value.length
    if (size > MAX_BODY) {
      void reader.cancel()
      return null
    }
    parts.push(value)
  }
}
/** Nobody else may speak up, so look again once a seat is no longer kept. */
const lookAgain = (id: string) => void setTimeout(() => void store.change(id, (r) => [r, null]), GRACE + 100).unref?.()
async function arrive(ask: Extract<Ask, { op: 'open' | 'join' }>) {
  const key = random(),
    you = random(6),
    now = Date.now()
  if (ask.op === 'open') {
    const id = random()
    await store.change(id, () => [room.open(you, hash(key), ask.scene, now), null])
    lookAgain(id)
    return send({ room: id, key, you })
  }
  const answer = await store.change<number>(ask.room, (r) => {
    if (!r) return [null, 404]
    const next = room.join(r, you, hash(key), now)
    return next ? [next, 200] : [r, 409]
  })
  if (answer === 200) lookAgain(ask.room)
  return answer === 200 ? send({ room: ask.room, key, you }) : no(answer, answer === 409 ? 'full' : 'no such room')
}
async function tell(ask: Exclude<Ask, { op: 'open' | 'join' }>) {
  const now = Date.now()
  const status = await store.change<number>(ask.room, (r) => {
    if (!r) return [null, 404]
    const me = room.find(r, hash(ask.key))
    if (!me) return [r, 401]
    if (ask.op === 'leave') return [room.leave(r, me, now), 200]
    if (ask.op === 'glow') return [now - me.lit < 300 ? r : room.glow(r, me, now), 200]
    const next = ask.op === 'scene' ? room.setScene(r, me, ask.scene) : null
    return next ? [next, 200] : [r, 403]
  })
  return status === 200 ? send({ now }) : no(status, 'refused')
}
/** One line of JSON for every change, and one every few seconds so both ends know the other is there. */
async function watch(req: Request, ask: { room: string; key: string }) {
  const key = hash(ask.key),
    line = random(6),
    who = from(req)
  if ((lines.get(who) ?? 0) >= LINES_EACH) return no(429, 'too many')
  const status = await store.change<number>(ask.room, (r) => {
    if (!r) return [null, 404]
    const me = room.find(r, key)
    return me ? [room.connect(r, me, line, Date.now()), 200] : [r, 401]
  })
  if (status !== 200) return no(status, 'refused')
  lines.set(who, (lines.get(who) ?? 0) + 1)
  const enc = new TextEncoder()
  let close = () => {}
  const stream = new ReadableStream<Uint8Array>({
    async start(out) {
      let open = true,
        unwatch = () => {},
        rev = -1,
        beats = 0
      const say = (n: Omit<News, 'now'>) => {
        // Someone who has stopped reading should not fill up the server's memory
        if (!open) return
        if ((out.desiredSize ?? 0) < -64) return close()
        out.enqueue(enc.encode(JSON.stringify({ now: Date.now(), ...n }) + '\n'))
      }
      const news = (r: room.Room | null) => {
        const me = r && room.find(r, key)
        if (!r || !me || me.line !== line) {
          say({ over: !r ? 'ended' : me ? 'moved' : 'gone' })
          return close()
        }
        if (r.rev <= rev) return
        rev = r.rev
        say({ room: room.show(r), you: me.id })
      }
      const pulse = setInterval(() => {
        say({})
        if (beats++ % 2) return
        void store.change(ask.room, (r) => {
          const me = r && room.find(r, key)
          return [r && me?.line === line ? room.beat(r, me, Date.now()) : r, null]
        })
      }, PULSE)
      close = () => {
        if (!open) return
        open = false
        clearInterval(pulse)
        unwatch()
        lines.set(who, (lines.get(who) ?? 1) - 1)
        if (!lines.get(who)) lines.delete(who)
        try {
          out.close()
        } catch {}
        void store.change(ask.room, (r) => {
          const me = r && room.find(r, key)
          return [r && me ? room.drop(r, me, line, Date.now()) : r, null]
        })
        lookAgain(ask.room)
      }
      req.signal.addEventListener('abort', close)
      unwatch = await store.watch(ask.room, news)
      if (!open) return unwatch()
      // Read it again: someone may have moved between joining and listening
      const latest = await store.change<room.Room | null>(ask.room, (r) => [r, r])
      news(latest)
      if (req.signal.aborted) close()
    },
    cancel: () => close(),
  })
  return new Response(stream, {
    headers: {
      'content-type': 'application/x-ndjson',
      // no-transform keeps a proxy from holding lines back to compress them
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    },
  })
}
