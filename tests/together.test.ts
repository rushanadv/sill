import test from 'node:test'
import assert from 'node:assert/strict'
import { clockOffset } from '../src/lib/clock'
import { readRoom, readSky, withRoom, writeSky } from '../src/lib/skyLink'
import { placeRow } from '../src/lib/lenses'
import { PLACES } from '../src/lib/places'
import { EMPTY_ROOM, GRACE, MAX_BODY, SEATS, SILENT, readAsk, readScene, type Scene } from '../src/lib/together/protocol'
import * as R from '../src/lib/together/room'
import { MemoryRooms, RoomsFull } from '../src/lib/together/store'
import { Limit } from '../src/lib/together/limits'
const T = 1_790_000_000_000
const scene: Scene = { sky: '#weather', seated: false, play: null, pass: null, radio: null }
const id = 'A'.repeat(22),
  key = 'b'.repeat(22)
const online = (r: R.Room, k: string, now: number) => R.connect(r, R.find(r, k)!, 'line-' + k, now)
const three = () => {
  let r = online(R.open('p1', 'k1', scene, T), 'k1', T)
  r = online(R.join(r, 'p2', 'k2', T + 10)!, 'k2', T + 10)
  return online(R.join(r, 'p3', 'k3', T + 20)!, 'k3', T + 20)
}

