import { point } from '@/lib/live/point'
import { send } from '@/lib/live/cache'
import { airIn } from '@/lib/live/air'
export const maxDuration = 60
export async function GET(req: Request) {
  const p = point(req)
  if (!p) return Response.json({ error: 'lat and lon are required' }, { status: 400 })
  const id = new URL(req.url).searchParams.get('id')
  return send(await airIn(p.lat, p.lon, id && /^c\d+$/.test(id) ? id : null), 600)
}
