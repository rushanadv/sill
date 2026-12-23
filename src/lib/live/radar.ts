import { gzipSync } from 'node:zlib'
import sharp from 'sharp'
import COLOURS from '@/data/radar-colours.json'
import { get, json, live, pool } from './cache'

// RainViewer serves painted tiles only, so each colour is turned back into the reading it stands for.
export const RW = 2048, RH = 1024
const Z = 2, T = 512, S = T * 2 ** Z
const table = new Map<number, [number, number]>(Object.entries(COLOURS as unknown as Record<string, [number, number]>).map(([k, v]) => [Number(k), v]))
const entries = [...table].map(([k, v]) => [(k >>> 24) & 255, (k >>> 16) & 255, (k >>> 8) & 255, k & 255, v[0], v[1]])
const near = new Map<number, [number, number]>()
function reading(k: number): [number, number] {
  const hit = table.get(k) ?? near.get(k)
  if (hit) return hit
  const r = (k >>> 24) & 255, g = (k >>> 16) & 255, b = (k >>> 8) & 255, a = k & 255
  let best: [number, number] = [0, 0], bd = 1e9
  for (const e of entries) { const d = (e[0] - r) ** 2 + (e[1] - g) ** 2 + (e[2] - b) ** 2 + (e[3] - a) ** 2; if (d < bd) { bd = d; best = [e[4], e[5]] } }
  near.set(k, best)
  return best
}
type Index = { host: string; radar: { past: { time: number; path: string }[] } }
export const index = () => live<Index>('radar-index', 120e3, () => json('https://api.rainviewer.com/public/weather-maps.json', 10000), { stale: 900e3 })

async function mosaic(url: (x: number, y: number) => string) {
  const out = new Uint32Array(S * S), n = 2 ** Z, tiles = Array.from({ length: n * n }, (_, i) => [i % n, Math.floor(i / n)])
  let ok = 0
  await pool(tiles, 6, async ([tx, ty]) => {
    const { data } = await sharp(Buffer.from(await (await get(url(tx, ty), 15000)).arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const i = (y * T + x) * 4; out[(ty * T + y) * S + tx * T + x] = ((data[i] << 24) | (data[i + 1] << 16) | (data[i + 2] << 8) | data[i + 3]) >>> 0 }
    ok++
  })
  if (ok < tiles.length) throw new Error(`radar tiles missing: ${tiles.length - ok}`)
  return out
}
// Row of the web-mercator picture for each row of an even latitude grid
const row = Array.from({ length: RH }, (_, y) => { const la = 90 - ((y + 0.5) / RH) * 180; if (Math.abs(la) > 85) return -1; const s = Math.sin((la * Math.PI) / 180); return Math.min(S - 1, Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * S)) })

export interface Radar { t: number; raw: Uint8Array; gz: Buffer }
/** Two bytes a cell: strength 0 to 255 (60 dBZ), then 255 where it falls as snow. Row 0 is the north pole. */
export async function radar(t: number): Promise<Radar> {
  return live(`radar-${t}`, 3 * 3600e3, async () => {
    const d = await index(), f = d.radar.past.find((p) => p.time === t)
    if (!f) throw new Error('that radar frame has expired')
    const m = await mosaic((x, y) => `${d.host}${f.path}/${T}/${Z}/${x}/${y}/2/0_1.png`), raw = new Uint8Array(RW * RH * 2)
    for (let y = 0; y < RH; y++) { if (row[y] < 0) continue; for (let x = 0; x < RW; x++) { const k = m[row[y] * S + Math.floor(((x + 0.5) / RW) * S)]; if (!(k & 255)) continue; const [z, snow] = reading(k); if (z < 9) continue; const i = (y * RW + x) * 2; raw[i] = Math.min(255, Math.round((z / 60) * 255)); raw[i + 1] = snow * 255 } }
    prune(t)
    return { t, raw, gz: gzipSync(raw, { level: 6 }) }
  })
}
function prune(t: number) { const m = (globalThis as unknown as { __live: Map<string, unknown> }).__live; for (const k of m.keys()) if (/^radar-\d+$/.test(k) && Number(k.slice(6)) < t - 3 * 3600) m.delete(k) }

/** 1 where some radar can see. */
export const coverage = () => live('radar-cover', 86400e3, async () => {
  const d = await index(), m = await mosaic((x, y) => `${d.host}/v2/coverage/0/${T}/${Z}/${x}/${y}/0/0_0.png`), raw = new Uint8Array((RW / 2) * (RH / 2))
  for (let y = 0; y < RH / 2; y++) { const r = row[y * 2]; if (r < 0) continue; for (let x = 0; x < RW / 2; x++) raw[(y * RW) / 2 + x] = m[r * S + Math.floor(((x + 0.5) / (RW / 2)) * S)] & 255 ? 0 : 255 }
  return { raw, gz: gzipSync(raw, { level: 6 }) }
})
/** Strongest reading, mean reading and snow share around a point. */
export function look(raw: Uint8Array, lat: number, lon: number, r = 1) {
  const x = Math.floor(((lon + 180) / 360) * RW), y = Math.floor(((90 - lat) / 180) * RH)
  let max = 0, sum = 0, snow = 0, n = 0
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const k = (Math.min(RH - 1, Math.max(0, y + j)) * RW + ((x + i + RW) % RW)) * 2; const v = raw[k]; if (v > max) max = v; sum += v; if (v) snow += raw[k + 1]; n++ }
  return { max, mean: sum / n, snow: sum ? snow / 255 / Math.max(1, n) : 0 }
}
export const seen = (cov: Uint8Array, lat: number, lon: number) => cov[Math.min(RH / 2 - 1, Math.floor(((90 - lat) / 180) * (RH / 2))) * (RW / 2) + (Math.floor(((lon + 180) / 360) * (RW / 2)) % (RW / 2))] > 0
/** Marshall-Palmer: radar strength to millimetres an hour. */
export const mmh = (v: number) => (v < 1 ? 0 : Math.pow(10 ** (((v / 255) * 60) / 10) / 200, 1 / 1.6))
