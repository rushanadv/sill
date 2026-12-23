import * as THREE from 'three'
import type { Flora } from '@/lib/types'
import { rng } from './noise'

/* Trees are painted once to canvas. Red = shade, green = snow load, alpha = shape. */
type Ctx = CanvasRenderingContext2D
let W = 768, H = 1536
const canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c }
const ink = (shade: number, snow: number) => `rgb(${Math.max(0, Math.min(255, shade * 255)) | 0},${Math.max(0, Math.min(255, snow * 255)) | 0},0)`

function conifer(x: Ctx, r: () => number) {
  const cx = W / 2, top = 26, bot = H - 70
  x.lineCap = 'round'
  x.strokeStyle = ink(0.2, 0); x.lineWidth = 11
  x.beginPath(); x.moveTo(cx, top + 120); x.lineTo(cx, H); x.stroke()
  const tiers = 50, slim = 0.36 + r() * 0.08
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y0 = top + (bot - top) * Math.pow(t, 0.95) + (r() - 0.5) * 9
    const R = (7 + Math.pow(t, 0.9) * W * slim) * (0.80 + r() * 0.34)
    const n = 5 + Math.round(t * 5), boughs: number[] = []
    for (let b = 0; b < n; b++) boughs.push(Math.sin((b / (n - 1) - 0.5) * Math.PI) * (0.86 + r() * 0.2))
    boughs.sort((p, q) => Math.abs(q) - Math.abs(p)) // the ones facing us go on last
    for (const s of boughs) {
      const side = Math.sign(s) || 1, L = R * Math.abs(s) * (0.8 + r() * 0.35), front = 1 - Math.abs(s)
      const droop = (10 + 40 * t) * (0.7 + r() * 0.6) + front * (22 + 34 * t), yb = y0 + r() * 12
      const load = r(), N = Math.max(5, Math.round((L + droop) / 5))
      for (let k = 0; k <= N; k++) {
        const u = k / N, px = cx + side * L * u, py = yb + droop * u * u - 14 * u * (1 - u) * (1 - front)
        const len = (12 + 20 * t) * (1.1 - u * 0.75)
        for (let q = 0; q < 5; q++) {
          const a = Math.PI / 2 - side * (0.35 + 0.5 * (1 - front)) + (r() - 0.5) * 1.9
          x.strokeStyle = ink(0.10 + 0.34 * u + 0.18 * front + r() * 0.22, 0); x.lineWidth = 1.5 + r()
          x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len * 0.8); x.stroke()
        }
        // Snow settles in uneven pads along the top of a bough
        const pad = Math.sin(u * 7 + load * 20) * 0.5 + 0.5
        if (u > 0.12 && pad * (0.4 + load) > 0.34 + r() * 0.3) {
          const g0 = 0.30 + 0.62 * Math.min(1, pad * (0.5 + load))
          for (let q = 0; q < 7; q++) {
            x.fillStyle = ink(0.45 + 0.5 * r(), g0 * (0.75 + 0.25 * r()))
            x.beginPath(); x.ellipse(px + (r() - 0.5) * 15, py - 2 + (r() - 0.5) * (7 + 7 * t), 1.3 + 2.6 * r(), 1 + 1.6 * r(), side * 0.3, 0, 6.29); x.fill()
          }
          for (let q = 0; q < 2; q++) { const a = Math.PI / 2 - side * 0.6 + (r() - 0.5) * 1.6; x.strokeStyle = ink(0.2 + r() * 0.3, 0); x.lineWidth = 1.4; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len * 0.8); x.stroke() }
        }
      }
    }
  }
  for (let k = 0; k < 40; k++) { const y = 6 + k * 3.2; x.strokeStyle = ink(0.35 + r() * 0.2, 0); x.lineWidth = 2; const l = 2 + k * 0.34; x.beginPath(); x.moveTo(cx - l, y + l * 0.8); x.lineTo(cx, y); x.lineTo(cx + l, y + l * 0.8); x.stroke() }
}

