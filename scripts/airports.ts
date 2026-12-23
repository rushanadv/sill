import { parse } from 'csv-parse/sync'
import { writeFile } from 'node:fs/promises'
import { live, get } from '../src/lib/live/cache'
const wanted =
  'EGLL EDDF EHAM LFPG LEMD LIRF EDDM LTFM KATL KORD KLAX KJFK KDFW KSFO KDEN CYYZ MMMX SBGR SAEZ FAOR HECA OMDB OTHH VIDP WSSS VHHH RJTT RKSI YSSY NZAA'.split(
    ' ',
  )
async function csv(name: string) {
  const data = await live(
    'ourairports-' + name,
    86400000,
    async () => (await get('https://davidmegginson.github.io/ourairports-data/' + name + '.csv', 90000)).text(),
    { keep: true, stale: 86400000 },
  )
  return parse(data, { columns: true, bom: true, skip_empty_lines: true }) as Record<string, string>[]
}
async function build() {
  const [fields, runways] = await Promise.all([csv('airports'), csv('runways')])
  const list = wanted.map((code) => {
    const a = fields.find((x) => x.ident === code && x.type === 'large_airport')
    if (!a) throw Error(code)
    const ends = runways
      .filter(
        (r) =>
          r.airport_ident === code &&
          r.closed === '0' &&
          r.le_latitude_deg &&
          r.he_latitude_deg &&
          r.le_longitude_deg &&
          r.he_longitude_deg &&
          /^\d{1,2}[LRC]?$/.test(r.le_ident) &&
          /^\d{1,2}[LRC]?$/.test(r.he_ident),
      )
      .map((r) => ['le', 'he'].map((k) => ({ name: r[k + '_ident'], lat: +r[k + '_latitude_deg'], lon: +r[k + '_longitude_deg'] })))
    if (
      !ends.length ||
      ends.flat().some((e) => !Number.isFinite(e.lat) || !Number.isFinite(e.lon) || Math.abs(e.lat) > 90 || Math.abs(e.lon) > 180)
    )
      throw Error('Runway geometry ' + code)
    return {
      code,
      name: a.name,
      city: a.municipality || a.name,
      lat: +a.latitude_deg,
      lon: +a.longitude_deg,
      elevation: +a.elevation_ft,
      runways: ends,
    }
  })
  console.log(list.map((a) => a.code + ' ' + a.runways.length))
  await writeFile('src/data/airports.json', JSON.stringify(list, null, 2) + '\n')
}
void build()
