import airports from '@/data/airports.json'
export { airports }
export type Airport = (typeof airports)[number]
export type Point = { lat: number; lon: number }
export type Plane = Point & {
  call: string
  type: string
  feet: number
  speed: number
  heading: number
  rate: number | null
  at: number
}
export type Approach = { end: string; at: number }
export type Observation = {
  places?: import('./watchPlaces').WatchPlace[]
  at: number
  planes: Plane[]
  start: number
  approaches: Approach[]
  error: boolean
  retry: number
}
export type FlightRank = Airport & { at: number; count: number | null }
export type FlightFeed = { fields: FlightRank[] }
export function xy(origin: Point, p: Point) {
  return { x: (p.lon - origin.lon) * 111.32 * Math.cos((origin.lat * Math.PI) / 180), y: (p.lat - origin.lat) * 110.57 }
}
// A final approach is an observation, never a claim of touchdown.
export function aligned(a: Airport, p: Plane) {
  if (p.rate === null || p.rate > -120 || p.speed < 55 || p.speed > 240 || !Number.isFinite(p.heading)) return null
  const height = p.feet - a.elevation
  if (height < 40 || height > 3500) return null
  let best: { end: string; offset: number; distance: number } | null = null
  for (const runway of a.runways)
    for (const i of [0, 1]) {
      const end = runway[i],
        axis = xy(end, runway[1 - i]),
        v = xy(end, p),
        len = Math.hypot(axis.x, axis.y)
      if (len < 0.5) continue
      const distance = -(axis.x * v.x + axis.y * v.y) / len,
        offset = Math.abs(axis.x * v.y - axis.y * v.x) / len
      const angle = (Math.atan2(axis.x, axis.y) * 180) / Math.PI
      if (
        distance < 0.25 ||
        distance > 14 ||
        offset > Math.min(0.38, 0.13 + 0.035 * distance) ||
        Math.abs(((p.heading - angle + 540) % 360) - 180) > 12
      )
        continue
      if (height < distance * 75 - 180 || height > distance * 300 + 450) continue
      if (!best || offset < best.offset) best = { end: end.name, offset, distance }
    }
  return best
}
export class ApproachLog {
  private pending = new Map<string, { at: number; feet: number; end: string; distance: number }>()
  private recent = new Map<string, number>()
  history: Approach[] = []
  observe(a: Airport, planes: Plane[], now: number) {
    this.history = this.history.filter((e) => now - e.at < 86400000)
    for (const [k, v] of this.pending) if (now - v.at > 65000) this.pending.delete(k)
    for (const [k, t] of this.recent) if (now - t > 600000) this.recent.delete(k)
    for (const p of planes) {
      if (!p.call || now - p.at > 60000 || this.recent.has(p.call)) continue
      const x = aligned(a, p),
        old = this.pending.get(p.call)
      if (!x) {
        this.pending.delete(p.call)
        continue
      }
      if (old && old.end === x.end && p.at > old.at && old.distance > x.distance + 0.1 && old.feet > p.feet + 20 && x.distance < 6) {
        this.history.push({ at: p.at, end: x.end })
        this.recent.set(p.call, p.at)
        this.pending.delete(p.call)
      } else this.pending.set(p.call, { ...x, at: p.at, feet: p.feet })
    }
    return this.history
  }
}
export function safeCall(value: unknown) {
  const call = typeof value === 'string' ? value.trim() : ''
  return /^[A-Z]{3}\d[A-Z\d]{0,4}$/.test(call) && !/^(RCH|RRR|NATO|RAF|BAF|GAF|CNV|DUKE|AME|IAM|CTM|HAF|FAF|QID|SAM|REACH)/.test(call)
    ? call
    : ''
}
