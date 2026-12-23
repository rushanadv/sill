import { mkdir, appendFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// A single local server. Reserve room for validation, other clients on the IP and failed calls.
const quota = globalThis as typeof globalThis & { flightWrites?: Promise<unknown> }
export function reserve() {
  const check = async () => {
    const today = Math.floor(Date.now() / 86400000)
    const dir = join(tmpdir(), 'aurora-window')
    await mkdir(dir, { recursive: true })
    const file = join(dir, 'flight-usage-' + today)
    const count = (
      await readFile(file).catch((err) => {
        if (err.code === 'ENOENT') return []
        throw err
      })
    ).length
    if (count >= 330) throw Error('Daily aircraft request budget reached')
    await appendFile(file, '1')
  }
  const next = (quota.flightWrites ?? Promise.resolve()).then(check, check)
  quota.flightWrites = next
  return next
}
