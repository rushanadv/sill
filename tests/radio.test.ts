import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stationUrl, scoreCity, deduplicate, type Station } from '../src/lib/radio'
const a: Station = {
  id: 'a',
  language: 'spanish',
  name: 'Music (128k MP3)',
  url: 'https://radio.example.org/live',
  site: 'https://radio.example.org',
  tags: ['music'],
  hls: false,
  checked: 1,
}
test('reject unsafe links and deduplicate versions of one station', () => {
  for (const u of ['javascript:alert(1)', 'http://example.org', 'https://user:pw@example.org', 'https://127.0.0.1', 'https://a.local'])
    assert.ok(!stationUrl(u))
  assert.ok(stationUrl(a.url))
  assert.equal(deduplicate([a, { ...a, name: 'Music (32k)', url: a.url + '2' }]).length, 1)
})
test('local language and distinct formats affect radio ranking', () => {
  assert.ok(scoreCity('MX', [a]).score > scoreCity('MX', [{ ...a, language: 'english' }]).score)
  assert.ok(scoreCity('MX', [a, { ...a, tags: ['talk'] }]).score > scoreCity('MX', [a, a]).score)
})
