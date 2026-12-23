import { live } from './cache'
import { adsb, type AircraftSource } from './aircraft'
import { airports, ApproachLog, type Airport, type FlightFeed, type Observation } from '../flights'

type Watch = { start: number; log: ApproachLog; last?: { at: number; planes: Observation['planes'] } }
const data = globalThis as typeof globalThis & { airportWatches?: Map<string, Watch>; rotation?: number }
const watches = (data.airportWatches ??= new Map<string, Watch>())
const period = 600000
export async function watch(a: Airport, source: AircraftSource = adsb): Promise<Observation> {
  let w = watches.get(a.code)
  if (!w) {
    w = { start: Date.now(), log: new ApproachLog() }
    watches.set(a.code, w)
  }
  const now = Date.now()
  let error = false
  try {
    const result = await source.read(a)
    if (result.at > (w.last?.at ?? 0)) {
      w.last = result
      w.log.observe(a, result.planes, Date.now())
    }
  } catch {
    error = true
  }
  const at = w.last?.at ?? 0
  return {
    start: w.start,
    at,
    planes: (w.last?.planes ?? []).filter((p) => now - p.at < 90000),
    approaches: w.log.history.filter((x) => now - x.at < 86400000),
    error,
    retry: error ? 300000 : 21000,
  }
}
export async function ranking(): Promise<FlightFeed> {
  // A request drives rotation. No sampler runs without a visitor.
  await live(
    'flight-rotation',
    period,
    async () => {
      const index = data.rotation ?? Math.floor(Date.now() / period) % airports.length
      data.rotation = (index + 1) % airports.length
      await watch(airports[index])
      return true
    },
    { stale: period, rest: period },
  ).catch(() => {})
  return rankFields(watches, Date.now())
}
export function rankFields(records: ReadonlyMap<string, Pick<Watch, 'last'>>, now: number): FlightFeed {
  const fields = airports
    .map((a) => {
      const last = records.get(a.code)?.last
      const count = last && now - last.at < period * 3 ? last.planes.filter((p) => last.at - p.at < 60000).length : null
      return { ...a, count, at: last?.at ?? 0 }
    })
    .sort((a, b) => (b.count ?? -1) - (a.count ?? -1) || b.at - a.at)
  return { fields }
}
