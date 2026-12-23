import { send } from '@/lib/live/cache'
import { internetIn } from '@/lib/live/internet'
export const maxDuration = 60
export async function GET(_: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  if (!/^[A-Z]{2}$/.test(code)) return Response.json({ error: 'Use a two letter country code.' }, { status: 400 })
  try { return send(await internetIn(code), 600) } catch { return Response.json({ error: 'No measurements for that country right now.' }, { status: 502 }) }
}
