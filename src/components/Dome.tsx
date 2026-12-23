import { useEffect, useRef } from 'react'
import type { Report } from '@/lib/satellites'
const EVERY = 4000,
  rad = Math.PI / 180
/** The whole sky as a circle: straight up in the middle, the horizon around the edge, north at the top. */
export function Dome({ report, tint }: { report: Report | null | undefined; tint: string }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    dots = useRef(new Map<number, { x: number; y: number; X: number; Y: number; role: number; id: number }>()),
    since = useRef(0)
  useEffect(() => {
    const was = dots.current,
      next: typeof was = new Map(),
      f = report?.field ?? []
    for (let i = 0; i < f.length; i += 7) {
      const r = 1 - f[i + 2] / 90,
        X = Math.sin(f[i + 1] * rad) * r,
        Y = -Math.cos(f[i + 1] * rad) * r,
        old = was.get(f[i])
      next.set(f[i], { x: old?.X ?? X, y: old?.Y ?? Y, X, Y, role: f[i + 6], id: f[i] })
    }
    dots.current = next
    since.current = performance.now()
  }, [report])
  useEffect(() => {
    const c = canvas.current!,
      g = c.getContext('2d')!,
      still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0,
      last = 0
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw)
      // Satellites creep at this size, so half the frames are plenty
      if (t - last < (still ? 1000 : 32)) return
      last = t
      const w = c.clientWidth,
        d = Math.min(2, devicePixelRatio)
      if (!w) return
      if (c.width !== Math.round(w * d)) c.width = c.height = Math.round(w * d)
      const R = (w / 2) * 0.93,
        k = still ? 1 : Math.min(1, (t - since.current) / EVERY)
      g.setTransform(d, 0, 0, d, (w / 2) * d, (w / 2) * d)
      g.clearRect(-w, -w, 2 * w, 2 * w)
      g.strokeStyle = 'rgb(220 235 245 / .17)'
      g.lineWidth = 1
      for (const q of [1, 2 / 3, 1 / 3]) {
        g.beginPath()
        g.arc(0, 0, R * q, 0, 7)
        g.stroke()
      }
      for (const s of dots.current.values()) {
        const people = s.role === 2
        g.fillStyle = people ? '#ffe0ac' : s.role === 4 ? 'rgb(190 224 255 / .62)' : 'rgb(236 246 255 / .95)'
        g.beginPath()
        g.arc((s.x + (s.X - s.x) * k) * R, (s.y + (s.Y - s.y) * k) * R, (people ? 3.4 : s.role === 4 ? 0.95 : 1.25) * Math.max(0.66, Math.min(1.1, w / 170)), 0, 7)
        g.fill()
      }
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={canvas} className="dome" style={{ background: `radial-gradient(#050b16 8%,${tint} 130%)` }} />
}
