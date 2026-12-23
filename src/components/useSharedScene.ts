import { useEffect, useRef } from 'react'
import type { Engine } from '@/gl/engine'
import { timeNow } from '@/lib/clock'
import { isPlaceLens, type Row } from '@/lib/lenses'
import type { Lens } from '@/lib/live/types'
import { readSky } from '@/lib/skyLink'
import type { Scene } from '@/lib/together/protocol'
import type { Conditions, PlaceForecast, View } from '@/lib/types'
import type { TogetherState } from './useTogether'
interface Local {
  together: TogetherState
  engine: React.RefObject<Engine | null>
  ready: boolean
  loaded: boolean
  noGl: boolean
  stage: 'globe' | 'going' | 'sky'
  /** What this page would show everyone if it were choosing. Null while that should stay private. */
  mine: Scene | null
  lens: Lens
  topic: string
  picked: Row | null
  spot: Row | null
  hour: number
  moment: number | null
  cond: Conditions | null
  forecast: PlaceForecast | null
  times: number[] | null | undefined
  playAt: number | null
  replayLasts: number
  passLasts: number
  passReady: boolean
  flight: Scene['pass']
  view: View
  setTuned: (r: Scene['radio']) => void
  setTopic: (l: Lens, t: string) => void
  setPicked: (r: Row | null) => void
  setHour: (n: number) => void
  setMoment: (n: number | null) => void
  setPlayAt: (n: number | null) => void
  go: (l: Lens) => void
  cast1: (r: Row) => void
  enter: (v: View) => Promise<void>
  leaveSky: () => Promise<void>
  fly: (f: NonNullable<Scene['pass']>) => void
  land: () => void
  nearest: (t: number, ts: number[]) => number
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/**
 * One person's page is the truth and the others move towards it. Each step only looks at what is
 * still different, so arriving late, reconnecting and a new host are all the same case.
 */
export function useSharedScene(l: Local) {
  const { together: t, mine, ready, loaded, stage } = l,
    room = t.room,
    scene = room?.scene ?? null,
    adopted = useRef<string | null>(null),
    tried = useRef<number | null>(null)
  useEffect(() => {
    if (!t.inside) adopted.current = null
  }, [t.inside])
  // ---- choosing: say what changed
  useEffect(() => {
    if (!t.host || !room || !ready || t.state?.phase !== 'here' || !mine) return
    if (adopted.current !== t.id) {
      adopted.current = t.id
      // Back after a reload: the room still knows which station was chosen
      if (scene?.radio && !same(scene.radio, mine.radio)) {
        l.setTuned(scene.radio)
        return
      }
    }
    if (!same(scene, mine)) t.publish(mine)
  }, [t, room, ready, mine]) // eslint-disable-line
  // ---- following: close the next difference
  useEffect(() => {
    if (!t.led || !scene || !ready || !loaded) return
    adopted.current = t.id
    l.setTuned(scene.radio)
    if (stage === 'going') return
    const want = readSky(scene.sky)
    const elsewhere = l.lens !== want.lens || (want.place && l.picked?.key !== want.place.key)
    if (stage === 'sky' && (elsewhere || !scene.seated)) return void l.leaveSky()
    if (l.lens !== want.lens) {
      l.go(want.lens)
      l.setTopic(want.lens, want.topic)
      l.setPicked(want.place)
      return
    }
    if (l.topic !== want.topic) l.setTopic(want.lens, want.topic)
    if (elsewhere) return l.setPicked(want.place)
    if (isPlaceLens(want.lens)) {
      if (want.time && !l.forecast) {
        if (l.spot) l.cast1(l.spot)
      } else {
        const i = want.time ? l.nearest(want.time, l.forecast!.hours.map((h) => h.time)) : 0
        if (i !== l.hour) l.setHour(i)
      }
    } else if (!scene.play && l.playAt === null) {
      const m = want.time ? want.time / 1000 : null
      if (m !== l.moment) l.setMoment(m)
    }
    if (scene.play) {
      if (l.playAt !== scene.play && l.times?.length && timeNow() - scene.play < l.replayLasts - 200) l.setPlayAt(scene.play)
    } else if (l.playAt !== null) {
      l.setPlayAt(null)
      l.setMoment(null)
    }
    if (scene.seated && stage === 'globe' && !l.noGl && l.cond && l.spot?.place) return void l.enter(l.view)
    if (stage !== 'sky') return
    if (scene.pass) {
      if (l.passReady && tried.current !== scene.pass.at && timeNow() - scene.pass.at < l.passLasts) {
        tried.current = scene.pass.at
        l.fly(scene.pass)
      }
    } else if (l.flight) l.land()
  }) // every render: each check is a comparison, and nothing runs once all of them agree
  // ---- lanterns and meteors
  useEffect(() => {
    const seed = t.inside && t.id ? [...t.id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) : null
    l.engine.current?.together(seed, t.inside ? (room?.people ?? []) : [])
  }, [t.inside, t.id, room?.people, loaded]) // eslint-disable-line
}
