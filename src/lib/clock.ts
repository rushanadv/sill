/** The time everyone in a room agrees on. Outside a room it is this device's own clock. */
let offset = 0
export const timeNow = () => Date.now() + offset
export const correctClock = (ms: number) => {
  offset = Number.isFinite(ms) ? ms : 0
}
export interface Sample {
  sent: number
  server: number
  back: number
}
/** The quickest round trip says the most: the error cannot exceed half of it. */
export function clockOffset(samples: Sample[]) {
  const best = samples.reduce<Sample | null>((a, b) => (!a || b.back - b.sent < a.back - a.sent ? b : a), null)
  return best ? best.server - (best.sent + best.back) / 2 : 0
}
