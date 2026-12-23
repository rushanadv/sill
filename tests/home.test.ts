import assert from 'node:assert/strict'
import test from 'node:test'
import { guessHome, nearestCity, parseHome } from '../src/lib/home'
import { plainFacts } from '../src/lib/words'
test('a time zone gives a likely city, old spellings included', () => {
  assert.equal(guessHome('Asia/Calcutta')?.name, 'Kolkata')
  assert.equal(guessHome('Asia/Calcutta')?.country, 'India')
  assert.equal(guessHome('Europe/London')?.name, 'London')
  assert.equal(guessHome('Europe/London')?.guessed, true)
  for (const z of ['UTC', 'Etc/GMT+3', 'constructor', '']) assert.equal(guessHome(z), null)
})
test('a kept city is checked before it is used', () => {
  assert.deepEqual(parseHome('{"name":"Oslo","country":"Norway","lat":59.9,"lon":10.7,"extra":1}'), { name: 'Oslo', country: 'Norway', lat: 59.9, lon: 10.7 })
  for (const bad of [null, '', '{', '[]', '{"name":"","lat":1,"lon":1}', '{"name":"X","lat":99,"lon":1}', '{"name":"X"}']) assert.equal(parseHome(bad), null)
})
test('an exact position becomes a city and is not kept', async () => {
  const h = await nearestCity(51.5033, -0.1276)
  assert.equal(h.country, 'United Kingdom')
  assert.ok(h.lat !== 51.5033 && Math.abs(h.lat - 51.5) < 0.3)
})
test('plain facts name aurora only when it is dark and likely', () => {
  const c = { snow: 0, rain: 0, cloud: 0.05, aurora: 30, temp: -4, sunAlt: 20 } as Parameters<typeof plainFacts>[0]
  assert.equal(plainFacts(c, 0, 3600)[0], 'Clear sky')
  assert.equal(plainFacts(c, 0, 3600).length, 3)
  assert.equal(plainFacts({ ...c, sunAlt: -20 }, 0, 0)[1], '30% aurora chance')
})
