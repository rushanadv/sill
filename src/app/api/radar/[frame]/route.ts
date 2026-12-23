import { coverage, radar } from '@/lib/live/radar'
export const maxDuration = 60
export async function GET(_: Request, { params }: { params: Promise<{ frame: string }> }) {
  const { frame } = await params
  if (frame !== 'coverage' && !/^\d{10}$/.test(frame)) return new Response(null, { status: 400 })
  try {
    const gz = frame === 'coverage' ? (await coverage()).gz : (await radar(Number(frame))).gz
    return new Response(new Uint8Array(gz), { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'public, max-age=7200, s-maxage=86400, immutable' } })
  } catch { return new Response(null, { status: 404 }) }
}
