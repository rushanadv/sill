import assert from 'node:assert/strict'
import test from 'node:test'
import { orbit, position, footprint, above } from '../src/lib/satellites'
import samples from './sgp4-reference.json'
const time = Date.UTC(2026, 11, 23, 6, 30)
test('five OMM records match independent Python sgp4 2.27 TEME reference within 50 m', () => {
  assert.equal(samples.length, 5)
  for (const { o, r } of samples) {
    const obj = orbit(o)
    const p = position(obj.sat, new Date(time))!
    const d = Math.hypot(p.pos.x - r[0], p.pos.y - r[1], p.pos.z - r[2])
    console.log(o.OBJECT_NAME, d * 1000, 'm')
    assert.ok(d < 0.05)
    assert.equal(above(p, [obj], time).totals[obj.role], 1)
    assert.equal(above(p, [obj], time).field.length, 7)
  }
})
test('across-track swath crosses date line but excludes points along the future path', () => {
  const p = { lat: 0, lon: 179.95 },
    a = { lat: 0.06, lon: p.lon }
  assert.ok(footprint(p, a, { lat: 0, lon: -179.95 }, 185).covers)
  assert.ok(!footprint(p, a, { lat: 0.8, lon: p.lon }, 185).covers)
  assert.ok(!footprint(p, a, { lat: 0, lon: 178 }, 185).covers)
})
