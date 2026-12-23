import { skyNow } from '@/lib/feeds'
export const dynamic = 'force-dynamic'
export async function GET() {
  const d = await skyNow()
  return Response.json(d, { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=1800' } })
}
