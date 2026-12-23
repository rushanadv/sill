import { radioCatalog, coverage, reportPlay } from '@/lib/live/radio'
import { send } from '@/lib/live/cache'
export const dynamic = 'force-dynamic'
export async function GET(req: Request) {
  const data = await radioCatalog().catch(() => null)
  if (!data) return send({ cities: [], updated: 0 }, 300)
  const q = new URL(req.url).searchParams,
    id = q.get('city')
  if (!id) return send({ cities: data.cities, updated: data.updated }, 3600)
  const city = data.cities.find((c) => c.id === id)
  if (!city) return new Response(null, { status: 404 })
  if (q.has('news')) return send({ items: await coverage(city).catch(() => []) }, 3600)
  return send({ stations: data.lists[id] }, 3600)
}
export async function POST(req: Request) {
  const u = new URL(req.url),
    id = u.searchParams.get('play'),
    city = u.searchParams.get('city')
  if (req.headers.get('sec-fetch-site') !== 'same-origin' || !city || !/^city-\d+$/.test(city) || !id || !/^[-a-f0-9]{36}$/.test(id))
    return new Response(null, { status: 400 })
  const r = await radioCatalog()
  if (!r.lists[city]?.some((s) => s.id === id)) return new Response(null, { status: 404 })
  await reportPlay(id).catch(() => null)
  return new Response(null, { status: 204 })
}
