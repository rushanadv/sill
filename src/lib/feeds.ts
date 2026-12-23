import { altAz, moonEq, moonLit, sunAlt } from './astro'
import { PLACES } from './places'
import { SPORADIC, showerAt } from './showers'
import type { Conditions, Mode, Place, PlaceForecast, RankedPlace, ShowerNow, SkyPayload } from './types'
import GLOW from '@/data/glow.json'

const OVATION = 'https://services.swpc.noaa.gov/json/ovation_aurora_latest.json'
const KP = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json'
const METEO = 'https://api.open-meteo.com/v1/forecast'
const VARS = 'temperature_2m,precipitation,rain,showers,snowfall,cloud_cover,wind_speed_10m,wind_direction_10m,snow_depth'

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const step = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

async function json(url: string, revalidate: number) {
  const r = await fetch(url, { next: { revalidate }, signal: AbortSignal.timeout(15000) })
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`)
  return r.json()
}

export async function ovation() {
  const d = await json(OVATION, 300)
  const g = new Uint8Array(360 * 181)
  for (const [lon, lat, v] of d.coordinates as [number, number, number][]) g[(lat + 90) * 360 + (((lon % 360) + 360) % 360)] = v
  return { grid: g, forTime: d['Forecast Time'] as string }
}

export async function kpForecast() {
  const d = (await json(KP, 1800)) as { time_tag: string; kp: number }[]
  return d.map((r) => ({ t: Date.parse(r.time_tag + 'Z'), kp: Number(r.kp) })).filter((r) => Number.isFinite(r.t) && Number.isFinite(r.kp))
}
export function kpAt(list: { t: number; kp: number }[], ms: number) {
  let v: number | null = null
  for (const r of list) if (r.t <= ms) v = r.kp
  return v
}

/** Aurora sits 100 km up or more, so a display a few degrees poleward still shows above the horizon. */
const REACH = [1, 1, 0.92, 0.78, 0.58, 0.36, 0.18]
export function auroraAt(grid: Uint8Array | null, lat: number, lon: number) {
  if (!grid) return { aurora: 0, auroraOffset: 0 }
  const sign = lat >= 0 ? 1 : -1
  const L = ((Math.round(lon) % 360) + 360) % 360
  let best = 0
  let wsum = 0
  let osum = 0
  for (let k = -3; k < REACH.length; k++) {
    const la = Math.round(lat) + sign * k
    if (Math.abs(la) > 90) continue
    const v = grid[(la + 90) * 360 + L]
    best = Math.max(best, v * REACH[Math.abs(k)])
    wsum += v
    osum += v * k
  }
  return { aurora: best, auroraOffset: wsum > 0 ? osum / wsum : 0 }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function read(src: any, i: number | null, perHour: number, extra: { time: number; lat: number; lon: number; aurora: number; auroraOffset: number }): Conditions {
  const g = (k: string) => Number((i === null ? src[k] : src[k]?.[i]) ?? 0)
  return {
    time: extra.time,
    temp: g('temperature_2m'),
    cloud: clamp(g('cloud_cover') / 100),
    rain: (g('rain') + g('showers')) * perHour,
    snow: g('snowfall') * perHour,
    wind: g('wind_speed_10m'),
    windDir: g('wind_direction_10m'),
    snowDepth: g('snow_depth'),
    aurora: extra.aurora,
    auroraOffset: extra.auroraOffset,
    sunAlt: sunAlt(extra.lat, extra.lon, extra.time),
  }
}

export function meteorRate(sh: ShowerNow | null, lat: number, lon: number, ms: number, cloud: number) {
  const dark = step(-7, -16, sunAlt(lat, lon, ms))
  const m = moonEq(ms)
  const mAlt = altAz(m.ra, m.dec, lat, lon, ms).alt
  const moon = 1 - 0.6 * moonLit(ms) * step(-2, 25, mAlt)
  let r = SPORADIC
  if (sh) r += sh.zhr * Math.max(0, Math.sin((altAz(sh.ra, sh.dec, lat, lon, ms).alt * Math.PI) / 180))
  return r * dark * moon * (1 - cloud)
}

export async function skyNow(): Promise<SkyPayload> {
  const now = Date.now()
  const pick = <K extends 'lat' | 'lon'>(k: K) => PLACES.map((p) => p[k]).join(',')
  const url = `${METEO}?latitude=${pick('lat')}&longitude=${pick('lon')}&current=${VARS}&timezone=auto`
  const [ov, kp, wx] = await Promise.allSettled([ovation(), kpForecast(), json(url, 2400)])
  const grid = ov.status === 'fulfilled' ? ov.value.grid : null
  const kps = kp.status === 'fulfilled' ? kp.value : []
  const shower = showerAt(now)
  const weatherOk = wx.status === 'fulfilled' && Array.isArray(wx.value)
  for (const r of [ov, kp, wx]) if (r.status === 'rejected') console.error('[feeds]', String(r.reason))

  const places: RankedPlace[] = weatherOk
    ? PLACES.map((p, i) => {
        const w = (wx as PromiseFulfilledResult<any>).value[i]
        const per = 3600 / (w.current?.interval ?? 900)
        const c = read(w.current ?? {}, null, per, { time: now, lat: p.lat, lon: p.lon, ...auroraAt(grid, p.lat, p.lon) })
        const dark = step(-5, -13, c.sunAlt)
        // Rain and snow count in daylight too, but dusk and night win ties.
        const mood = c.sunAlt < -3 ? 1 : c.sunAlt < 8 ? 0.8 : 0.4
        const mr = meteorRate(shower, p.lat, p.lon, now, c.cloud)
        const wet = c.rain > 0.05 && c.snow < 0.05
        const mo = moonEq(now)
        const moonUp = moonLit(now) * step(-2, 20, altAz(mo.ra, mo.dec, p.lat, p.lon, now).alt)
        const lit = (GLOW as Record<string, number>)[`${p.lat},${p.lon}`] ?? 0.1
        const mild = Math.exp(-Math.pow((c.temp - 22) / 11, 2))
        const score: Record<Mode, number> = {
          aurora: c.aurora * dark * Math.pow(1 - c.cloud * 0.97, 1.2),
          snow: c.snow > 0.03 ? Math.min(c.snow, 3) * mood * (c.wind > 45 ? 0.5 : 1) : 0,
          rain: wet ? Math.min(c.rain, 8) * mood : 0,
          // A shower only looks like one when its radiant is up.
          meteors: mr * (shower && altAz(shower.ra, shower.dec, p.lat, p.lon, now).alt > 12 ? 1.6 : 1),
          // Astronomical darkness, no cloud, no moon, few street lights
          stars: step(-10, -18, c.sunAlt) * Math.pow(1 - c.cloud, 1.5) * (1 - 0.72 * moonUp) * (1 - step(0.02, 0.5, lit) * 0.85) * 100,
          // Blue sky, dry, mild and not windy
          clear: c.sunAlt > 4 && c.rain < 0.02 && c.snow < 0.02 ? Math.pow(1 - c.cloud, 2) * (0.25 + 0.75 * mild) * (1 - 0.6 * step(20, 50, c.wind)) * (0.55 + 0.45 * Math.exp(-(((c.sunAlt - 9) / 8) ** 2))) * 100 : 0,
        }
        return { ...p, now: c, utcOffset: w.utc_offset_seconds ?? 0, score, meteorRate: mr }
      })
    : []
  const best = {} as Record<Mode, string[]>
  const floor: Record<Mode, number> = { aurora: 0.8, stars: 15, meteors: 1, rain: 0, snow: 0, clear: 20 }
  for (const m of Object.keys(floor) as Mode[])
    best[m] = places.filter((p) => p.score[m] > floor[m]).sort((a, b) => b.score[m] - a.score[m]).slice(0, 12).map((p) => p.id)

  return {
    updated: now,
    auroraFor: ov.status === 'fulfilled' ? ov.value.forTime : null,
    kpNow: kpAt(kps, now),
    kp: kps.filter((r) => r.t > now - 4 * 3600e3),
    shower,
    places,
    best,
    ovation: grid ? Buffer.from(grid).toString('base64') : null,
    weatherOk,
  }
}

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
const held = new Map<string, { t: number; w: any }>()
/**
 * Current weather for places outside the fixed list. The list changes every few minutes as rain moves, so each
 * place is remembered on its own: asking by list would miss the cache nearly every time.
 */
export async function weatherAt(list: Place[]): Promise<{ now: Conditions; utcOffset: number }[]> {
  const id = (p: Place) => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`, old = Date.now() - 1800e3
  for (const [k, v] of held) if (v.t < old) held.delete(k)
  const ask = list.filter((p) => !held.has(id(p)))
  if (ask.length) {
    const r = await json(`${METEO}?latitude=${ask.map((p) => p.lat).join(',')}&longitude=${ask.map((p) => p.lon).join(',')}&current=${VARS}&timezone=auto`, 1200)
    ;(Array.isArray(r) ? r : [r]).forEach((w, i) => held.set(id(ask[i]), { t: Date.now(), w }))
  }
  const d = list.map((p) => held.get(id(p))?.w ?? {})
  const grid = (await ovation().catch(() => null))?.grid ?? null, now = Date.now()
  return d.map((w, i) => ({ now: read(w.current ?? {}, null, 3600 / (w.current?.interval ?? 900), { time: now, lat: list[i].lat, lon: list[i].lon, ...auroraAt(grid, list[i].lat, list[i].lon) }), utcOffset: w.utc_offset_seconds ?? 0 }))
}

export async function placeForecast(lat: number, lon: number): Promise<PlaceForecast> {
  const url = `${METEO}?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&hourly=${VARS}&forecast_hours=19&timezone=auto&timeformat=unixtime`
  const [w, ov, kp] = await Promise.all([json(url, 1800), ovation().catch(() => null), kpForecast().catch(() => [])])
  const now = Date.now()
  const base = auroraAt(ov?.grid ?? null, lat, lon)
  const k0 = kpAt(kp, now)
  const hours = (w.hourly.time as number[]).map((t, i) => {
    const ms = t * 1000
    // NOAA maps the oval 30 to 90 minutes ahead. Beyond that we scale it by the Kp forecast.
    const k = kpAt(kp, ms)
    const f = k !== null && k0 !== null && i > 1 ? Math.pow(2, clamp((k - k0) * 0.55, -2.5, 2)) : 1
    return read(w.hourly, i, 1, { time: ms, lat, lon, aurora: clamp(base.aurora * f, 0, 95), auroraOffset: base.auroraOffset })
  })
  return { utcOffset: w.utc_offset_seconds ?? 0, elevation: w.elevation ?? 0, hours }
}
