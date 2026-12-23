import { get, live, pool } from './cache'
import type { OMMJsonObject } from 'satellite.js'

const groups = ['stations', 'weather', 'resource', 'gnss', 'active'] as const
type Group = (typeof groups)[number]
const ttl = 6 * 3600000
const fields = [
  'MEAN_MOTION',
  'ECCENTRICITY',
  'INCLINATION',
  'RA_OF_ASC_NODE',
  'ARG_OF_PERICENTER',
  'MEAN_ANOMALY',
  'NORAD_CAT_ID',
  'ELEMENT_SET_NO',
  'BSTAR',
  'MEAN_MOTION_DOT',
  'MEAN_MOTION_DDOT',
] as const
function parse(value: unknown): OMMJsonObject[] {
  if (!Array.isArray(value)) throw Error('Unexpected GP response')
  const rows: OMMJsonObject[] = []
  for (const v of value) {
    if (
      !v ||
      typeof v.OBJECT_NAME !== 'string' ||
      v.OBJECT_NAME.length > 100 ||
      typeof v.OBJECT_ID !== 'string' ||
      v.OBJECT_ID.length > 32 ||
      !/^\d{4}-\d\d-\d\dT[\d:.]+$/.test(v.EPOCH) ||
      !Number.isFinite(Date.parse(v.EPOCH + 'Z'))
    )
      continue
    if (
      !fields.every((k) => typeof v[k] === 'number' && Number.isFinite(v[k])) ||
      !Number.isSafeInteger(v.NORAD_CAT_ID) ||
      v.MEAN_MOTION <= 0 ||
      v.MEAN_MOTION > 20 ||
      v.ECCENTRICITY < 0 ||
      v.ECCENTRICITY >= 1
    )
      continue
    rows.push({
      OBJECT_NAME: v.OBJECT_NAME.replace(/[\u0000-\u001f]/g, ''),
      OBJECT_ID: v.OBJECT_ID,
      EPOCH: v.EPOCH,
      ...Object.fromEntries(fields.map((k) => [k, v[k]])),
    } as OMMJsonObject)
  }
  if (!rows.length) throw Error('No valid orbit elements')
  return rows
}
function group(name: Group) {
  return live(
    'gp-v1-' + name,
    ttl,
    async () => {
      const r = await get('https://celestrak.org/NORAD/elements/gp.php?GROUP=' + name + '&FORMAT=JSON', 60000, { redirect: 'error' })
      return { at: Date.now(), rows: parse(await r.json()) }
    },
    { keep: true, stale: ttl, rest: ttl },
  )
}
export async function catalog() {
  const batches = await pool([...groups], 2, group)
  const unique = new Map<number | string, OMMJsonObject>()
  const missing: string[] = []
  let fetched = Date.now()
  batches.forEach((b, i) => {
    if (!b) {
      missing.push(groups[i])
      return
    }
    fetched = Math.min(fetched, b.at)
    for (const o of b.rows) if (!unique.has(o.NORAD_CAT_ID)) unique.set(o.NORAD_CAT_ID, { ...o, group: groups[i] })
  })
  return { fetched, missing, rows: [...unique.values()] }
}
