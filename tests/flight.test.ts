import test from 'node:test'
import assert from 'node:assert/strict'
import { airports, aligned, ApproachLog, type Plane } from '../src/lib/flights'
import { cleanPlane, restFor } from '../src/lib/live/aircraft'
const a = airports[0]
const p: Plane = { call: 'TST123', lat: 51.4776, lon: -0.36, feet: 1000, rate: -700, heading: 270, speed: 155, at: 1000, type: 'A320' }
test('closest parallel end and reciprocal departure', () => {
  assert.equal(aligned(a, p)?.end, '27R')
  assert.equal(aligned(a, { ...p, lat: 51.465 })?.end, '27L')
  assert.equal(aligned(a, { ...p, heading: 90 }), null)
  assert.equal(aligned(a, { ...p, rate: 350 }), null)
})
test('aborted descent resets, two descending fixes count once and expire', () => {
  const log = new ApproachLog()
  log.observe(a, [p], 1000)
  const next = { ...p, lon: -0.38, at: 21000, feet: 750 }
  assert.equal(log.observe(a, [{ ...next, rate: 550 }], 21000).length, 0)
  log.observe(a, [next], 21000)
  assert.equal(log.observe(a, [{ ...next, at: 41000, lon: -0.4, feet: 500 }], 41000).length, 1)
  assert.equal(log.observe(a, [next], 50000).length, 1)
  assert.equal(log.observe(a, [], 86460000).length, 0)
})
test('private, blocked and military positions omitted', () => {
  const row = { flight: p.call, t: p.type, lat: 1, lon: 2, gs: 110, track: 270, alt_baro: 2000, seen_pos: 2 }
  assert.ok(cleanPlane(row, Date.now()))
  for (const dbFlags of [1, 4, 8, 13]) assert.equal(cleanPlane({ ...row, dbFlags }, Date.now()), null)
})
test('a refusal waits as long as it says, never a fixed day', () => {
  const now = Date.parse('2026-12-23T07:00:00Z')
  assert.equal(restFor({ status: 429, retryAfter: '120' }, now), 121000)
  assert.equal(restFor({ status: 429, retryAfter: 'Wed, 23 Dec 2026 07:10:00 GMT' }, now), 601000)
  assert.equal(restFor({ status: 429, retryAfter: '1' }, now), 60000)
  assert.equal(restFor({ status: 429, retryAfter: null }, now), 900000)
  assert.equal(restFor({ status: 403 }, now), 86400000)
  assert.equal(restFor(new Error('offline'), now), 60000)
})
import { rankFields, watch } from '../src/lib/live/flights'
import { approved, candidates } from '../src/lib/watchPlaces'
test('only recent samples rank, zero is different from missing', () => {
  const at = 2000000
  const records = new Map([
    ['EGLL', { last: { at, planes: [{ ...p, at }, p] } }],
    ['KJFK', { last: { at, planes: [] } }],
    ['EDDF', { last: { at: 0, planes: [p] } }],
  ])
  const { fields } = rankFields(records, at)
  assert.equal(fields.length, 30)
  assert.deepEqual(
    fields.slice(0, 3).map((f) => f.count),
    [1, 0, null],
  )
  assert.equal(
    rankFields(records, at + 1800001).fields.every((x) => x.count === null),
    true,
  )
})
test('failed observations preserve their age and never invent history', async () => {
  const at = Date.now()
  const one = await watch(a, { read: async () => ({ at, planes: [{ ...p, at }] }) })
  const gap = await watch(a, {
    read: async () => {
      throw Error('offline')
    },
  })
  assert.equal(gap.error, true)
  assert.equal(gap.start, one.start)
  assert.equal(gap.at, at)
  assert.deepEqual(gap.approaches, [])
})
test('every candidate has a runway and unfinished reviews stay hidden', () => {
  assert.equal(new Set(candidates.map((c) => c.airport)).size, 5)
  for (const c of candidates) {
    assert.ok(airports.find((a) => a.code === c.airport)?.runways.some((r) => r.map((e) => e.name).join('/') === c.runway))
    if (!c.verifiedBy || !c.verifiedOn) assert.ok(!approved.includes(c))
  }
})
