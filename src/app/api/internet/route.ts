import { after } from 'next/server'
import { send, wait } from '@/lib/live/cache'
import { internetNow } from '@/lib/live/internet'
export const maxDuration = 120
export async function GET() {
  const d = await internetNow()
  // Slow sources keep loading after the first answer has gone out
  if (d.partial) after(() => wait(60000))
  return send(d, d.partial ? 20 : 600)
}
