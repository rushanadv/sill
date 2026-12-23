'use client'
import type { Conditions, Mode } from '@/lib/types'
import { clock, cloudWord, light, reading, skyCss } from '@/lib/words'

interface P { hours: Conditions[] | null; failed: boolean; offset: number; mode: Mode; value: number; onChange: (n: number) => void; now: number; score: (m: Mode, c: Conditions) => number }

/** The next eighteen hours as one strip of sky. Drag along it and the scene follows. */
export function Night({ hours, failed, offset, mode, value, onChange, now, score }: P) {
  if (!hours) return <p className="night-wait">{failed ? 'The hourly forecast did not load, so this is the sky right now only.' : 'Fetching the hours ahead.'}</p>
  const n = hours.length - 1
  const bg = `linear-gradient(90deg, ${hours.map((h, i) => `${skyCss(h.sunAlt, h.cloud)} ${((i / n) * 100).toFixed(1)}%`).join(', ')})`
  const s = hours.map((h) => score(mode, h)), top = Math.max(...s), best = top > 0.02 ? s.indexOf(top) : -1
  const path = `M0 40 ${hours.map((h, i) => `L${((i / n) * 100).toFixed(2)} ${(40 - (top > 0 ? (s[i] / top) * 27 : 0)).toFixed(2)}`).join(' ')} L100 40Z`
  const h = hours[value], when = value === 0 ? 'Now' : clock(h.time, offset)
  const text = value === 0 ? `Now, ${clock(now, offset)}` : `${when}, ${light(h.sunAlt)}`
  return (
    <div className="night">
      <div className="night-head">
        <output className="when">{text}</output>
        {best > 0 && <button className="best" onClick={() => onChange(best)} disabled={value === best}>{value === best ? 'This is the best hour' : `Best hour: ${clock(hours[best].time, offset)}`}</button>}
        {value > 0 && <button className="best" onClick={() => onChange(0)}>Back to now</button>}
      </div>
      <div className="strip" style={{ background: bg }}>
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d={path} /></svg>
        <i className="knob" style={{ left: `${(value / n) * 100}%` }} />
        <input type="range" min={0} max={n} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label="Hour of the night" aria-valuetext={`${text}. ${reading(mode, h, 0).replace('0 meteors an hour', cloudWord(h.cloud))}`} />
      </div>
      <div className="ticks" aria-hidden="true">{hours.map((x, i) => i % 3 === 0 && <span key={x.time} style={{ left: `${(i / n) * 100}%` }}>{i === 0 ? 'now' : clock(x.time, offset)}</span>)}</div>
    </div>
  )
}
