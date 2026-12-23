import { catalog } from '@/lib/live/orbits'
import { send } from '@/lib/live/cache'
export const dynamic = 'force-dynamic'
export async function GET() {
  return send(await catalog(), 1800, 0)
}
