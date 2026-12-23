import {allowed,secureUrl,priority} from '../windowCamera'
import { kmBetween } from '@/lib/places'
import { get, json, live, pool } from './cache'
import type { Cam, Frame } from './types'

const DAY = 86400e3
const road = (o: Omit<Cam, 'kind'>): Cam => ({ kind: 'road', ...o })

// Whole-sky cameras. Only stations that publish the picture openly and were live when checked by eye.
const SKY: Cam[] = [
  { id: 'sky-kiruna', name: 'Kiruna all-sky camera', lat: 67.84, lon: 20.41, kind: 'allsky', credit: 'Swedish Institute of Space Physics', link: 'https://www.irf.se/en/observatory-activities/', img: 'https://www.irf.se/alis/allsky/krn/latest_medium.jpeg' },
  { id: 'sky-skibotn', name: 'Skibotn all-sky camera', lat: 69.35, lon: 20.36, kind: 'allsky', credit: 'Tromsø Geophysical Observatory', link: 'https://fox.phys.uit.no/ASC/ASC01.html', img: 'https://fox.phys.uit.no/ASC/Latest_ASC01.png' },
  { id: 'sky-yellowknife', name: 'AuroraMAX, Yellowknife', lat: 62.45, lon: -114.37, kind: 'allsky', credit: 'University of Calgary and Canadian Space Agency', link: 'https://auroramax.com/', img: 'https://auroramax.phys.ucalgary.ca/recent/recent_480p.jpg' },
  { id: 'sky-metsahovi', name: 'Metsähovi all-sky camera', lat: 60.22, lon: 24.39, kind: 'allsky', credit: 'Aalto University and FMI', link: 'https://space.fmi.fi/MIRACLE/', img: 'https://space.fmi.fi/MIRACLE/RWC/latest_HOV.jpg' },
]