function broad(x: Ctx, r: () => number, leaves: boolean) {
  const tips: [number, number][] = []
  const grow = (px: number, py: number, a: number, len: number, w: number, d: number) => {
    const mx = px + Math.cos(a) * len * 0.5 + (r() - 0.5) * len * 0.22, my = py + Math.sin(a) * len * 0.5
    const ex = px + Math.cos(a) * len, ey = py + Math.sin(a) * len
    x.lineCap = 'round'; x.strokeStyle = ink(0.20 + r() * 0.12, 0); x.lineWidth = w
    x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(mx, my, ex, ey); x.stroke()
    if (!leaves && w < 14 && Math.abs(Math.cos(a)) > 0.3) { x.strokeStyle = ink(0.9, 1); x.lineWidth = Math.max(1, w * 0.4); x.beginPath(); x.moveTo(px, py - w * 0.4); x.quadraticCurveTo(mx, my - w * 0.4, ex, ey - w * 0.4); x.stroke() }
    if (d < 5) tips.push([ex, ey])
    if (d === 0) return
    const n = d > 5 ? 2 : r() < 0.4 ? 3 : 2
    // the leader keeps going up, the others reach out: an oak, not an umbrella
    for (let i = 0; i < n; i++) { const b = a + (i - (n - 1) / 2) * (0.62 + r() * 0.34) + (r() - 0.5) * 0.36; grow(ex, ey, b + (-Math.PI / 2 - b) * 0.10, len * (0.68 + r() * 0.2), w * 0.66, d - 1) }
  }
  grow(W / 2, H, -Math.PI / 2, leaves ? 170 : 205, leaves ? 34 : 30, 7)
  if (!leaves) return
  // clumps of leaves, the shaded ones at the back first, sunlit tops last
  const clumps = tips.map(([tx, ty]) => ({ x: tx + (r() - 0.5) * 26, y: ty + (r() - 0.5) * 24, R: 24 + r() * 26, z: r() })).sort((a, b) => a.z - b.z)
  for (let pass = 0; pass < 3; pass++) for (const c of clumps) {
    if (r() < 0.12 + pass * 0.12) continue
    const n = Math.round(c.R * 1.5)
    for (let k = 0; k < n; k++) {
      const a = r() * 6.283, q = Math.sqrt(r()) * c.R * (1.12 - pass * 0.16), dx = Math.cos(a) * q, dy = Math.sin(a) * q * 0.72 - pass * 5
      const top = 0.5 - (dy / c.R) * 0.62, shade = 0.05 + pass * 0.13 + top * 0.36 + 0.14 * r() + 0.10 * (1 - c.y / H)
      x.fillStyle = ink(shade, 0); x.beginPath(); x.ellipse(c.x + dx, c.y + dy, 2.6 + r() * 2.6, 1.5 + r() * 1.4, r() * 3.14, 0, 6.29); x.fill()
    }
  }
}

function palm(x: Ctx, r: () => number) {
  const cx = W / 2 + 40, cy = 250
  x.strokeStyle = ink(0.32, 0); x.lineCap = 'round'
  for (let i = 0; i < 60; i++) { const t = i / 60, u = 1 - t, px = W / 2 - 60 + (cx - W / 2 + 60) * (t * (2 - t)), py = H - (H - cy) * t; x.lineWidth = 15 + 10 * u * u; x.strokeStyle = ink(0.25 + 0.12 * (i % 2), 0); x.beginPath(); x.moveTo(px, py); x.lineTo(px + 1.5, py - 14); x.stroke() }
  for (let f = 0; f < 19; f++) {
    const a = -Math.PI * (0.02 + (f / 18) * 0.96) + (r() - 0.5) * 0.2, L = 190 + r() * 50, dr = 120 + r() * 90
    for (let k = 0; k < 46; k++) {
      const u = k / 45, px = cx + Math.cos(a) * L * u, py = cy + Math.sin(a) * L * u * 0.85 + dr * u * u
      const tx = Math.cos(a) * L, ty = Math.sin(a) * L * 0.85 + 2 * dr * u, m = Math.hypot(tx, ty)
      const nl = 62 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.12)) + 6
      for (const s of [-1, 1]) {
        x.strokeStyle = ink(0.28 + 0.4 * (s > 0 ? 0.3 : 0.8) + r() * 0.12, 0); x.lineWidth = 2.6
        x.beginPath(); x.moveTo(px, py)
        x.lineTo(px + (tx / m) * nl * 0.55 + (-ty / m) * nl * s * 0.55, py + (ty / m) * nl * 0.55 + (tx / m) * nl * s * 0.55 + nl * 0.42); x.stroke()
      }
      x.strokeStyle = ink(0.5, 0); x.lineWidth = 4 * (1 - u) + 1; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (tx / m) * 6, py + (ty / m) * 6); x.stroke()
    }
  }
}

export function treeTexture(kind: Flora | 'bare', seed: number) {
  if (kind === 'conifer') { W = 768; H = 1536 } else if (kind === 'palm') { W = 640; H = 1024 } else { W = 1024; H = 1024 }
  const c = canvas(), x = c.getContext('2d')!
  const r = rng(seed)
  if (kind === 'conifer') conifer(x, r)
  else if (kind === 'palm') palm(x, r)
  else broad(x, r, kind === 'broadleaf')
  const t = new THREE.CanvasTexture(c)
  t.anisotropy = 4
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  return t
}
