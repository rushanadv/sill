import { useEffect, useRef } from 'react'
import type { Engine } from '@/gl/engine'
import type { Report, Site } from '@/lib/satellites'
type Answer = { ask: number; report: Report | null }
// One worker for the whole page: the catalogue is a megabyte, and it need only be read once
let worker: Worker | null = null,
  asks = 0
/** Keeps the satellites above a place up to date, on the globe and in whatever is listening. */
export function useOrbits(site: Site | null, engine: React.RefObject<Engine | null>, got: (r: Report | null) => void, all = false) {
  const hear = useRef(got)
  hear.current = got
  const lat = site?.lat,
    lon = site?.lon
  useEffect(() => {
    if (lat === undefined || lon === undefined) return
    const w = (worker ??= new Worker(new URL('./orbits.worker.ts', import.meta.url), { type: 'module' }))
    let timer = 0,
      ask = 0
    const work = () => {
      if (document.hidden || ask) return
      ask = ++asks
      w.postMessage({ ask, lat, lon })
    }
    const receive = (r: Report | null) => {
      ask = 0
      hear.current(r)
      engine.current?.satellites.update(r?.above ?? [], all ? r?.field : undefined)
      clearTimeout(timer)
      timer = window.setTimeout(work, r ? 4000 : 300000)
    }
    const heard = (e: MessageEvent<Answer>) => {
      if (e.data.ask === ask) receive(e.data.report)
    }
    const broke = () => receive(null)
    const resume = () => {
      if (document.hidden) return
      clearTimeout(timer)
      work()
    }
    w.addEventListener('message', heard)
    w.addEventListener('error', broke)
    document.addEventListener('visibilitychange', resume)
    work()
    return () => {
      clearTimeout(timer)
      w.removeEventListener('message', heard)
      w.removeEventListener('error', broke)
      document.removeEventListener('visibilitychange', resume)
      engine.current?.satellites.update([])
    }
  }, [lat, lon, all, engine])
}
