import test from 'node:test'
import assert from 'node:assert/strict'
import { lines } from '../src/gl/breath'
test('short names stay on one line, long ones break where they read best', () => {
  assert.deepEqual(lines('Kolkata'), ['Kolkata'])
  assert.deepEqual(lines('New Delhi'), ['New Delhi'])
  assert.deepEqual(lines('San Pedro de Atacama'), ['San Pedro', 'de Atacama'])
  assert.deepEqual(lines('Newcastle upon Tyne'), ['Newcastle', 'upon Tyne'])
  assert.deepEqual(lines('Thiruvananthapuram'), ['Thiruvananthapuram'])
  assert.deepEqual(lines('Saint-Pierre-et-Miquelon').join(''), 'Saint-Pierre-et-Miquelon')
})
