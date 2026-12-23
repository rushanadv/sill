import ZONES from '@/data/zones.json'
import { kmBetween } from './places'
/** The visitor's own city. It is only ever a city, never the exact spot, and it is kept on this device. */
export interface HomeCity { name: string; country: string; lat: number; lon: number; guessed?: boolean }
const nation = (code: string) => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}
/** The clock's time zone names a city, often the wrong one, so the page says that it is a guess. */
export function guessHome(zone: string): HomeCity | null {
  const c = Object.hasOwn(ZONES, zone) ? (ZONES as unknown as Record<string, [string, string, number, number]>)[zone] : null
  return c && { name: c[0], country: nation(c[1]), lat: c[2], lon: c[3], guessed: true }
}
export function parseHome(text: string | null): HomeCity | null {
  try {
    const h = JSON.parse(text ?? 'null')
    if (typeof h?.name !== 'string' || !h.name || h.name.length > 120) return null
    if (!(Math.abs(h.lat) <= 90 && Math.abs(h.lon) <= 180)) return null
    return { name: h.name, country: typeof h.country === 'string' ? h.country.slice(0, 120) : '', lat: +h.lat, lon: +h.lon }
  } catch {
    return null
  }
}
export function readHome(): HomeCity | null {
  try {
    const kept = parseHome(localStorage.getItem('home')) ?? parseHome(localStorage.getItem('follow'))
    if (kept) return kept
  } catch {}
  return guessHome(Intl.DateTimeFormat().resolvedOptions().timeZone)
}
export function keepHome({ name, country, lat, lon }: HomeCity) {
  try {
    localStorage.setItem('home', JSON.stringify({ name, country, lat, lon }))
  } catch {}
}
/** Turns a precise position into the nearest city, inside the browser, so the position itself goes nowhere. */
export async function nearestCity(lat: number, lon: number): Promise<HomeCity> {
  const lists = await Promise.all([import('@/data/cities.json'), import('@/data/towns.json')])
  let best: (string | number)[] = [],
    km = Infinity
  for (const [i, l] of lists.entries())
    for (const c of l.default as (string | number)[][]) {
      // A large city a little further off is still the name people use
      const d = kmBetween(lat, lon, +c[2], +c[3]) + (i ? 15 : 0)
      if (d < km) {
        km = d
        best = c
      }
    }
  return { name: String(best[0]), country: nation(String(best[1])), lat: +best[2], lon: +best[3] }
}
