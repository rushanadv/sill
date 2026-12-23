import { placeForecast } from '@/lib/feeds'
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams
  const lat = Number(q.get('lat'))
  const lon = Number(q.get('lon'))
  if (!q.get('lat') || !q.get('lon') || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return Response.json({ error: 'lat and lon are required' }, { status: 400 })
  try {
    return Response.json(await placeForecast(lat, lon), { headers: { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=3600' } })
  } catch (e) {
    console.error('[place]', String(e))
    return Response.json({ error: 'The forecast is not answering.' }, { status: 502 })
  }
}
