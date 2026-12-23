import {
  ecfToLookAngles,
  eciToEcf,
  eciToGeodetic,
  gstime,
  json2satrec,
  jday,
  propagate,
  shadowFraction,
  sunPos,
  type OMMJsonObject,
  type SatRec,
} from './sgp4'
import { sunAlt } from './astro'
export const roles = ['Photographs the Earth', 'Watches the weather', 'Carries people', 'Navigation', 'Internet', 'Other']
export type Site = { lat: number; lon: number }
export interface Track extends Site {
  id: number
  name: string
  role: number
  height: number
  alt: number
  az: number
  epoch: number
  lit: boolean
  next: number | null
  covers: boolean
  swath: number
  bearing: number
}
export interface Report {
  at: number
  fetched: number
  missing: string[]
  totals: number[]
  above: Track[]
  /** Everything above the horizon, seven numbers each: id, bearing, elevation, latitude, longitude, height in km, role. */
  field: number[]
  skipped: number
}
export function mission(name: string) {
  if (/^LANDSAT [89]$/.test(name))
    return {
      owner: 'United States · USGS',
      purpose: 'Land mapping',
      detail: 15,
      swath: 185,
      link: 'https://www.usgs.gov/landsat-missions/landsat-' + name.slice(-1),
    }
  if (/^SENTINEL-2[ABC]$/.test(name))
    return {
      owner: 'European Union · Copernicus',
      purpose: 'Land and vegetation mapping',
      detail: 10,
      swath: 290,
      link: 'https://www.esa.int/missions/about-us/directorates/earth-observation-programmes/copernicus/sentinel-2',
    }
  return null
}
const rad = Math.PI / 180
export function orbit(o: OMMJsonObject) {
  const name = o.OBJECT_NAME,
    id = Number(o.NORAD_CAT_ID),
    instrument = mission(name)
  const role =
    instrument || /^(AQUA$|TERRA$|WORLDVIEW|PLEIADES|SPOT [67]|PLANETSCOPE|FLOCK |SKYSAT|SUPERDOVE|RESOURCESAT|CARTOSAT)/.test(name)
      ? 0
      : o.group === 'weather'
        ? 1
        : id === 25544 || id === 48274
          ? 2
          : o.group === 'gnss'
            ? 3
            : /^(STARLINK|ONEWEB|KUIPER|AMAZON LEO)/.test(name)
              ? 4
              : 5
  return { sat: json2satrec(o), name, id, role, epoch: Date.parse(o.EPOCH + 'Z'), instrument }
}
export function position(sat: SatRec, date: Date) {
  const pos = propagate(sat, date)?.position
  if (!pos) return null
  const sidereal = gstime(date),
    geo = eciToGeodetic(pos, sidereal)
  return { pos, ecf: eciToEcf(pos, sidereal), lat: geo.latitude / rad, lon: geo.longitude / rad, height: geo.height }
}
const observer = (p: Site) => ({ latitude: p.lat * rad, longitude: p.lon * rad, height: 0 })
function nextRise(sat: SatRec, site: Site, time: number) {
  let down = false
  for (let i = 1; i <= 1440; i++) {
    const t = time + i * 60000,
      p = position(sat, new Date(t))
    if (!p) return null
    if (ecfToLookAngles(observer(site), p.ecf).elevation <= 0) down = true
    else if (down) return t
  }
  return null
}
// A pushbroom sensor sweeps a line across the track. Test the strip swept in one second either side of now.
export function footprint(p: Site, ahead: Site, site: Site, swath: number) {
  const local = (q: Site) => [6371 * rad * (((q.lon - p.lon + 540) % 360) - 180) * Math.cos(p.lat * rad), 6371 * rad * (q.lat - p.lat)]
  const [dx, dy] = local(ahead),
    [x, y] = local(site),
    speed = Math.hypot(dx, dy)
  return {
    bearing: Math.atan2(dx, dy),
    covers: speed > 0 && Math.abs(x * dx + y * dy) <= speed * speed && Math.abs(x * dy - y * dx) <= (speed * swath) / 2,
  }
}
export function above(site: Site, orbits: ReturnType<typeof orbit>[], time: number) {
  const totals = roles.map(() => 0),
    objects: Track[] = [],
    field: number[] = [],
    date = new Date(time),
    obs = observer(site),
    sun = sunPos(jday(date)).rsun,
    dark = sunAlt(site.lat, site.lon, time) < -6
  let skipped = 0
  for (const o of orbits) {
    if (Math.abs(o.epoch - time) > 7 * 86400000) {
      skipped++
      continue
    }
    const p = position(o.sat, date)
    if (!p || !Number.isFinite(p.height)) {
      skipped++
      continue
    }
    const angles = ecfToLookAngles(obs, p.ecf)
    if (!(angles.elevation > 0)) continue
    totals[o.role]++
    field.push(o.id, angles.azimuth / rad, angles.elevation / rad, p.lat, p.lon, p.height, o.role)
    if (o.role >= 3) continue
    const swath = o.instrument?.swath ?? 0,
      ahead = swath ? position(o.sat, new Date(time + 1000)) : null
    const coverage = ahead ? footprint(p, ahead, site, swath) : { covers: false, bearing: 0 }
    objects.push({
      id: o.id,
      name: o.name,
      role: o.role,
      epoch: o.epoch,
      lat: p.lat,
      lon: p.lon,
      height: p.height,
      alt: angles.elevation / rad,
      az: angles.azimuth / rad,
      lit: dark && shadowFraction(sun, p.pos) === 0,
      next: swath ? nextRise(o.sat, site, time) : null,
      swath,
      ...coverage,
    })
  }
  return { totals, above: objects.sort((a, b) => Number(b.covers) - Number(a.covers) || b.swath - a.swath || b.alt - a.alt), field, skipped }
}
