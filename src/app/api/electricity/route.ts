import { after } from 'next/server'
import { send, wait } from '@/lib/live/cache'
import { powerNow } from '@/lib/live/grids'
export const maxDuration = 180
export async function GET() {
  const d = await powerNow()
  if (d.partial) after(() => wait(100000))
  return send(d, d.partial ? 10 : 600)
}
