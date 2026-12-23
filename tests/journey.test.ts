import assert from 'node:assert/strict'
import test from 'node:test'
import { itinerary, journeys, type Journey } from '../src/lib/journey'
import { readSky, writeSky } from '../src/lib/skyLink'
import type { SkyPayload } from '../src/lib/types'
const time = Date.UTC(2026, 2, 20, 18)
const places = [0, 180, 90].map((lon, i) => ({ id: String(i), lat: 0, lon, now: { time, temp: 15, cloud: 0.2, aurora: 10 } }))
const data = {
  places,
  weatherOk: true,
  updated: time,
  best: { clear: ['0', '1'], stars: ['1', '2'], aurora: ['2'] },
  auroraFor: 'test',
} as unknown as SkyPayload
test('sunset excludes sunrise on the opposite meridian', () =>
  assert.deepEqual(
    itinerary('sunset', data, time).map((s) => s.place.id),
    ['0'],
  ))
test('best interleaves unique winners and skips stale conditions', () => {
  const ids = itinerary('best', data, time).map((s) => s.place.id)
  assert.deepEqual(ids, ['2', '1', '0'])
  assert.deepEqual(itinerary('best', data, time + 3600000), [])
  assert.deepEqual(itinerary('aurora', { ...data, auroraFor: null }, time), [])
})
test('journey links are bounded to known choices', () => {
  for (const journey of Object.keys(journeys) as Journey[])
    assert.equal(readSky(writeSky({ journey, lens: 'sky', topic: 'aurora', place: null, view: 'globe', time: null })).journey, journey)
  assert.equal(readSky('#sky?journey=constructor').journey, undefined)
})
