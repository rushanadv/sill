import { live, send } from '@/lib/live/cache'
import { allCams, camsNear } from '@/lib/live/cams'
import { point } from '@/lib/live/point'
export const maxDuration = 60
/** Without a point: where every camera is. With one: the nearest that are working, with past pictures. */
export async function GET(req: Request) {
  const p = point(req)
  if (!p) return send({ cams: (await allCams()).map((c) => [+c.lat.toFixed(2), +c.lon.toFixed(2)]) }, 3600)
  return send({ cams: await live(`near-${p.lat.toFixed(1)},${p.lon.toFixed(1)}`, 180e3, () => camsNear(p.lat, p.lon)).catch(() => []) }, 180, 300)
}
