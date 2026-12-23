import { App } from '@/components/App'
import { skyNow } from '@/lib/feeds'
import type { SkyPayload } from '@/lib/types'

export const revalidate = 300

export default async function Page() {
  let first: SkyPayload | null = null
  try {
    const d = await skyNow()
    // Enough to write the headline on the server. The oval and full list follow.
    const keep = new Set(Object.values(d.best).flatMap((b) => b.slice(0, 5)))
    first = { ...d, ovation: null, kp: [], places: d.places.filter((p) => keep.has(p.id)) }
  } catch (e) { console.error('[page]', String(e)) }
  return <App first={first} />
}
