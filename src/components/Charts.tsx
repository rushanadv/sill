'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FUEL } from '@/lib/lenses'
import { FUELS } from '@/lib/live/types'
import { here } from '@/lib/words'

type V = (number | null)[]
/** Charts give up some height on short laptop screens so everything still fits. */
const useShort = () => { const [s, set] = useState(false); useEffect(() => { const m = matchMedia('(max-height:760px) and (min-width:761px)'), f = () => set(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, []); return s }
const useWidth = () => { const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(560); useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.max(220, e.contentRect.width))); if (ref.current) o.observe(ref.current); return () => o.disconnect() }, []); return [ref, w] as const }
const nice = (v: number) => { const p = 10 ** Math.floor(Math.log10(Math.max(v, 1e-6))); for (const m of [1, 1.5, 2, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p; return 10 * p }
/** Joins the points that exist. A gap in the data stays a gap. */
const line = (v: V, x: (i: number) => number, y: (v: number) => number) => { let d = '', on = false; v.forEach((q, i) => { if (q === null) { on = false; return } d += `${on ? 'L' : 'M'}${x(i).toFixed(1)} ${y(q).toFixed(1)}`; on = true }); return d }

interface Frame { times: number[]; at: number; onAt: (i: number) => void; onHover: (i: number | null) => void; playing: boolean; onPlay: () => void; label: string; say: (i: number) => string; read: ReactNode; h?: number; replay?: string; inset?: number; children: (x: (i: number) => number, w: number, h: number) => ReactNode }
/** A chart that is also the clock: drag along it and the planet goes back with you. */
export function Clock({ times, at, onAt, onHover, playing, onPlay, label, say, read, h: tall = 150, replay = 'Replay the day', inset = 0, children }: Frame) {
  const short = useShort(), h = short ? Math.min(tall, 96) : tall
  const [ref, w] = useWidth(), n = times.length, x = (i: number) => inset + (i / Math.max(1, n - 1)) * (w - inset * 2), end = times[n - 1] * 1e3, mins = Math.round((end - times[at] * 1e3) / 60000)
  const when = mins < 1 ? 'Latest reading' : `${here(times[at] * 1e3)}, ${mins < 60 ? `${mins} min` : `${(mins / 60).toFixed(mins % 60 ? 1 : 0)} h`} earlier`
  const step = Math.max(1, Math.round((n - 1) / 4))
  return (
    <div className="clock">
      <div className="clock-head"><output>{when}</output><button className="link" onClick={onPlay} aria-pressed={playing}>{playing ? 'Stop' : replay}</button></div>
      <div className="plot" ref={ref} style={{ height: h }} onPointerMove={(e) => { if (e.pointerType === 'touch' || e.buttons) return; const b = e.currentTarget.getBoundingClientRect(); onHover(Math.round(Math.min(1, Math.max(0, (e.clientX - b.left - inset) / (b.width - inset * 2))) * (n - 1))) }} onPointerLeave={() => onHover(null)}>
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">{children(x, w, h)}{at < n - 1 && <rect className="ahead" x={x(at)} y={-1} width={w - x(at) + 1} height={h + 1} />}<line className="hand" x1={x(at)} x2={x(at)} y1={-4} y2={h + 4} /></svg>
        <input type="range" min={0} max={n - 1} step={1} value={at} style={inset ? { left: inset - 11, width: w - inset * 2 + 22 } : undefined} aria-label={label} aria-valuetext={`${when}. ${say(at)}`} onChange={(e) => { onHover(null); onAt(+e.target.value) }} />
      </div>
      <div className="axis" aria-hidden="true">{times.map((t, i) => (i % step === 0 && (i === n - 1 || n - 1 - i >= step * 0.7)) || i === n - 1 ? <span key={t} style={{ left: x(i) }}>{i === n - 1 ? 'latest' : here(t * 1e3)}</span> : null)}</div>
      <div className="readout">{read}</div>
    </div>
  )
}

/** How much of the usual level is getting through. The space under the line is what is missing. */
export function UsualPlot({ v, at, x, w, h }: { v: V; at: number; x: (i: number) => number; w: number; h: number }) {
  const lo = Math.min(...v.filter((q): q is number => q !== null), 0.9), floor = lo < 0.45 ? 0 : lo < 0.75 ? 0.4 : 0.7, top = 1.12, y = (q: number) => h - ((Math.min(top, q) - floor) / (top - floor)) * h
  const pts = v.map((q, i) => (q === null ? null : [x(i), y(q)] as const)).filter((p): p is readonly [number, number] => !!p), q = v[at]
  return (<>
    {pts.length > 1 && <path className="gap" d={`M${pts[0][0]} ${y(1)}${pts.map((p) => `L${p[0].toFixed(1)} ${Math.max(p[1], y(1)).toFixed(1)}`).join('')}L${pts.at(-1)![0]} ${y(1)}Z`} />}
    <line className="ref" x1={0} x2={w} y1={y(1)} y2={y(1)} /><text className="tick" x={0} y={y(1) - 7}>usual level</text>
    <line className="base" x1={0} x2={w} y1={h - 0.5} y2={h - 0.5} /><text className="tick" x={0} y={h - 7}>{Math.round(floor * 100)}% of usual</text>
    <path className="ln" d={line(v, x, y)} />{q !== null && q !== undefined && <circle className="dot" cx={x(at)} cy={y(q)} r={5} />}
  </>)
}

export function MixPlot({ mix, at, x, h }: { mix: (number[] | null)[]; at: number; x: (i: number) => number; h: number }) {
  const rows = mix.map((m) => { if (!m) return null; const t = m.reduce((a, b) => a + b, 0) || 1; let s = 0; return m.map((q) => { const a = s; s += q / t; return [a, s] as const }) })
  const seg: number[][] = []
  rows.forEach((r, i) => { if (!r) return; const l = seg.at(-1); if (l && l.at(-1) === i - 1) l.push(i); else seg.push([i]) })
  return (<>{FUELS.map((f, k) => seg.filter((s) => s.length > 1 && s.some((i) => rows[i]![k][1] - rows[i]![k][0] > 0.004)).map((s) => <path key={f + s[0]} className="lay" fill={FUEL[f].hex} d={`${s.map((i, j) => `${j ? 'L' : 'M'}${x(i).toFixed(1)} ${(h - rows[i]![k][1] * h).toFixed(1)}`).join('')}${[...s].reverse().map((i) => `L${x(i).toFixed(1)} ${(h - rows[i]![k][0] * h).toFixed(1)}`).join('')}Z`} />))}{rows[at] && null}</>)
}

export function DustPlot({ v, model, mean, last: seen = null, at, x, w, h }: { v: V; model: V | null; mean: number | null; last?: number | null; at: number; x: (i: number) => number; w: number; h: number }) {
  const all = [...v, ...(model ?? []), mean, seen].filter((q): q is number => q !== null), top = nice(Math.max(12, ...all) * 1.08), y = (q: number) => h - (q / top) * h, solid = v.some((q) => q !== null), q = solid ? v[at] : model?.[at]
  // the average's label sits wherever the lines leave it the most room
  const my = mean === null ? 0 : y(mean) < 36 ? y(mean) + 18 : y(mean) - 7, clear = (s: number, ty: number, wide = 136) => Math.min(99, ...[...v, ...(model ?? [])].map((z, i) => { const p = x(i % v.length); return z === null || p < s - 6 || p > s + wide ? 99 : Math.abs(y(z) - (ty - 4)) })), room = (s: number) => clear(s, my)
  const mx = [0, 0.22, 0.42].map((k) => k * w).reduce((a, b) => (room(b) > room(a) + 6 ? b : a))
  const tx = [0, 0.25, 0.5].map((k) => k * w).reduce((a, b) => (clear(b, 14, 64) > clear(a, 14, 64) + 6 ? b : a))
  const ny = seen === null ? 0 : [y(seen) - 12, y(seen) + 22].filter((t) => t > 12 && t < h - 4 && (mean === null || Math.abs(y(mean) - (t - 4)) > 9)).reduce((a, b) => (clear(w - 135, b) > clear(w - 135, a) ? b : a), y(seen) - 12)
  const last = v.length - 1 - [...v].reverse().findIndex((z) => z !== null), first = v.findIndex((z) => z !== null)
  return (<>
    <line className="grid" x1={0} x2={w} y1={0.5} y2={0.5} />{(mean === null || y(mean) > 24) && <text className="tick" x={tx} y={14}>{top} µg/m³</text>}<line className="base" x1={0} x2={w} y1={h - 0.5} y2={h - 0.5} />
    {solid && <path className="wash" d={`${line(v, x, y)}L${x(last)} ${h}L${x(first)} ${h}Z`} />}
    {mean !== null && <><line className="ref" x1={0} x2={w} y1={y(mean)} y2={y(mean)} /><text className="tick" x={mx} y={my}>24 hour average, {Math.round(mean)}{y(mean) > 24 ? '' : ' µg/m³'}</text></>}
    {seen !== null && <><line className="rise" x1={w} x2={w} y1={y(seen)} y2={y(mean ?? 0)} /><circle className="dot" cx={w} cy={y(seen)} r={6} /><text className="tick now" x={w - 13} y={ny} textAnchor="end">measured now, {Math.round(seen)}</text></>}
    {model && <path className={`ln model ${solid ? 'back' : ''}`} d={line(model, x, y)} />}
    {solid && <path className="ln" d={line(v, x, y)} />}{q != null && <circle className={`dot ${solid ? '' : 'soft'}`} cx={x(at)} cy={y(q)} r={solid ? 5 : 4} />}
  </>)
}

export function BarsPlot({ v, at, x, w, h }: { v: V; at: number; x: (i: number) => number; w: number; h: number }) {
  const bw = Math.min(22, w / v.length - 4)
  return (<><line className="base" x1={0} x2={w} y1={h - 0.5} y2={h - 0.5} />{v.map((q, i) => q ? <path key={i} className={`bar ${i === at ? 'on' : ''}`} d={(() => { const X = x(i) - bw / 2, H = Math.max(3, (q / 255) * h), r = Math.min(4, H, bw / 2); return `M${X} ${h}V${h - H + r}q0 ${-r} ${r} ${-r}H${X + bw - r}q${r} 0 ${r} ${r}V${h}Z` })()} /> : null)}</>)
}

/** A small line for one source against its own usual level. */
export function Spark({ v, usual }: { v: V; usual: V }) {
  const w = 380, h = 54, all = [...v, ...usual].filter((q): q is number => q !== null), hi = Math.max(...all), lo = Math.min(...all, hi * 0.9), y = (q: number) => 4 + (1 - (q - lo) / Math.max(1e-9, hi - lo)) * (h - 8), x = (i: number) => (i / (v.length - 1)) * w
  return <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true"><path className="ref" d={line(usual, x, y)} /><path className="ln" d={line(v, x, y)} /></svg>
}
