import type { ShowerNow } from './types'
// International Meteor Organization working list, major showers only.
// [code, name, parent, peak month, peak day, days before, days after, RA, Dec, km/s, ZHR, falloff]
const LIST: [string, string, string, number, number, number, number, number, number, number, number, number][] = [
  ['QUA', 'Quadrantids', 'asteroid 2003 EH1', 1, 3, 6, 9, 230, 49, 41, 80, 1.1],
  ['LYR', 'Lyrids', 'comet Thatcher', 4, 22, 8, 8, 271, 34, 49, 18, 0.28],
  ['ETA', 'Eta Aquariids', 'comet Halley', 5, 6, 17, 22, 338, -1, 66, 50, 0.08],
  ['SDA', 'Southern Delta Aquariids', 'comet 96P/Machholz', 7, 31, 19, 23, 340, -16, 41, 25, 0.07],
  ['PER', 'Perseids', 'comet Swift-Tuttle', 8, 13, 27, 11, 48, 58, 59, 100, 0.14],
  ['ORI', 'Orionids', 'comet Halley', 10, 21, 19, 17, 95, 16, 66, 20, 0.08],
  ['LEO', 'Leonids', 'comet Tempel-Tuttle', 11, 17, 11, 13, 152, 22, 71, 15, 0.25],
  ['GEM', 'Geminids', 'asteroid Phaethon', 12, 14, 10, 6, 112, 33, 35, 150, 0.3],
  ['URS', 'Ursids', 'comet 8P/Tuttle', 12, 22, 5, 4, 217, 76, 33, 10, 0.35],
]
const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function showerAt(ms: number): ShowerNow | null {
  const y = new Date(ms).getUTCFullYear()
  let best: ShowerNow | null = null
  for (const [code, name, parent, mo, da, before, after, ra, dec, speed, zhr, k] of LIST) {
    for (const yy of [y - 1, y, y + 1]) {
      const d = (ms - Date.UTC(yy, mo - 1, da, 12)) / 86400000
      if (d < -before || d > after) continue
      const rate = zhr * Math.pow(10, -k * Math.max(0, Math.abs(d) - 0.5))
      if (!best || rate > best.zhr) best = { code, name, parent, ra, dec, speed, zhr: rate, peak: `${da} ${M[mo - 1]}`, daysToPeak: -d }
    }
  }
  return best
}
/** Meteors that belong to no shower. A dark site sees roughly this many an hour. */
export const SPORADIC = 7
