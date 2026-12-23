import test from 'node:test'
import assert from 'node:assert/strict'
import { allowed, fresh, priority } from '../src/lib/windowCamera'
import type { Cam } from '../src/lib/live/types'

const cam: Cam = {
  id: 'wa-5',
  kind: 'road',
  img: 'https://images.wsdot.wa.gov/a.jpg',
  name: 'I-5',
  credit: 'WSDOT',
  link: 'https://wsdot.wa.gov/',
  lat: 47,
  lon: -122,
  taken: 1000,
}
test('owner, age and URL checks', () => {
  assert.ok(allowed(cam))
  for (const img of ['javascript:alert(1)', 'https://images.wsdot.wa.gov.example.com/a', 'https://user@images.wsdot.wa.gov/'])
    assert.ok(!allowed({ ...cam, img }))
  assert.ok(fresh(cam, 1001))
  assert.ok(!fresh(cam, 999))
  assert.ok(!fresh(cam, 10801000))
})
test('scenic cameras precede water and roads', () => {
  assert.ok(priority({ ...cam, kind: 'nature' }) < priority({ ...cam, kind: 'river' }))
  assert.ok(priority({ ...cam, kind: 'sea' }) < priority(cam))
})