/* eslint-disable @typescript-eslint/no-explicit-any */
const LISTS: Record<string, () => Promise<Cam[]>> = {
  async finland() {
    const d = await json('https://tie.digitraffic.fi/api/weathercam/v1/stations')
    return d.features.flatMap((f: any) => {
      const p = (f.properties.presets ?? []).find((q: any) => q.inCollection)
      if (!p || f.properties.collectionStatus !== 'GATHERING') return []
      return road({ id: `fi-${p.id}`, name: String(f.properties.name).split('_').slice(1).join(', '), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], credit: 'Fintraffic, CC BY 4.0', link: 'https://liikennetilanne.fintraffic.fi/', img: `https://weathercam.digitraffic.fi/${p.id}.jpg` })
    })
  },
  async iceland() {
    const seen = new Set<number>()
    return ((await json('https://gagnaveita.vegagerdin.is/api/vefmyndavelar2014_1')) as any[]).flatMap((c) => {
      if (seen.has(c.Maelist_nr) || !c.Slod || !c.Breidd) return []
      seen.add(c.Maelist_nr)
      return road({ id: `is-${c.Maelist_nr}`, name: c.Myndavel, lat: c.Breidd, lon: c.Lengd, credit: 'Icelandic Road Administration', link: 'https://umferdin.is/', img: c.Slod })
    })
  },
  async buoys() {
    return ((await json('https://www.ndbc.noaa.gov/buoycams.php')) as any[]).filter((b) => b.img).map((b) => {
      const m = String(b.img).match(/(\d{4})_(\d\d)_(\d\d)_(\d\d)(\d\d)/)
      return { id: `sea-${b.id}`, name: `Buoy ${b.id}`, lat: b.lat, lon: b.lng, kind: 'sea' as const, credit: 'NOAA National Data Buoy Center', link: `https://www.ndbc.noaa.gov/station_page.php?station=${b.id}`, img: `https://www.ndbc.noaa.gov/buoycam.php?station=${b.id}`, taken: m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null }
    })
  },
  async singapore() {
    const d = await json('https://api.data.gov.sg/v1/transport/traffic-images')
    return (d.items?.[0]?.cameras ?? []).map((c: any) => road({ id: `sg-${c.camera_id}`, name: `Singapore camera ${c.camera_id}`, lat: c.location.latitude, lon: c.location.longitude, credit: 'LTA, data.gov.sg', link: 'https://data.gov.sg/', img: c.image, taken: Date.parse(c.timestamp) }))
  },
  async london() {
    return ((await json('https://api.tfl.gov.uk/Place/Type/JamCam')) as any[]).flatMap((c) => {
      const p = Object.fromEntries(c.additionalProperties.map((q: any) => [q.key, q.value]))
      return p.available === 'true' && p.imageUrl ? road({ id: `uk-${c.id}`, name: c.commonName, lat: c.lat, lon: c.lon, credit: 'Powered by TfL Open Data', link: 'https://tfl.gov.uk/traffic/status/', img: p.imageUrl }) : []
    })
  },
  async hongkong() {
    const x = await (await get('https://static.data.gov.hk/td/traffic-snapshot-images/code/Traffic_Camera_Locations_En.xml')).text()
    return [...x.matchAll(/<image>([\s\S]*?)<\/image>/g)].flatMap(([, b]) => {
      const t = (k: string) => b.match(new RegExp(`<${k}>([^<]*)`))?.[1]?.trim() ?? ''
      return t('url') && +t('latitude') ? road({ id: `hk-${t('key')}`, name: t('description').replace(/\s*\[.*\]$/, ''), lat: +t('latitude'), lon: +t('longitude'), credit: 'Transport Department, data.gov.hk', link: 'https://data.gov.hk/', img: t('url') }) : []
    })
  },
  async newzealand() {
    const x = await (await get('https://trafficnz.info/service/traffic/rest/4/cameras/all', 25000)).text()
    return [...x.matchAll(/<camera>([\s\S]*?)<\/camera>/g)].flatMap(([, b]) => {
      const own = b.replace(/<journey>[\s\S]*?<\/journey>|<journeyLeg>[\s\S]*?<\/journeyLeg>|<region>[\s\S]*?<\/region>|<way>[\s\S]*?<\/way>/g, '')
      const t = (k: string) => own.match(new RegExp(`<${k}>([^<]*)`))?.[1]?.trim() ?? ''
      return t('imageUrl') && +t('latitude') && t('offline') !== 'true' ? road({ id: `nz-${t('id')}`, name: t('name') || t('description'), lat: +t('latitude'), lon: +t('longitude'), credit: 'NZ Transport Agency', link: 'https://www.journeys.nzta.govt.nz/traffic-cameras', img: `https://trafficnz.info${t('imageUrl')}` }) : []
    })
  },
  async britishcolumbia() {
    return ((await json('https://www.drivebc.ca/api/webcams/', 25000)) as any[]).flatMap((c) => c.is_on && c.should_appear && !c.marked_stale && !c.marked_delayed ? road({ id: `bc-${c.id}`, name: c.name, lat: c.location.coordinates[1], lon: c.location.coordinates[0], credit: 'DriveBC, Province of British Columbia', link: `https://www.drivebc.ca/cameras/${c.id}`, img: `https://www.drivebc.ca/images/${c.id}.jpg` }) : [])
  },
  async newsouthwales() {
    return ((await json('https://data.livetraffic.com/cameras/traffic-cam.json')).features as any[]).map((f) => road({ id: `au-${f.id}`, name: f.properties.title, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], credit: 'Transport for NSW, CC BY 4.0', link: 'https://www.livetraffic.com/traffic-cameras', img: f.properties.href }))
  },
  async oregon() {
    return ((await json('https://tripcheck.com/Scripts/map/data/cctvinventory.js')).features as any[]).map(({ attributes: a }) => road({ id: `or-${a.cameraId}`, name: a.title, lat: a.latitude, lon: a.longitude, credit: 'Oregon DOT, TripCheck', link: 'https://tripcheck.com/', img: `https://tripcheck.com/RoadCams/cams/${encodeURIComponent(a.filename)}` }))
  },
  async iowa() {
    const d = await json('https://services.arcgis.com/8lRhdTsQyJpO52F1/arcgis/rest/services/Traffic_Cameras_View/FeatureServer/0/query?where=1%3D1&outFields=device_id,Desc_,ImageURL,latitude,longitude,FID&returnGeometry=false&f=json', 25000)
    return (d.features as any[]).flatMap(({ attributes: a }) => (/^https.*\.jpg/i.test(a.ImageURL ?? '') ? road({ id: `ia-${a.FID}`, name: String(a.Desc_).replace(/^RWIS - /, ''), lat: a.latitude, lon: a.longitude, credit: 'Iowa DOT', link: 'https://www.511ia.org/', img: a.ImageURL }) : []))
  },
  async california() {
    const ds = await pool(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'], 3, (d) => json(`https://cwwp2.dot.ca.gov/data/d${d}/cctv/cctvStatusD${d.padStart(2, '0')}.json`, 40000))
    return ds.flatMap((d: any) => (d?.data ?? []).flatMap(({ cctv: c }: any) => {
      const u = c.imageData?.static?.currentImageURL
      return c.inService === 'true' && /^https/.test(u ?? '') ? road({ id: `ca-${c.location.district}-${c.index}`, name: c.location.locationName.replace(/^[^:]*:\s*\(\d+\)\s*/, ''), lat: +c.location.latitude, lon: +c.location.longitude, credit: 'Caltrans', link: 'https://cwwp2.dot.ca.gov/vm/iframemap.htm', img: u }) : []
    }))
  },
  async washington() {
    const u = 'https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/TravelInfoCamerasWeather/FeatureServer/0/query?where=1%3D1&outFields=OBJECTID,CameraTitle,ImageURL&outSR=4326&f=json&resultRecordCount=1000&resultOffset='
    const p = await pool([0, 1000, 2000], 2, (o) => json(u + o, 25000))
    // Other owners' cameras are listed too. Only the state's own pictures are used.
    return p.flatMap((d: any) => (d?.features ?? []).flatMap(({ attributes: a, geometry: g }: any) => (g && /^https:\/\/images\.wsdot\.wa\.gov\/.*\.jpg/i.test(a.ImageURL ?? '') ? road({ id: `wa-${a.OBJECTID}`, name: a.CameraTitle, lat: g.y, lon: g.x, credit: 'Washington State DOT', link: 'https://wsdot.com/travel/real-time/map/', img: a.ImageURL }) : [])))
  },
  async calgary() {
    return ((await json('https://data.calgary.ca/resource/k7p9-kppz.json?$limit=500')) as any[]).flatMap((c) => (c.camera_url?.url && c.point ? road({ id: `yyc-${c.camera_url.url.match(/loc(\d+)/)?.[1]}`, name: c.camera_location, lat: c.point.coordinates[1], lon: c.point.coordinates[0], credit: 'City of Calgary', link: 'https://data.calgary.ca/', img: c.camera_url.url }) : []))
  },
  async lithuania() {
    // Positions come in the national grid (LKS94), so they are turned back into latitude and longitude
    const back = (x: number, y: number) => { const a = 6378137, e = 0.00669438, k = 0.9998, D = Math.PI / 180, e1 = (1 - Math.sqrt(1 - e)) / (1 + Math.sqrt(1 - e)), mu = y / k / (a * (1 - e / 4 - (3 * e * e) / 64)), f = mu + 1.5 * e1 * Math.sin(2 * mu) + (21 / 16) * e1 * e1 * Math.sin(4 * mu), c = Math.cos(f), t = Math.tan(f) ** 2, n = a / Math.sqrt(1 - e * Math.sin(f) ** 2), r = (a * (1 - e)) / (1 - e * Math.sin(f) ** 2) ** 1.5, d = (x - 500000) / (n * k); return [(f - ((n * Math.tan(f)) / r) * ((d * d) / 2 - ((5 + 3 * t) * d ** 4) / 24)) / D, 24 + (d - ((1 + 2 * t) * d ** 3) / 6) / c / D] }
    return ((await json('https://eismoinfo.lt/eismoinfo-backend/camera-info-table?limit=500')) as any[]).flatMap((c) => { if (!c.x || !c.image || Date.now() - c.date > DAY) return []; const [lat, lon] = back(c.x, c.y); return road({ id: `lt-${c.id}`, name: c.name, lat, lon, credit: 'Via Lietuva', link: 'https://eismoinfo.lt/', img: c.image, taken: c.date }) })
  },
  async phenocam() {
    const d = await json('https://phenocam.nau.edu/api/cameras/?format=json&limit=2000', 40000), old = new Date(Date.now() - 3 * DAY).toISOString().slice(0, 10)
    return (d.results as any[]).filter((c) => c.active && (c.date_last ?? '') >= old).map((c) => ({ id: `ph-${c.Sitename}`, name: String(c.sitemetadata?.site_description || c.Sitename).slice(0, 80), lat: c.Lat, lon: c.Lon, kind: 'nature' as const, credit: 'PhenoCam Network', link: `https://phenocam.nau.edu/webcam/sites/${c.Sitename}/`, img: `https://phenocam.nau.edu/data/latest/${c.Sitename}.jpg` }))
  },
  async rivers() {
    const old = new Date(Date.now() - DAY).toISOString()
    return ((await json('https://api.waterdata.usgs.gov/nims/v0/cameras?enabled=true', 40000)) as any[]).filter((c) => !c.hideCam && c.smallDir && (c.newestImageDT ?? '') > old && +c.lat).map((c) => ({ id: `us-${c.camId}`, name: String(c.camDesc || c.camName).slice(0, 80), lat: +c.lat, lon: +c.lng, kind: 'river' as const, credit: 'US Geological Survey', link: `https://apps.usgs.gov/hivis/camera/${c.camId}`, img: `${c.smallDir}${c.camId}_newest.jpg` }))
  },
}

