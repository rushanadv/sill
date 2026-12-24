import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { live } from '../src/lib/live/cache'
test('requests that arrive together after a restart all use the saved copy', async () => {
  const key = `test-recall-${process.pid}`, file = path.join(os.tmpdir(), 'sill', `${key}.json`)
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify({ t: Date.now(), v: 'saved' }))
  let asked = 0
  const ask = () => live(key, 60_000, async () => { asked++; throw Error('refused') }, { keep: true })
  try {
    assert.deepEqual(await Promise.all([ask(), ask(), ask()]), ['saved', 'saved', 'saved'])
    assert.equal(asked, 0)
  } finally { await fs.rm(file, { force: true }) }
})
