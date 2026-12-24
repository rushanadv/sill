import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Box = { v?: any; t: number; p?: Promise<any>; bad?: number; read?: Promise<void> }
const boxes: Map<string, Box> = ((globalThis as any).__live ??= new Map())
const DIR = path.join(os.tmpdir(), 'sill')
const file = (k: string) => path.join(DIR, k.replace(/[^a-z0-9-]/gi, '_') + '.json')

/** Reads the saved copy once. Everybody who asks meanwhile waits for that same read, so nobody goes upstream too early. */
function recall(key: string, b: Box) {
  if (b.v !== undefined) return
  return (b.read ??= fs.readFile(file(key), 'utf8').then((s) => { const d = JSON.parse(s); if (b.v === undefined) { b.v = d.v; b.t = d.t } }).catch(() => {}))
}
/** What is already held for a key, without asking anyone. */
export async function peek<T>(key: string): Promise<T | null> {
  const b = boxes.get(key) ?? { t: 0 }
  boxes.set(key, b)
  await recall(key, b)
  return b.v ?? null
}

/**
 * One copy of each upstream answer per server. Stale answers are served while a new one is fetched, a source that
 * just failed is left alone for a while, and slow sources can be kept on disk so a restart does not ask again.
 */
export async function live<T>(key: string, ttl: number, make: () => Promise<T>, o: { keep?: boolean; stale?: number; rest?: number } = {}): Promise<T> {
  const b = boxes.get(key) ?? { t: 0 }
  boxes.set(key, b)
  if (o.keep) await recall(key, b)
  const age = Date.now() - b.t
  if (b.v !== undefined && age < ttl) return b.v
  const resting = b.bad && Date.now() - b.bad < (o.rest ?? 90_000)
  if (!b.p && !resting) {
    b.p = make().then((v) => {
      b.v = v; b.t = Date.now(); b.bad = undefined
      if (o.keep) void fs.mkdir(DIR, { recursive: true }).then(() => fs.writeFile(file(key), JSON.stringify({ t: b.t, v }))).catch(() => {})
      return v
    }).catch((e) => { b.bad = Date.now(); console.error(`[${key}]`, String(e?.cause?.code ?? e?.message ?? e)); throw e }).finally(() => { b.p = undefined })
    b.p.catch(() => {})
  }
  if (b.v !== undefined && age < (o.stale ?? ttl * 10)) return b.v
  if (b.p) return b.p
  throw new Error(`${key} is resting after a failure`)
}
export const ageOf = (key: string) => boxes.get(key)?.t ?? 0

export async function get(url: string, ms = 20000, init: RequestInit = {}) {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(ms), ...init })
  if (!r.ok) throw Object.assign(new Error(`${new URL(url).host} answered ${r.status}`), { status: r.status, retryAfter: r.headers.get('retry-after') })
  return r
}
export const json = async <T = any>(url: string, ms?: number, init?: RequestInit): Promise<T> => (await get(url, ms, init)).json()

/** Runs jobs a few at a time, so no public service sees a burst. */
export async function pool<A, B>(items: A[], n: number, fn: (a: A, i: number) => Promise<B>): Promise<(B | null)[]> {
  const out: (B | null)[] = new Array(items.length).fill(null)
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k], k) } catch { out[k] = null } } }))
  return out
}
export const wait = (ms: number) => new Promise<void>((f) => setTimeout(f, ms))
/** Resolves to null if the work is not done in time. The work itself carries on. */
export const within = <T,>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p.catch(() => null), wait(ms).then(() => null)])
export const median = (a: (number | null | undefined)[]) => { const s = a.filter((v): v is number => v != null && Number.isFinite(v)).sort((x, y) => x - y); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null }
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const send = (d: unknown, fresh: number, stale = fresh * 6) => Response.json(d, { headers: { 'Cache-Control': `public, max-age=${Math.min(60, fresh)}, s-maxage=${fresh}, stale-while-revalidate=${stale}` } })