export async function allCams(): Promise<Cam[]> {
  const l = await pool(Object.keys(LISTS), 4, (k) => live(`cams-${k}`, k === 'singapore' ? 240e3 : k === 'lithuania' ? 300e3 : k === 'buoys' ? 900e3 : DAY, LISTS[k], { keep: true, stale: k === 'singapore' || k === 'lithuania' ? 900e3 : 7 * DAY, rest: 600e3 }))
  return [...SKY, ...l.flatMap((x) => x ?? [])].filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon))
}

const modified = async (url: string) => { try { const r = await get(url, 6000, { method: 'HEAD', headers: { 'user-agent': 'Mozilla/5.0 (compatible; sky-viewer/1.0)' } }); const t = Date.parse(r.headers.get('last-modified') ?? ''); return Number.isFinite(t) ? t : null } catch { return null } }

/** British Columbia lists when each picture was taken instead of dating the file. The names are times in UTC. */
const newest = (id: string) => live(`bc-${id}`, 240e3, async () => { const m = ((await json(`https://www.drivebc.ca/api/webcams/${id}/replayTheDay/`, 8000)) as string[]).at(-1)?.match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null })
const shot = async (c: Cam) => (c.id.startsWith('bc-') ? newest(c.id.slice(3)).catch(() => null) : modified(c.img))

