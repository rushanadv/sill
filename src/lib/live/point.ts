export function point(req: Request) {
  const q = new URL(req.url).searchParams, lat = Number(q.get('lat')), lon = Number(q.get('lon'))
  return q.get('lat') && q.get('lon') && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null
}
