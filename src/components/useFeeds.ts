import { timeNow } from '@/lib/clock'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Engine } from '@/gl/engine'
import { type Feeds } from '@/lib/lenses'
import { type Lens, type SpacePayload } from '@/lib/live/types'
import type { SkyPayload } from '@/lib/types'
import { MODES } from './modes'
import { readSky } from '@/lib/skyLink'
const ORDER: Lens[] = ['sky', 'weather', 'electricity', 'air', 'internet', 'radio']
export const get = <T>(u: string): Promise<T> =>
  fetch(u).then((r) => {
    if (!r.ok) throw new Error(String(r.status))
    return r.json()
  })

export function useFeeds(
  first: SkyPayload | null,
  lens: Lens,
  engine: React.RefObject<Engine | null>,
  onGlobe: React.RefObject<boolean>,
  ambient: boolean,
) {
  const [feeds, setFeeds] = useState<Feeds>({
    sky: first,
    weather: null,
    internet: null,
    electricity: null,
    flights: null,
    radio: null,
    air: null,
  })
  const [failed, setFailed] = useState<Partial<Record<Lens, boolean>>>({})
  const [space, setSpace] = useState<SpacePayload | null>(null)
  const [now, setNow] = useState(first?.updated ?? 0)
  const initial = useRef<Promise<void> | null>(null)
  // ---- feeds
  const load = useCallback(
    (l: Lens): Promise<void> =>
      get<Feeds[Lens]>(MODES[l].url)
        .then((d) => {
          setFeeds((f) => ({ ...f, [l]: d }))
          setFailed((f) => ({ ...f, [l]: l === 'sky' ? !(d as SkyPayload).weatherOk : false }))
          if (l === 'sky') engine.current?.setData(d as SkyPayload)
        })
        .catch(() => setFailed((f) => ({ ...f, [l]: true }))),
    [],
  )

  const touring = useRef(ambient)
  touring.current = ambient
  // boot
  useEffect(() => {
    let dead = false
    setNow(timeNow())
    const far = () =>
      get<SpacePayload>('/api/space')
        .then((d) => !dead && setSpace(d))
        .catch(() => {})
    void far()
    const tick = setInterval(() => {
        if (!document.hidden) setNow(timeNow())
      }, 20000),
      sky = load('sky')
    initial.current = sky
    const want = readSky(location.hash).lens

    // The other four answers load quietly after the first, one at a time
    void sky.then(async () => {
      for (const l of [...ORDER].sort((a, b) => Number(b === want) - Number(a === want))) {
        if (dead) return
        if (l !== 'sky') await load(l)
      }
    })
    const poll = setInterval(async () => {
      if (!onGlobe.current || document.hidden) return
      if (touring.current) {
        await load('sky')
        return
      }
      void far()
      for (const l of ORDER) {
        if (dead) return
        if (l !== 'radio') await load(l)
      }
    }, 600000)
    return () => {
      dead = true
      clearInterval(tick)
      clearInterval(poll)
    }
  }, [load])
  useEffect(() => {
    if (lens !== 'flights' || ambient) return
    const loadRank = () => {
      if (!document.hidden) void load('flights')
    }
    loadRank()
    const t = setInterval(loadRank, 60000)
    document.addEventListener('visibilitychange', loadRank)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', loadRank)
    }
  }, [lens, ambient, load])
  // An answer that is still filling in is asked for again
  const partial = feeds[lens] && 'partial' in feeds[lens]! && (feeds[lens] as { partial: boolean }).partial
  useEffect(() => {
    if (!partial || ambient || document.hidden) return
    const t = setTimeout(() => void load(lens), 12000)
    return () => clearTimeout(t)
  }, [partial, feeds, lens, load, ambient])
  return { feeds, failed, load, initial, space, now }
}