test('a room id travels with a link and does not disturb it', () => {
  const link = { lens: 'sky', topic: 'stars', place: placeRow(PLACES[3]), view: 'window', time: T } as const
  const hash = withRoom(writeSky(link), id)
  assert.equal(readRoom(hash), id)
  assert.deepEqual(readSky(hash), link)
  assert.equal(readRoom(withRoom('', id)), id)
  assert.equal(readRoom(withRoom('#air', id)), id)
  assert.equal(withRoom('#air', null), '#air')
  for (const bad of ['#sky?room=short', '#sky?room=' + 'a'.repeat(23), '#sky?room=' + 'a'.repeat(21) + '%', '']) assert.equal(readRoom(bad), null)
})
test('control passes to whoever has been there longest', () => {
  let r = three()
  assert.equal(r.host, 'p1')
  r = R.leave(r, R.find(r, 'k1')!, T + 100)
  assert.equal(r.host, 'p2')
  // The seat is free again, but a newcomer is last in line for control
  r = online(R.join(r, 'p4', 'k4', T + 200)!, 'k4', T + 200)
  assert.equal(R.find(r, 'k4')!.seat, 0)
  r = R.leave(r, R.find(r, 'k2')!, T + 300)
  assert.equal(r.host, 'p3')
})
test('a dropped host keeps control for a moment, then loses it', () => {
  let r = three()
  r = R.drop(r, R.find(r, 'k1')!, 'line-k1', T + 1000)
  assert.equal(R.tidy(r, T + 1000 + GRACE - 1)!.host, 'p1')
  const back = online(r, 'k1', T + 5000)
  assert.equal(R.tidy(back, T + 1000 + GRACE + 1)!.host, 'p1')
  const after = R.tidy(r, T + 1000 + GRACE)!
  assert.equal(after.host, 'p2')
  assert.equal(after.people.length, 2)
  // An old connection closing late does not unseat the one that replaced it
  const moved = R.connect(r, R.find(r, 'k2')!, 'newer', T + 2000)
  assert.equal(R.drop(moved, R.find(moved, 'k2')!, 'line-k2', T + 2100), moved)
})
test('silent connections and empty rooms expire', () => {
  let r = three()
  r = R.beat(r, R.find(r, 'k2')!, T + SILENT)
  r = R.tidy(r, T + SILENT + 30)!
  assert.deepEqual([r.host, r.people.length], ['p2', 1])
  r = R.leave(r, R.find(r, 'k2')!, T + 40_000)
  assert.ok(R.tidy(r, T + 40_000 + EMPTY_ROOM))
  assert.equal(R.tidy(r, T + 40_001 + EMPTY_ROOM), null)
  assert.equal(R.join(r, 'p9', 'k9', T + 50_000)!.host, 'p9')
})
test('eight seats, one lantern each, and no keys shown', () => {
  let r = R.open('p0', 'k0', null, T)
  for (let i = 1; i < SEATS; i++) r = R.join(r, 'p' + i, 'k' + i, T)!
  assert.equal(R.join(r, 'late', 'k9', T), null)
  assert.equal(new Set(r.people.map((p) => p.seat)).size, SEATS)
  assert.equal(new Set(r.people.map((p) => p.joined)).size, SEATS)
  assert.doesNotMatch(JSON.stringify(R.show(r)), /k0|key|joined/)
})
test('only the host can change the scene', () => {
  const r = three()
  assert.equal(R.setScene(r, R.find(r, 'k2')!, { ...scene, seated: true }), null)
  assert.equal(R.setScene(r, R.find(r, 'k1')!, { ...scene, seated: true })!.scene!.seated, true)
})
test('messages are checked field by field', () => {
  const ask = (v: unknown) => readAsk(JSON.stringify(v), T)
  assert.deepEqual(ask({ op: 'glow', room: id, key }), { op: 'glow', room: id, key })
  assert.ok(ask({ op: 'scene', room: id, key, scene: { ...scene, play: T - 1000, pass: { from: T - 9000, at: T } } }))
  for (const bad of [
    null,
    [],
    'x',
    {},
    { op: 'watch', room: id },
    { op: 'join', room: '../' + id },
    { op: 'join', room: id, name: 'Sam' },
    { op: 'glow', room: id, key, text: 'hello' },
    { op: 'scene', room: id, key, scene: { ...scene, note: 'hello' } },
    { op: 'scene', room: id, key, scene: { ...scene, seated: 1 } },
    { op: 'scene', room: id, key, scene: { ...scene, play: T + 60_000 } },
    { op: 'scene', room: id, key, scene: { ...scene, play: 1.5 } },
    { op: 'scene', room: id, key, scene: { ...scene, pass: { from: 1, at: T } } },
    { op: 'scene', room: id, key, scene: { ...scene, radio: { city: 'city-1', station: 'https://x' } } },
    { op: 'open', scene: { ...scene, sky: 'x'.repeat(2049) } },
  ])
    assert.equal(ask(bad), null, JSON.stringify(bad))
  assert.equal(readAsk('{"op":"join"' + ' '.repeat(MAX_BODY), T), null)
  assert.equal(readAsk('{', T), null)
})
test('a shared scene carries nothing but what a link can say', () => {
  assert.equal(readScene({ ...scene, sky: '#weather?view=garden&note=hello&room=' + id }, T)!.sky, '#weather')
  assert.equal(readScene({ ...scene, sky: 'javascript:alert(1)' }, T)!.sky, '')
})
test('changes reach everyone watching, and quiet ones stay quiet', async () => {
  let now = T
  const s = new MemoryRooms(2, () => now),
    heard: (number | null)[] = []
  await s.change('a', () => [R.open('p1', 'k1', null, now), null])
  const off = await s.watch('a', (r) => heard.push(r && r.people.length))
  await s.change('a', (r) => [R.join(r!, 'p2', 'k2', now), null])
  await s.change('a', (r) => [R.beat(r!, r!.people[0], now), null])
  assert.deepEqual(heard, [2])
  await s.change('b', () => [R.open('p1', 'k1', null, now), null])
  await assert.rejects(s.change('c', () => [R.open('p1', 'k1', null, now), null]), RoomsFull)
  now += 60_001
  await s.change('b', (r) => [r, null])
  assert.deepEqual(heard, [2, 0])
  now += EMPTY_ROOM + 1
  await s.change('zz', () => [null, null])
  assert.deepEqual(heard, [2, 0, null])
  assert.equal(s.size, 0)
  off()
})
test('limits allow a burst and then a steady pace', () => {
  const l = new Limit(3, 1, 2)
  assert.deepEqual([1, 2, 3, 4].map(() => l.take('a', T)), [true, true, true, false])
  assert.equal(l.take('a', T + 1000), true)
  assert.equal(l.take('a', T + 1000), false)
  for (let i = 0; i < 50; i++) l.take('x' + i, T)
  assert.ok((l as unknown as { all: Map<string, unknown> }).all.size <= 2)
})
test('clock correction trusts the quickest round trip', () => {
  const skew = 420_000
  const s = (out: number, back: number) => ({ sent: T, server: T + skew + out, back: T + out + back })
  assert.equal(clockOffset([s(400, 20), s(12, 10), s(30, 200)]), skew + 1)
  assert.equal(clockOffset([]), 0)
})
