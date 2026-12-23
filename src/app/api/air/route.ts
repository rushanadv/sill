import { after } from 'next/server'
import { send, wait } from '@/lib/live/cache'
import { airNow } from '@/lib/live/air'
export const maxDuration = 90
export async function GET() {
  const d = await airNow()
  if (d.partial) after(() => wait(30000))
  return send(d, d.partial ? 20 : 600)
}