/** Past pictures, where the owner keeps them. */
async function frames(c: Cam): Promise<Frame[]> {
  if (c.id.startsWith('fi-')) {
    const preset = c.id.slice(3), d = await json(`https://tie.digitraffic.fi/api/weathercam/v1/stations/${preset.slice(0, 6)}/history`, 10000)
    const h = (d.presets as any[]).find((p) => p.history?.[0]?.imageUrl.includes(preset))?.history ?? []
    return h.map((x: any) => ({ t: Date.parse(x.lastModified), url: x.imageUrl }))
  }
  if (c.id.startsWith('ca-')) {
    const base = c.img.replace(/\/([^/]+)\.jpg$/, '/previous/$1'), l = await pool([12, 10, 8, 6, 5, 4, 3, 2, 1], 4, async (n) => ({ t: await modified(`${base}-${n}.jpg`), url: `${base}-${n}.jpg` }))
    return l.filter((f): f is Frame => !!f?.t)
  }
  if (c.id.startsWith('sg-')) {
    const id = c.id.slice(3), l = await pool([120, 90, 60, 40, 20], 2, async (m) => {
      const at = new Date(Date.now() + 8 * 3600e3 - m * 60e3).toISOString().slice(0, 19), d = await live(`sg-${at.slice(0, 15)}`, DAY, () => json(`https://api.data.gov.sg/v1/transport/traffic-images?date_time=${at}`, 8000))
      const q = d.items?.[0]?.cameras?.find((x: any) => x.camera_id === id)
      return q ? { t: Date.parse(q.timestamp), url: q.image } : null
    })
    return l.filter((f): f is Frame => !!f)
  }
  return []
}

