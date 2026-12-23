import { send } from '@/lib/live/cache'
import { weatherNow } from '@/lib/live/weather'
export const maxDuration = 60
export async function GET() {
  try { return send(await weatherNow(), 240) } catch { return Response.json({ error: 'The weather feeds are not answering.' }, { status: 502 }) }
}
