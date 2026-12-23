import * as THREE from 'three'
import { rng } from './noise'

/** Water on glass. Red/green carry the surface normal, blue is thickness, alpha is the shape. */
interface Drop { x: number; y: number; r: number; v: number; wob: number; next: number; last: number }

export class Drops {
  tex: THREE.CanvasTexture
  wipe: THREE.CanvasTexture
  private c: HTMLCanvasElement; private x: CanvasRenderingContext2D
  private beads: HTMLCanvasElement; private bx: CanvasRenderingContext2D
  private w: HTMLCanvasElement; private wx: CanvasRenderingContext2D
  private spr: HTMLCanvasElement[] = []
  private drops: Drop[] = []
  private r = rng(99)
  private acc = 0; private frame = 0; private beadBudget = 0
  W = 1024; H = 640
  constructor(aspect: number) {
    if (aspect < 1) { this.W = 512; this.H = Math.round(512 / aspect) } else this.H = Math.round(1024 / aspect)
    const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
    this.c = mk(this.W, this.H); this.x = this.c.getContext('2d')!
    this.beads = mk(this.W, this.H); this.bx = this.beads.getContext('2d')!
    this.w = mk(this.W >> 2, this.H >> 2); this.wx = this.w.getContext('2d')!
    this.wx.fillStyle = '#000'; this.wx.fillRect(0, 0, this.w.width, this.w.height)
    for (let k = 0; k < 4; k++) this.spr.push(this.sprite(64, k))
    this.tex = new THREE.CanvasTexture(this.c); this.wipe = new THREE.CanvasTexture(this.w)
    for (const t of [this.tex, this.wipe]) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter }
  }
  private sprite(S: number, k: number) {
    const c = document.createElement('canvas'); c.width = c.height = S
    const x = c.getContext('2d')!, d = x.createImageData(S, S), p = k * 1.7
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const u = (i + 0.5) / S * 2 - 1, v = (j + 0.5) / S * 2 - 1, a = Math.atan2(v, u)
      const R = 0.86 + 0.06 * Math.sin(a * 2 + p) + 0.04 * Math.sin(a * 3 - p * 2), r = Math.hypot(u, v * (v < 0 ? 0.9 : 1.02)) / R
      const o = (j * S + i) * 4, q = Math.min(1, r), bulge = Math.pow(q, 1.5)
      d.data[o] = 127 + (u / (r * R + 1e-4)) * bulge * 120; d.data[o + 1] = 127 - (v / (r * R + 1e-4)) * bulge * 120
      d.data[o + 2] = 255 * Math.sqrt(Math.max(0, 1 - q * q)); d.data[o + 3] = 255 * THREE.MathUtils.smoothstep(1 - r, 0, 0.13)
    }
    x.putImageData(d, 0, 0); return c
  }
  private bead(x: number, y: number, r: number) { this.bx.drawImage(this.spr[(this.r() * 4) | 0], x - r, y - r * 1.05, r * 2, r * 2.15) }
  reset(rain: number) {
    this.bx.clearRect(0, 0, this.W, this.H); this.drops = []
    const n = rain > 0.02 ? 900 : 0
    for (let i = 0; i < n; i++) this.bead(this.r() * this.W, this.r() * this.H, 1.4 + Math.pow(this.r(), 5) * 8)
    for (let i = 0; i < (n ? 34 : 0); i++) this.spawn(this.r() * this.H)
  }
  private spawn(y = -10) { const r = 5.5 + Math.pow(this.r(), 2) * 8.5; this.drops.push({ x: this.r() * this.W, y, r, v: 0, wob: this.r() * 9, next: this.r() * 2.5, last: y }) }
  update(dt: number, rain: number) {
    this.frame++
    const wet = rain > 0.02
    if (!wet && !this.drops.length && this.frame > 5) return
    const k = Math.min(1, 0.25 + rain / 6)
    if (wet) {
      this.acc += dt * (2 + 13 * k); while (this.acc > 1) { this.acc--; if (this.drops.length < 90) this.spawn(this.r() < 0.4 ? -10 : this.r() * this.H * 0.8) }
      this.beadBudget += dt * (60 + 240 * k); while (this.beadBudget > 1) { this.beadBudget--; this.bead(this.r() * this.W, this.r() * this.H, 1.3 + Math.pow(this.r(), 6) * 7) }
    }
    if (this.frame % 5 === 0) { this.wx.fillStyle = `rgba(0,0,0,${0.012})`; this.wx.fillRect(0, 0, this.w.width, this.w.height) }
    this.bx.globalCompositeOperation = 'destination-out'
    for (const d of this.drops) {
      d.next -= dt
      if (d.next < 0) { d.v = d.v > 5 && this.r() < 0.45 ? 0 : (60 + this.r() * 260) * (d.r / 10); d.next = 0.15 + this.r() * (d.v ? 0.8 : 2.2) }
      if (d.v > 0) {
        const y0 = d.y; d.y += d.v * dt; d.wob += dt * 3; d.x += Math.sin(d.wob) * 10 * dt
        this.bx.beginPath(); this.bx.fillStyle = '#000'; this.bx.ellipse(d.x, (y0 + d.y) / 2, d.r * 0.92, d.r + (d.y - y0), 0, 0, 7); this.bx.fill()
        this.wx.fillStyle = 'rgba(255,255,255,.85)'; this.wx.beginPath(); this.wx.ellipse(d.x / 4, d.y / 4, d.r * 0.24, d.r * 0.34 + d.v * dt * 0.25, 0, 0, 7); this.wx.fill()
      }
    }
    this.bx.globalCompositeOperation = 'source-over'
    for (const d of this.drops) if (d.v > 0 && d.y - d.last > d.r * (1.5 + this.r() * 2)) { d.last = d.y; this.bead(d.x + (this.r() - 0.5) * d.r * 0.6, d.y - d.r * 1.8, d.r * (0.13 + this.r() * 0.22)); d.r *= 0.992 }
    this.drops = this.drops.filter((d) => d.y < this.H + 30 && d.r > 3.5)
    this.x.clearRect(0, 0, this.W, this.H); this.x.drawImage(this.beads, 0, 0)
    for (const d of this.drops) { const s = 1 + Math.min(0.9, d.v / 260); this.x.drawImage(this.spr[0], d.x - d.r, d.y - d.r * s * 1.3, d.r * 2, d.r * 2.1 * s) }
    this.tex.needsUpdate = true; this.wipe.needsUpdate = true
  }
  dispose() { this.tex.dispose(); this.wipe.dispose() }
}