async function windy(lat: number, lon: number, reach: number): Promise<Cam[]> {
  const key = process.env.WINDY_API_KEY
  if (!key) return []
  const d = await (await get(`https://api.windy.com/webcams/api/v3/webcams?nearby=${lat.toFixed(2)},${lon.toFixed(2)},${Math.min(250, reach)}&limit=10&include=images,location,urls`, 10000, { headers: { 'x-windy-api-key': key } })).json()
  return (d.webcams ?? []).filter((w: any) => w.images?.current?.preview && w.status !== 'inactive').map((w: any) => ({ id: `web-${w.webcamId}`, name: w.title, lat: w.location.latitude, lon: w.location.longitude, kind: 'web', credit: 'Windy.com', link: w.urls?.detail ?? 'https://www.windy.com/webcams', img: w.images.current.preview, taken: Date.parse(w.lastUpdatedOn) }))
}

/** A view of the sky or of open country is worth a longer reach than a motorway. */


/** The nearest working cameras, each with the time its picture was taken. Pictures older than three hours are left out. */
export async function camsNear(lat: number, lon: number, reach = 150, want = 3): Promise<Cam[]> {
  const [open, web] = await Promise.all([allCams(), windy(lat, lon, reach).catch(() => [])])
  const sorted = [...open, ...web].map((c) => ({ ...c, km: Math.round(kmBetween(lat, lon, c.lat, c.lon)) })).filter((c) => secureUrl(c.link) && secureUrl(c.img) && typeof c.name==="string" && c.km <= (c.kind === 'allsky' ? Math.max(reach, 260) : reach)).sort((a,b)=>a.km-b.km)
  // Reserve probes for close cameras even when a whole network of scenic sites is offline.
  const scenic = sorted.filter(c=>priority(c)<2).sort((a,b)=>priority(a)-priority(b))
  const near = [...new Set([...sorted.slice(0, want+2), ...scenic.slice(0, 5)])]
  const full = await pool(near, 5, async (c) => ({ ...c, taken: c.taken ?? (await live("shot-"+c.id,180e3,()=>shot(c))) }))
  const ok = full.filter((c): c is NonNullable<typeof c> => !!c?.taken && c.taken<=Date.now() && Date.now() - c.taken < 3 * 3600e3).sort((a,b)=>priority(a)-priority(b)||a.km-b.km)
  const chosen = [...new Set([...ok.slice(0,want),...ok.filter(allowed).slice(0,2),...ok.filter(c=>allowed(c)&&c.kind==='road').slice(0,2)])]
  const fr = await pool(chosen, 2, (c) => live(`frames-${c.id}`, 300e3, () => frames(c)))
  return chosen.map((c, i) => ({ ...c, frames: (fr[i] ?? []).filter(f=>secureUrl(f.url)) }))
}
