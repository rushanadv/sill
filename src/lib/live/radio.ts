import { resolveSrv } from 'node:dns/promises'
import { gunzipSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'
import cities from '@/data/cities.json'
import regions from '@/data/regions.json'
import { kmBetween } from '../places'
import { deduplicate, stationUrl, scoreCity, type Station, type RadioCity, type Headline } from '../radio'
import { json, live } from './cache'
const day = 86400000
const headers = { 'user-agent': 'AuroraWindow/1.0' }
const mirrors = () =>
  live('radio-mirrors', day, async () => {
    const names = await resolveSrv('_api._tcp.radio-browser.info')
      .then((a) => a.map((x) => x.name))
      .catch(
        async () =>
          (await json('https://all.api.radio-browser.info/json/servers', 8000, { headers })).map(
            (x: { name: string }) => x.name,
          ) as string[],
      )
    return names.filter((n) => /^[a-z0-9]+\.api\.radio-browser\.info$/.test(n))
  })
async function directory(path: string) {
  const hosts = [...(await mirrors())]
  while (hosts.length) {
    const host = hosts.splice(Math.floor(Math.random() * hosts.length), 1)[0]
    try {
      return await json('https://' + host + '/json/' + path, 60000, { headers, redirect: 'error' })
    } catch (err) {
      if (!hosts.length) throw err
    }
  }
  throw Error('No Radio Browser mirrors')
}
const text = (x: unknown, n = 80) =>
  typeof x === 'string'
    ? x
        .replace(/[\u0000-\u001f\u202a-\u202e]/g, '')
        .trim()
        .slice(0, n)
    : ''
export const radioCatalog = () =>
  live(
    'radio-v1',
    day,
    async () => {
      const ids = gunzipSync(await readFile('public/tex/regions.bin'))
      const byCode = new Map<string, number[]>()
      cities.forEach((c, i) => {
        const k = String(c[1])
        if (!byCode.has(k)) byCode.set(k, [])
        byCode.get(k)!.push(i)
      })
      const raw = await directory('stations/search?has_geo_info=true&hidebroken=true&limit=100000')
      const coordinates = new Map<string, Set<string>>()
      for (const s of raw) {
        const k = s.geo_lat + ',' + s.geo_long
        if (!coordinates.has(k)) coordinates.set(k, new Set())
        if (stationUrl(s.homepage)) coordinates.get(k)!.add(new URL(s.homepage).hostname)
      }
      const lists: Record<string, Station[]> = {},
        seen = new Set<string>()
      for (const s of raw) {
        const lat = s.geo_lat,
          lon = s.geo_long,
          code = s.countrycode,
          url = s.url_resolved || s.url
        if ((coordinates.get(lat + ',' + lon)?.size ?? 0) > 15) continue
        if (
          s.lastcheckok !== 1 ||
          !Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          Math.abs(lat) >= 90 ||
          Math.abs(lon) >= 180 ||
          !stationUrl(url) ||
          !stationUrl(s.homepage) ||
          !text(s.name) ||
          !/^[-a-f0-9]{36}$/.test(s.stationuuid)
        )
          continue
        const region = ids[Math.floor(((90 - lat) * 2048) / 180) * 4096 + Math.floor(((lon + 180) * 4096) / 360)]
        if (regions[region - 1]?.code.split('-')[0] !== code) continue
        let idx = -1,
          d = 35
        for (const i of byCode.get(code) ?? []) {
          const c = cities[i]
          if (Math.abs(+c[2] - lat) > 0.33) continue
          const km = kmBetween(lat, lon, +c[2], +c[3])
          if (km < d) {
            idx = i
            d = km
          }
        }
        const name = text(s.name),
          key = 'city-' + idx,
          alias = key + name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
        const checked = Date.parse(s.lastcheckoktime_iso8601)
        if (
          idx < 0 ||
          !Number.isFinite(checked) ||
          checked > Date.now() + 60000 ||
          Date.now() - checked > 3 * day ||
          seen.has(url) ||
          seen.has(alias)
        )
          continue
        seen.add(alias)
        seen.add(url)
        ;(lists[key] ??= []).push({
          name,
          id: s.stationuuid,
          url,
          site: s.homepage,
          language: text(s.language).toLowerCase(),
          tags: text(s.tags, 120).split(',').filter(Boolean).slice(0, 6),
          checked,
          hls: !!s.hls || /\.m3u8/i.test(url),
        })
      }
      for (const key in lists) lists[key] = deduplicate(lists[key])
      const ranked: RadioCity[] = Object.entries(lists)
        .map(([id, list]) => {
          const [name, code, lat, lon] = cities[Number(id.slice(5))]
          return {
            id,
            name: String(name),
            code: String(code),
            lat: +lat,
            lon: +lon,
            count: list.length,
            checked: Math.min(...list.map((s) => s.checked)),
            ...scoreCity(String(code), list),
          }
        })
        .sort((a, b) => b.score - a.score)
      if (!ranked.length) throw Error('No verified stations')
      return { updated: Date.now(), cities: ranked, lists }
    },
    { keep: true, stale: day, rest: 3600000 },
  )
export const reportPlay = (uuid: string) => live('radio-click-' + uuid, 10000, () => directory('url/' + uuid))
const shared = globalThis as typeof globalThis & { gdeltNext?: number }
export const coverage = (city: RadioCity) =>
  live(
    'coverage-' + city.id,
    3600000,
    async () => {
      if ((shared.gdeltNext ?? 0) > Date.now()) throw Error('Coverage busy')
      shared.gdeltNext = Date.now() + 5100
      const country = new Intl.DisplayNames(['en'], { type: 'region' }).of(city.code)!
      const qs = new URLSearchParams({
        query: '"' + city.name + '" "' + country + '"',
        mode: 'ArtList',
        format: 'json',
        timespan: '7d',
        maxrecords: '40',
        sort: 'DateDesc',
      })
      const r = await json('https://api.gdeltproject.org/api/v2/doc/doc?' + qs, 10000, { headers })
      const hits: Headline[] = []
      for (const a of r.articles ?? []) {
        const title = text(a.title, 220),
          date = Date.parse(String(a.seendate).replace(/^(....)(..)(..)T(..)(..)(..)Z$/, '$1-$2-$3T$4:$5:$6Z'))
        if (
          !stationUrl(a.url) ||
          !Number.isFinite(date) ||
          date > Date.now() ||
          date < Date.now() - 7 * day ||
          hits.some((h) => h.title === title)
        )
          continue
        if (![city.name, country].every((x) => title.toLowerCase().includes(x.toLowerCase()))) continue
        hits.push({ title, date, outlet: new URL(a.url).hostname, link: a.url })
        if (hits.length === 6) break
      }
      return hits
    },
    { rest: 3600000, stale: 3600000 },
  )
