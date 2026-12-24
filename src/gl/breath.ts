import * as THREE from 'three'
import { rng } from './noise'

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
/** Cuts a name in two where it reads best, or leaves it whole. */
export function lines(name: string): string[] {
  if (name.length < 11) return [name]
  const cuts = [...name.matchAll(/[\s-]/g)].map((m) => m.index)
  if (!cuts.length) return [name]
  const at = cuts.sort((a, b) => Math.abs(a - name.length / 2) - Math.abs(b - name.length / 2))[0]
  return [name.slice(0, at + (name[at] === '-' ? 1 : 0)), name.slice(at + 1)]
}
/** What a finger leaves on misted glass: a name, the drips below it, and wherever a hand has wiped. */
export class Breath {
  ink: THREE.CanvasTexture
  hand: THREE.CanvasTexture
  wiped = 0
  private W = 1280
  private H: number
  private x: CanvasRenderingContext2D
  private hx: CanvasRenderingContext2D
  private full: HTMLCanvasElement
  private fx: CanvasRenderingContext2D
  private rows: { y0: number; y1: number; x0: number; x1: number }[] = []
  private drips: { x: number; y: number; long: number; wait: number; r: number; at: number }[] = []
  private t = -1
  private last: { x: number; y: number; when: number } | null = null
  private wet = 0
  private tick = 0
  constructor(aspect: number) {
    if (aspect < 1) this.W = 768
    this.H = Math.round(this.W / aspect)
    this.x = canvas(this.W, this.H).getContext('2d')!
    this.hx = canvas(this.W >> 2, this.H >> 2).getContext('2d')!
    this.full = canvas(this.W, this.H)
    this.fx = this.full.getContext('2d', { willReadFrequently: true })!
    for (const g of [this.x, this.hx]) {
      g.fillStyle = '#000'
      g.fillRect(0, 0, g.canvas.width, g.canvas.height)
    }
    this.ink = new THREE.CanvasTexture(this.x.canvas)
    this.hand = new THREE.CanvasTexture(this.hx.canvas)
    for (const t of [this.ink, this.hand]) {
      t.generateMipmaps = false
      t.minFilter = THREE.LinearFilter
    }
  }
  /** Writes a name into a box given in fractions of the glass, from its top left corner. */
  write(name: string, family: string, box: { x: number; y: number; w: number; h: number }, instant = false) {
    const g = this.fx,
      { W, H } = this,
      text = lines(name),
      w = box.w * W,
      h = box.h * H,
      font = (s: number) => `400 ${s}px ${family}`
    g.clearRect(0, 0, W, H)
    g.font = font(100)
    const wide = Math.max(...text.map((l, i) => g.measureText(l).width + i * 16)),
      size = Math.min((w / (wide + 24)) * 100, h / (text.length * 0.98 + 0.12), H * (W < H ? 0.17 : 0.4))
    g.font = font(size)
    g.fillStyle = g.strokeStyle = '#fff'
    g.lineJoin = g.lineCap = 'round'
    g.lineWidth = Math.max(W * 0.0042, size * 0.052)
    this.rows = []
    text.forEach((l, i) => {
      const x = box.x * W + size * (0.07 + i * 0.16),
        y = box.y * H + size * (0.88 + i * 0.98),
        long = g.measureText(l).width
      g.save()
      g.translate(x, y)
      g.rotate(-0.022)
      g.fillText(l, 0, 0)
      g.strokeText(l, 0, 0)
      g.restore()
      this.rows.push({ x0: x - size * 0.1, x1: x + long + size * 0.12, y0: y - size * 0.98, y1: y + size * 0.42 })
    })
    // Water gathers at the lowest points of the letters and runs from a few of them
    const r = rng(name.length * 71 + name.charCodeAt(0)),
      row = this.rows.at(-1)!,
      d = g.getImageData(0, 0, W, H).data
    this.drips = []
    for (let i = 0; i < 5; i++) {
      const x = Math.round(row.x0 + (row.x1 - row.x0) * (0.1 + 0.17 * i + r() * 0.1))
      let y = Math.min(H - 1, Math.round(row.y1))
      while (y > row.y0 && d[(y * W + x) * 4 + 3] < 128) y--
      if (y > row.y0 + size * 0.3) this.drips.push({ x, y: y - 3, long: size * (0.16 + r() * 0.75), wait: 0.4 + r() * 7, r: size * (0.011 + r() * 0.009), at: 0 })
    }
    this.t = instant ? 99 : 0
    if (instant) for (const q of this.drips) q.at = 1
    this.draw()
  }
  private draw() {
    const g = this.x,
      { W, H } = this
    g.fillStyle = '#000'
    g.fillRect(0, 0, W, H)
    let left = this.t / (0.55 + 0.5 * this.rows.length)
    left *= this.rows.length
    for (const q of this.rows) {
      const k = Math.min(1, Math.max(0, left--))
      if (!k) break
      const x = q.x0 + (q.x1 - q.x0) * k,
        lean = (q.y1 - q.y0) * 0.12
      g.save()
      g.beginPath()
      g.moveTo(0, q.y0)
      g.lineTo(x + lean, q.y0)
      g.lineTo(x - lean, q.y1)
      g.lineTo(0, q.y1)
      g.clip()
      g.drawImage(this.full, 0, 0)
      g.restore()
    }
    g.strokeStyle = g.fillStyle = 'rgb(255 255 255 / .8)'
    g.lineCap = 'round'
    for (const q of this.drips)
      if (q.at > 0) {
        const y = q.y + q.long * q.at
        g.lineWidth = q.r * 1.5
        g.beginPath()
        g.moveTo(q.x, q.y)
        g.quadraticCurveTo(q.x + q.r * 1.4, (q.y + y) / 2, q.x, y)
        g.stroke()
        g.beginPath()
        g.ellipse(q.x, y, q.r * 1.25, q.r * 1.7, 0, 0, 7)
        g.fill()
      }
    this.ink.needsUpdate = true
  }
  /** A hand on the glass, in fractions from the bottom left as the picture on it is. */
  touch(u: number, v: number) {
    const g = this.hx,
      { width: w, height: h } = g.canvas,
      x = u * w,
      y = (1 - v) * h,
      now = performance.now(),
      p = this.last && now - this.last.when < 160 ? this.last : { x, y },
      size = Math.min(w, h) * 0.13
    this.wiped += Math.hypot(x - p.x, y - p.y) / w
    this.last = { x, y, when: now }
    for (const [k, a] of [[1.7, 0.05], [1.45, 0.07], [1.2, 0.1], [0.95, 0.15], [0.7, 0.24], [0.45, 0.34]]) {
      g.strokeStyle = `rgb(255 255 255 / ${a})`
      g.lineCap = g.lineJoin = 'round'
      g.lineWidth = size * k
      g.beginPath()
      g.moveTo(p.x, p.y)
      g.lineTo(x + 0.01, y)
      g.stroke()
    }
    this.wet = 9
    this.hand.needsUpdate = true
  }
  dry() {
    this.wet = 0
    this.hx.fillStyle = '#000'
    this.hx.fillRect(0, 0, this.hx.canvas.width, this.hx.canvas.height)
    this.hand.needsUpdate = true
  }
  update(dt: number) {
    this.tick++
    if (this.wet > 0 && this.tick % 4 === 0) {
      // The mist comes back, slowly
      this.wet -= dt * 4
      this.hx.fillStyle = 'rgb(0 0 0 / .022)'
      this.hx.fillRect(0, 0, this.hx.canvas.width, this.hx.canvas.height)
      if (this.wet <= 0) this.dry()
      this.hand.needsUpdate = true
    }
    if (this.t < 0 || (this.t > 3 && this.drips.every((q) => q.at >= 1))) return
    this.t += dt
    let moved = this.t < 2.4
    if (this.t > 1.4)
      for (const q of this.drips)
        if (q.at < 1 && (q.wait -= dt) < 0) {
          q.at = Math.min(1, q.at + dt * (0.05 + 0.5 * Math.max(0, Math.sin(q.at * 21 + q.x)) ** 3))
          moved = true
        }
    if (moved && (this.t < 2.4 || this.tick % 3 === 0)) this.draw()
  }
  dispose() {
    this.ink.dispose()
    this.hand.dispose()
  }
}
