import { above, orbit, type Site } from '@/lib/satellites'
import type { catalog } from '@/lib/live/orbits'

let records: ReturnType<typeof orbit>[] = []
let fetched = 0,
  missing: string[] = [],
  until = 0
self.onmessage = async ({ data }: { data: Site }) => {
  try {
    if (Date.now() >= until) {
      const response = await fetch('/api/orbits')
      if (!response.ok) throw Error()
      const batch: Awaited<ReturnType<typeof catalog>> = await response.json()
      if (!batch.rows.length) throw Error()
      records = batch.rows.map(orbit)
      fetched = batch.fetched
      missing = batch.missing
      until = Date.now() + 1800000
    }
    const at = Date.now()
    self.postMessage({ ...above(data, records, at), at, fetched, missing })
  } catch {
    self.postMessage(null)
  }
}
