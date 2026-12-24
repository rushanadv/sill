import { catalog } from '@/lib/live/orbits'
import { send } from '@/lib/live/cache'
export const dynamic = 'force-dynamic'
export async function GET() {
  const c = await catalog()
  // Half a catalogue is worth asking about again soon
  return send(c, c.missing.length ? 60 : 1800, 0)
}
