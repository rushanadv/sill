import { altAz, moonLit, moonEq } from '@/lib/astro'
import type { Conditions, ShowerNow } from '@/lib/types'
import { pct } from '@/lib/words'
export const rateAt = (sh: ShowerNow | null, p: { lat: number; lon: number }, c: Conditions) => {
  const dark = Math.min(1, Math.max(0, (-7 - c.sunAlt) / 9)),
    m = moonEq(c.time),
    mAlt = altAz(m.ra, m.dec, p.lat, p.lon, c.time).alt
  const r = 7 + (sh ? sh.zhr * Math.max(0, Math.sin((altAz(sh.ra, sh.dec, p.lat, p.lon, c.time).alt * Math.PI) / 180)) : 0)
  return r * dark * (1 - 0.6 * moonLit(c.time) * Math.min(1, Math.max(0, (mAlt + 2) / 27))) * (1 - c.cloud)
}
export const moonWord = (p: { lat: number; lon: number }, c: Conditions) => {
  if (c.sunAlt > -10) return 'not dark yet'
  const m = moonEq(c.time),
    up = altAz(m.ra, m.dec, p.lat, p.lon, c.time).alt > 0,
    lit = moonLit(c.time)
  return !up || lit < 0.04 ? 'no moonlight' : `moon is up, ${pct(lit * 100)} full`
}
