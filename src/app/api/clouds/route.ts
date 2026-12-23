// Live global cloud map, rebuilt every three hours from EUMETSAT imagery.
export const revalidate = 5400
export async function GET() {
  try {
    const r = await fetch('https://clouds.matteason.co.uk/images/2048x1024/clouds.jpg', { next: { revalidate: 5400 }, signal: AbortSignal.timeout(12000) })
    if (!r.ok) throw new Error(String(r.status))
    return new Response(await r.arrayBuffer(), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=1800, s-maxage=5400' } })
  } catch (e) {
    console.error('[clouds]', String(e))
    return new Response(null, { status: 502 })
  }
}
