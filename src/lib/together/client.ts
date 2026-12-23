import { clockOffset, correctClock, type Sample } from '../clock'
import type { Ask, News, PublicRoom, Scene } from './protocol'
export type Phase = 'joining' | 'here' | 'lost' | 'ended' | 'full' | 'moved'
export interface RoomState {
  id: string | null
  phase: Phase
  you: string | null
  room: PublicRoom | null
}
const URL = '/api/room'
const KEPT = 'room'
/** The server says something every 5 seconds, so two missed lines mean the connection is gone. */
const QUIET = 13_000
const post = (ask: Ask, more?: RequestInit) =>
  fetch(URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ask), ...more })

/** The key stays in this tab, so a reload comes back to the same seat. */
export function keptSeat(): { room: string; key: string } | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null')
    return typeof v?.room === 'string' && typeof v?.key === 'string' ? v : null
  } catch {
    return null
  }
}
const keep = (v: { room: string; key: string } | null) => {
  try {
    if (v) sessionStorage.setItem(KEPT, JSON.stringify(v))
    else sessionStorage.removeItem(KEPT)
  } catch {}
}

export class Together {
  private state: RoomState = { id: null, phase: 'joining', you: null, room: null }
  private key: string | null = null
  private dead = false
  private line: AbortController | null = null
  private heard = 0
  private wake = () => {}
  private timers: number[] = []
  private wanted: Scene | null = null
  private sending = false
  constructor(private tell: (s: RoomState) => void) {}

  start(how: { room: string; key?: string } | { scene: Scene | null }) {
    if ('room' in how) {
      this.state.id = how.room
      this.key = how.key ?? null
    }
    this.set({})
    addEventListener('online', this.nudge)
    addEventListener('offline', this.cut)
    document.addEventListener('visibilitychange', this.seen)
    this.timers = [
      window.setInterval(() => {
        if (this.line && Date.now() - this.heard > QUIET) this.line.abort()
      }, 2000),
      window.setInterval(() => void this.sync(), 300_000),
    ]
    void this.run('scene' in how ? how.scene : null)
  }
  /** Leaving on purpose hands control over at once. Closing the tab does so after a few seconds. */
  leave() {
    const { id } = this.state
    if (id && this.key) void post({ op: 'leave', room: id, key: this.key }, { keepalive: true }).catch(() => {})
    keep(null)
    this.stop()
  }
  stop() {
    this.dead = true
    this.line?.abort()
    this.wake()
    this.timers.forEach(clearInterval)
    removeEventListener('online', this.nudge)
    removeEventListener('offline', this.cut)
    document.removeEventListener('visibilitychange', this.seen)
    correctClock(0)
  }
  glow() {
    const { id } = this.state
    if (id && this.key) void post({ op: 'glow', room: id, key: this.key }).catch(() => {})
  }
  /** Only the newest scene matters, and they are sent one at a time so they cannot overtake each other. */
  publish(scene: Scene) {
    if (JSON.stringify(scene) === JSON.stringify(this.wanted)) return
    this.wanted = scene
    if (!this.sending) void this.flush()
  }
  private async flush() {
    this.sending = true
    while (this.wanted && !this.dead && this.key && this.state.id) {
      const scene = this.wanted
      const status = await post({ op: 'scene', room: this.state.id, key: this.key, scene }).then(
        (r) => r.status,
        () => 0,
      )
      const again = status === 0 || status === 429 || status >= 500
      if (this.wanted === scene && !again) this.wanted = null
      await new Promise((f) => setTimeout(f, again ? 1000 : 90))
    }
    this.sending = false
  }
  private cut = () => this.line?.abort()
  private nudge = () => this.wake()
  private seen = () => {
    if (document.hidden) return
    this.wake()
    void this.sync()
  }
  private set(s: Partial<RoomState>) {
    if (this.dead) return
    this.state = { ...this.state, ...s }
    this.tell(this.state)
  }
  private async sync() {
    const got: Sample[] = []
    for (let i = 0; i < 5 && !this.dead; i++) {
      const sent = Date.now(),
        t0 = performance.now()
      try {
        const r = await fetch(URL, { cache: 'no-store', signal: AbortSignal.timeout(3000) })
        const server = (await r.json()).now
        if (r.ok && Number.isFinite(server)) got.push({ sent, server, back: sent + performance.now() - t0 })
      } catch {
        break
      }
    }
    if (got.length && !this.dead) correctClock(clockOffset(got))
  }
  private pause(ms: number) {
    return new Promise<void>((f) => {
      const t = setTimeout(f, ms * (0.8 + Math.random() * 0.4))
      this.wake = () => {
        clearTimeout(t)
        f()
      }
    })
  }
  private async run(scene: Scene | null) {
    let wait = 400
    while (!this.dead) {
      try {
        if (!this.key) {
          const r = await post(this.state.id ? { op: 'join', room: this.state.id } : { op: 'open', scene })
          if (r.status === 404) return this.over('ended')
          if (r.status === 409) return this.over('full')
          if (r.ok) {
            const d = await r.json()
            if (this.dead) return
            this.key = d.key
            this.state.id = d.room
            keep({ room: d.room, key: d.key })
          }
        }
        if (this.key) {
          await this.sync()
          if (this.dead) return
          const ended = await this.listen(() => (wait = 400))
          if (ended === 401 || ended === 'gone') {
            // The seat was given up while we were away. Sit down again as someone new.
            this.key = null
            continue
          }
          if (ended === 404 || ended === 'ended') return this.over('ended')
          if (ended === 'moved') return this.over('moved')
        }
      } catch {}
      if (this.dead) return
      this.set({ phase: this.state.room ? 'lost' : 'joining' })
      await this.pause(wait)
      wait = Math.min(8000, wait * 2)
    }
  }
  private over(phase: Phase) {
    if (phase !== 'moved') keep(null)
    this.set({ phase, room: null })
    this.stop()
  }
  private async listen(ok: () => void): Promise<number | News['over'] | null> {
    const line = (this.line = new AbortController())
    this.heard = Date.now()
    const r = await post({ op: 'watch', room: this.state.id!, key: this.key! }, { signal: line.signal })
    if (!r.ok || !r.body) return r.status
    const read = r.body.pipeThrough(new TextDecoderStream()).getReader()
    let rest = ''
    for (;;) {
      const { done, value } = await read.read()
      if (done) return null
      this.heard = Date.now()
      ok()
      const parts = (rest + value).split('\n')
      rest = parts.pop()!
      for (const part of parts) {
        const n = JSON.parse(part) as News
        if (n.over) return n.over
        if (n.room) this.set({ phase: 'here', room: n.room, you: n.you ?? this.state.you })
      }
    }
  }
}
