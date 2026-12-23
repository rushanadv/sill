// One local half-hour check only. Keep aggregate, time-stamped runway counts, no aircraft identifiers.
import { airports, ApproachLog, safeCall, type Airport, type Plane } from '../src/lib/flights'
import { adsb } from '../src/lib/live/aircraft'
import { json, live, wait } from '../src/lib/live/cache'
async function independent(a: Airport) {
  const { lat, lon } = a
  return live(
    'compare-' + a.code,
    20000,
    async () => {
      const x = await json(
        'https://opensky-network.org/api/states/all?lamin=' +
          (lat - 0.35) +
          '&lamax=' +
          (lat + 0.35) +
          '&lomin=' +
          (lon - 0.55) +
          '&lomax=' +
          (lon + 0.55),
        11000,
        { headers: { 'user-agent': 'AuroraWindow/1.0' } },
      )
      if (!Array.isArray(x.states)) throw Error('No map data')
      const planes: Plane[] = []
      for (const s of x.states) {
        const call = safeCall(s[1])
        if (!call || s[8] || ![3, 5, 6, 7, 9, 10, 11].every((k) => Number.isFinite(s[k]))) continue
        planes.push({
          call,
          type: '',
          at: s[3] * 1000,
          lat: s[6],
          lon: s[5],
          feet: s[7] * 3.28084,
          speed: s[9] * 1.94384,
          heading: s[10],
          rate: s[11] * 196.85,
        })
      }
      return planes
    },
    { stale: 20000, rest: 60000 },
  )
}
async function run() {
  const start = Date.now(),
    results = airports.slice(0, 2).map((a) => ({ a, main: new ApproachLog(), other: new ApproachLog(), good: 0 }))
  console.log(new Date(start).toISOString())
  // Two readings within 65 s confirm an approach, so 45 s is the gentlest pace that still works.
  let refused = false
  for (let n = 0; n <= 40 && !refused; n++) {
    await wait(Math.max(0, start + n * 45000 - Date.now()))
    for (const r of results) {
      try {
        const [obs, planes] = await Promise.all([adsb.read(r.a), independent(r.a)])
        const now = Date.now()
        r.main.observe(r.a, obs.planes, now)
        r.other.observe(r.a, planes, now)
        r.good++
      } catch (e) {
        console.log('gap', n, r.a.code, String(e))
        // The aircraft reader rests by itself. A refusal from the comparison source ends the run.
        if (/opensky.*(429|403)/.test(String(e))) refused = true
      }
    }
    if (n % 4 === 0)
      console.log(
        n,
        new Date().toISOString(),
        results.map((r) => [r.a.code, r.good, r.main.history.length, r.other.history.length]),
      )
  }
  for (const r of results) {
    const pending = [...r.other.history]
    let matched = 0
    for (const x of r.main.history) {
      const i = pending.findIndex((y) => x.end === y.end && Math.abs(x.at - y.at) <= 60000)
      if (i >= 0) {
        matched++
        pending.splice(i, 1)
      }
    }
    console.log(JSON.stringify({ code: r.a.code, good: r.good, matched, observed: r.main.history, independent: r.other.history }))
  }
}
void run()
