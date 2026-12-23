import { send } from '@/lib/live/cache'
import { point } from '@/lib/live/point'
import { measuredAt } from '@/lib/live/space'
export const dynamic = 'force-dynamic'
export async function GET(req: Request) {
  const p = point(req)
  if (!p) return Response.json({ error: 'lat and lon are required' }, { status: 400 })
  return send({ measured: await measuredAt(p.lat, p.lon).catch(() => null) }, 600)
}
