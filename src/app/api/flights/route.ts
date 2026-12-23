import { approved } from '@/lib/watchPlaces'
import { airports } from '@/lib/flights'
import { ranking, watch } from '@/lib/live/flights'
export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('airport')
  if (id === null) return Response.json(await ranking(), { headers: { 'Cache-Control': 'private,max-age=20' } })
  const field = airports.find((a) => a.code === id)
  if (!field) return new Response(null, { status: 404 })
  return Response.json(
    { ...(await watch(field)), places: approved.filter((p) => p.airport === id) },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
