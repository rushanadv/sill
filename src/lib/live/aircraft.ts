import { reserve } from './flightBudget'
import { live, get } from './cache'
import { safeCall, type Plane, type Airport } from '../flights'
export interface AircraftSource {
  read(a: Airport): Promise<{ at: number; planes: Plane[] }>
}
export function cleanPlane(r: Record<string, unknown>, at: number): Plane | null {
  if (
    (r.dbFlags != null && !Number.isInteger(r.dbFlags)) ||
    (Number(r.dbFlags ?? 0) & 13) !== 0 ||
    r.mil ||
    r.ladd ||
    r.pia ||
    r.privacy ||
    r.military
  )
    return null
  const call = safeCall(r.flight)
  const { lat, lon, gs, track, alt_baro, seen_pos } = r
  if (!call || typeof r.t !== 'string' || !/^[A-Z0-9]{2,5}$/.test(r.t) || /^(F1[568]|F35|A400|C17|C130|EUFI|B52|KC)/.test(r.t))
    return null
  if (
    typeof lat !== 'number' ||
    typeof lon !== 'number' ||
    typeof gs !== 'number' ||
    typeof track !== 'number' ||
    typeof alt_baro !== 'number' ||
    typeof seen_pos !== 'number'
  )
    return null
  if (
    ![lat, lon, gs, track, alt_baro, seen_pos].every(Number.isFinite) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180 ||
    seen_pos < 0 ||
    seen_pos > 90 ||
    gs < 0 ||
    gs > 800 ||
    track < 0 ||
    track > 360 ||
    alt_baro < -2000 ||
    alt_baro > 65000
  )
    return null
  return {
    call,
    type: r.t,
    lat,
    lon,
    speed: gs,
    heading: track,
    feet: alt_baro,
    at: at - seen_pos * 1000,
    rate: typeof r.baro_rate === 'number' && Math.abs(r.baro_rate) <= 20000 ? r.baro_rate : null,
  }
}
/** How long to leave the feed alone. A refusal names its own wait, since short bursts and the whole day have separate limits. */
export function restFor(e: unknown, now: number) {
  const { status, retryAfter } = (e ?? {}) as { status?: number; retryAfter?: string | null }
  if (status === 403) return 86400000
  if (status !== 429) return 60000
  const said = retryAfter ? (/^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - now) : NaN
  return Number.isFinite(said) ? Math.min(86400000, Math.max(60000, said + 1000)) : 900000
}
const api = globalThis as typeof globalThis & { flightRetry?: number }
export const adsb: AircraftSource = {
  async read(a) {
    if (Date.now() < (api.flightRetry ?? 0)) throw Error('Aircraft feed resting')
    return live(
      'planes-' + a.code,
      20000,
      async () => {
        try {
          await reserve()
          const r = await get('https://api.adsb.lol/v2/point/' + a.lat.toFixed(4) + '/' + a.lon.toFixed(4) + '/20', 12000, {
            headers: { 'user-agent': 'AuroraWindow/1.0' },
            redirect: 'error',
          })
          const j = await r.json(),
            at = j.now > 1e12 ? j.now : j.now * 1000
          if (!Array.isArray(j.ac) || !Number.isFinite(at) || at > Date.now() + 5000 || Date.now() - at > 60000)
            throw Error('Observation time unavailable')
          const planes = new Map<string, Plane>()
          for (const x of j.ac) {
            const p = x && cleanPlane(x, at)
            if (p && p.at > (planes.get(p.call)?.at ?? 0)) planes.set(p.call, p)
          }
          return { at, planes: Array.from(planes.values()) }
        } catch (e) {
          api.flightRetry = Date.now() + restFor(e, Date.now())
          throw e
        }
      },
      { stale: 20000, rest: 60000 },
    )
  },
}
