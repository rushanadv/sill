import test from 'node:test'
import assert from 'node:assert/strict'
import { FIRST, MODES, rank } from '../src/components/modes'
import { LENSES, placeRow, type Feeds } from '../src/lib/lenses'
import { PLACES } from '../src/lib/places'
import { readSky, writeSky } from '../src/lib/skyLink'

test('all modes handle missing data and legacy links', () => {
  const empty: Feeds = { sky: null, flights: null, radio: null, weather: null, air: null, electricity: null, internet: null }
  for (const { id } of LENSES) {
    assert.equal(readSky('#' + id).lens, id)
    assert.equal(MODES[id].url, '/api/' + id)
    assert.deepEqual(rank(id, FIRST[id], empty, null), [])
  }
})
test('a selected forecast and window survive a round trip', () => {
  for (const p of PLACES) {
    const state = { lens: 'sky', topic: 'stars', place: placeRow(p), view: 'window', time: 1780000000000 } as const
    assert.deepEqual(readSky(writeSky(state)), state)
  }
})
test('reject invalid keys and coordinates', () => {
  for (const q of ['id=__proto__&lat=0', 'id=x&lat=92', 'id=x&lat=NaN']) {
    assert.equal(readSky('#sky?name=X&lon=2&view=garden&' + q).place, null)
  }
})
test('nearby cities are ranked by distance and limited to 200 km', () => {
  const cities = [4, 1, 0.1].map((lon) => ({ lat: 0, lon, id: String(lon), change: 2 }))
  assert.deepEqual(
    rank('air', 'near', { air: { cities } } as Feeds, { name: 'A', lat: 0, lon: 0 }).map((r) => r.key),
    ['0.1', '1'],
  )
})
