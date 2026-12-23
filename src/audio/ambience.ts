import type { Conditions, View } from '@/lib/types'

/** Every sound is synthesised here, so it can follow the weather exactly. */
export class Ambience {
  private ctx: AudioContext | null = null
  private out!: GainNode
  private g: Record<string, GainNode> = {}
  private f: Record<string, BiquadFilterNode> = {}
  private timer = 0
  private c: Conditions | null = null
  private view: View = 'garden'
  private lamp = true
  on = false

  private boot() {
    const x = (this.ctx = new AudioContext())
    this.out = x.createGain(); this.out.gain.value = 0
    const comp = x.createDynamicsCompressor(); this.out.connect(comp).connect(x.destination)
    const buf = (brown: boolean) => {
      const b = x.createBuffer(2, x.sampleRate * 7, x.sampleRate)
      for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5 } else d[i] = w } }
      return b
    }
    const white = buf(false), brown = buf(true)
    const layer = (name: string, b: AudioBuffer, type: BiquadFilterType, freq: number, q = 0.7) => {
      const s = x.createBufferSource(); s.buffer = b; s.loop = true
      const fl = x.createBiquadFilter(); fl.type = type; fl.frequency.value = freq; fl.Q.value = q
      const g = x.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.out); s.start(0, Math.random() * 5)
      this.g[name] = g; this.f[name] = fl
    }
    layer('rain', white, 'lowpass', 5200); layer('body', brown, 'lowpass', 700)
    layer('wind', brown, 'bandpass', 380, 0.9); layer('gust', white, 'bandpass', 620, 3.2); layer('hush', brown, 'lowpass', 220); layer('fire', brown, 'lowpass', 180)
    // The pad is the only invented sound: a slow open fifth for the aurora.
    const pad = x.createGain(); pad.gain.value = 0; const lp = x.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; pad.connect(lp).connect(this.out); this.g.pad = pad
    ;[110, 164.81, 220.4, 277.6, 329.2].forEach((hz, i) => { const o = x.createOscillator(); o.type = i % 2 ? 'sine' : 'triangle'; o.frequency.value = hz; const g = x.createGain(); g.gain.value = 0.10 / (1 + i * 0.4); const l = x.createOscillator(); l.frequency.value = 0.031 + i * 0.013; const lg = x.createGain(); lg.gain.value = 0.05 / (1 + i * 0.4); l.connect(lg).connect(g.gain); l.start(); o.connect(g).connect(pad); o.start() })
    this.timer = window.setInterval(() => this.tick(), 110)
  }
  private ramp(name: string, v: number, t = 1.6) { const p = this.g[name].gain, n = this.ctx!.currentTime; p.cancelScheduledValues(n); p.setTargetAtTime(v, n, t / 3) }
  private blip(freq: number, dur: number, vol: number, type: OscillatorType = 'sine', bend = 0.6) {
    const x = this.ctx!, o = x.createOscillator(), g = x.createGain(), p = x.createStereoPanner(), n = x.currentTime
    o.type = type; o.frequency.setValueAtTime(freq, n); o.frequency.exponentialRampToValueAtTime(freq * bend, n + dur); g.gain.setValueAtTime(vol, n); g.gain.exponentialRampToValueAtTime(0.0001, n + dur); p.pan.value = Math.random() * 1.6 - 0.8
    o.connect(g).connect(p).connect(this.out); o.start(n); o.stop(n + dur + 0.02)
  }
  private tick() {
    if (!this.on || !this.c || !this.ctx) return
    const c = this.c, inside = this.view === 'window'
    if (c.rain > 0.05) { const n = Math.min(5, 1 + c.rain); for (let i = 0; i < n; i++) if (Math.random() < 0.5) this.blip(inside ? 900 + Math.random() * 1700 : 1700 + Math.random() * 2600, 0.03 + Math.random() * 0.04, inside ? 0.028 : 0.011, 'sine', 0.55) }
    if (inside && this.lamp && Math.random() < 0.12) this.blip(500 + Math.random() * 2200, 0.012, 0.02, 'square', 0.4)
    if (!inside && c.temp > 13 && c.sunAlt < -4 && c.rain < 0.1 && Math.random() < 0.10) for (let k = 0; k < 4; k++) setTimeout(() => this.on && this.blip(4300 + Math.random() * 120, 0.035, 0.007, 'sine', 1), k * 55)
    const t = performance.now() / 1000
    this.f.wind.frequency.setTargetAtTime(300 + 190 * Math.sin(t * 0.21) + 110 * Math.sin(t * 0.53), this.ctx.currentTime, 0.5); this.f.gust.frequency.setTargetAtTime(560 + 260 * Math.sin(t * 0.17 + 1), this.ctx.currentTime, 0.6)
  }
  set(c: Conditions, view: View, lamp: boolean) { this.c = c; this.view = view; this.lamp = lamp; if (this.on) this.mix() }
  private mix() {
    if (!this.ctx || !this.c) return
    const c = this.c, inside = this.view === 'window', r = c.rain > 0.05 ? Math.min(1, 0.22 + Math.pow(c.rain / 8, 0.55)) : 0, w = Math.min(1, c.wind / 45)
    this.f.rain.frequency.setTargetAtTime(inside ? 1300 : 5600, this.ctx.currentTime, 0.4)
    this.ramp('rain', r * (inside ? 0.085 : 0.070)); this.ramp('body', r * (inside ? 0.34 : 0.22)); this.ramp('wind', (0.05 + w * 0.55) * (inside ? 0.40 : 1)); this.ramp('gust', w * w * (inside ? 0.05 : 0.03))
    this.ramp('hush', c.snow > 0.02 ? 0.28 : 0.10); this.ramp('fire', inside && this.lamp ? 0.20 : 0); this.ramp('pad', c.sunAlt < -5 ? Math.min(0.15, 0.02 + c.aurora * 0.004) : 0, 5)
  }
  private soft=false
  duck(value:boolean){this.soft=value;if(this.on&&this.ctx)this.out.gain.setTargetAtTime(value?.2:.9,this.ctx.currentTime,.25)}
  start() { if (!this.ctx) this.boot(); void this.ctx!.resume(); this.on = true; this.out.gain.setTargetAtTime(this.soft?.2:0.9, this.ctx!.currentTime, 1.1); this.mix() }
  stop() { this.on = false; if (this.ctx) this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.35) }
  dispose() { clearInterval(this.timer); void this.ctx?.close() }
}
