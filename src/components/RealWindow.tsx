import { useEffect, useState, useRef, useMemo } from 'react'
import type { Engine } from '@/gl/engine'
import type { Cam } from '@/lib/live/types'
import type { Row } from '@/lib/lenses'
import { allowed, priority, credit, fresh } from '@/lib/windowCamera'
import { ago } from '@/lib/words'
import { get } from './useFeeds'

// Caltrans sometimes serves a white card with blue lettering as a successful JPEG.
// Only inspect this owner's CORS-enabled image, locally and without retaining pixels.
function outageCard(img: HTMLImageElement) {
  const c = document.createElement('canvas')
  c.width = 80
  c.height = 60
  const ctx = c.getContext('2d')
  if (!ctx) return false
  ctx.drawImage(img, 0, 0, 80, 60)
  const pixels = ctx.getImageData(0, 0, 80, 52).data
  let paper = 0,
    ink = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i],
      g = pixels[i + 1],
      b = pixels[i + 2]
    if (Math.min(r, g, b) > 215 && Math.max(r, g, b) - Math.min(r, g, b) < 12) paper++
    if (r < 100 && g < 100 && b > r + 50) ink++
  }
  return paper > 3150 && ink > 35
}
export function RealWindow({
  automatic = false,
  engine,
  spot,
  cams,
  now,
}: {
  automatic?: boolean
  engine: React.RefObject<Engine | null>
  spot: Row
  cams: Cam[]
  now: number
}) {
  const [list, setList] = useState(cams)
  const [wanted, setWanted] = useState<string | null>(null)
  const [picture, setPicture] = useState<Cam | null>(null)
  const [message, setMessage] = useState('')
  const frame = useRef<HTMLDivElement>(null)
  const options = useMemo(
    () => list.filter((c) => allowed(c) && fresh(c, Date.now())).sort((a, b) => priority(a) - priority(b)),
    [list, now],
  )
  useEffect(() => {
    if (automatic) setWanted(options.find((c) => c.kind !== 'road' || (c.km ?? Infinity) <= 20)?.id ?? null)
  }, [automatic])
  const target = options.find((c) => c.id === wanted)
  function reset(reason = '') {
    setWanted(null)
    setPicture(null)
    setMessage(reason)
  }
  useEffect(() => {
    if (!wanted) return
    const refresh = async () => {
      if (document.hidden) return
      try {
        const d = await get<{ cams: Cam[] }>(`/api/cams?lat=${spot.lat}&lon=${spot.lon}`)
        if (!dead) setList(d.cams)
      } catch {
        if (!dead) reset('The camera stopped responding. Showing the imagined sky.')
      }
    }
    let dead = false
    const timer = setInterval(refresh, target?.kind === 'road' ? 300000 : 3600000)
    return () => {
      dead = true
      clearInterval(timer)
    }
  }, [wanted, spot.lat, spot.lon, target?.kind])
  useEffect(() => {
    const box = frame.current,
      e = engine.current
    if (!box || !e) return
    if (!target) {
      box.replaceChildren()
      e.realWindow = false
      if (wanted) reset('No recent picture. Showing the imagined sky.')
      return
    }
    if (picture && !fresh(picture, Date.now())) {
      reset('The picture is too old. Showing the imagined sky.')
      return
    }
    if (target.id === picture?.id && target.taken === picture.taken) return
    let dead = false
    const img = new Image()
    img.referrerPolicy = 'no-referrer'
    img.alt = ''
    const url = new URL(target.img)
    url.searchParams.set('aw', String(target.taken))
    const fail = () => {
      if (!dead) {
        setList((l) => l.filter((c) => c.id !== target.id))
        reset('The picture did not load. Showing the imagined sky.')
      }
    }
    const timeout = setTimeout(fail, 15000)
    const caltrans = target.id.startsWith('ca-')
    if (caltrans) img.crossOrigin = 'anonymous'
    img.src = url.href
    img
      .decode()
      .then(() => {
        if (dead) return
        clearTimeout(timeout)
        if (!fresh(target, Date.now()) || img.naturalWidth < 64) return fail()
        if (caltrans && outageCard(img)) {
          setList((l) => l.filter((c) => c.id !== target.id))
          reset('The camera is temporarily unavailable. Showing the imagined sky.')
          return
        }
        if (img.naturalWidth < innerWidth * 0.72) img.className = 'soft'
        const old = box.lastElementChild
        box.append(img)
        if (old && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const fade = img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1100 })
          fade.onfinish = () => old.remove()
        } else old?.remove()
        e.realWindow = true
        setPicture(target)
        setMessage('')
      })
      .catch(fail)
    return () => {
      dead = true
      clearTimeout(timeout)
    }
  }, [target, engine, wanted, picture, now])
  useEffect(() => {
    const e = engine.current
    return () => {
      if (e) e.realWindow = false
    }
  }, [engine])
  const next = options[(options.indexOf(target!) + 1) % options.length]
  return (
    <>
      <div ref={frame} className="outside" aria-hidden="true" />
      {(automatic ? !!picture : options.length > 0 || message) && (
        <aside className="window-choice" aria-label="Outside the glass">
          {!automatic && options.length > 0 && (
            <div role="group" aria-label="Window picture">
              <button aria-pressed={!wanted} onClick={() => reset()}>
                Imagined
              </button>
              <button
                aria-pressed={!!wanted}
                onClick={() => {
                  setWanted(options[0].id)
                  setMessage('')
                }}
              >
                Real
              </button>
              {wanted && options.length > 1 && <button onClick={() => setWanted(next.id)}>Next camera</button>}
            </div>
          )}
          <div role="status">
            {message || (wanted && (target?.id !== picture?.id || target?.taken !== picture?.taken) ? 'Loading picture' : '')}
          </div>
          {picture && (
            <div className="window-credit">
              <a href={picture.link} target="_blank" rel="noreferrer">
                {credit(picture)}
              </a>{' '}
              · {ago(picture.taken!, now)}
              <br />
              <a href={picture.img} target="_blank" rel="noreferrer">
                {picture.name}
              </a>{' '}
              · {picture.km} km away · Simulated glass
            </div>
          )}
        </aside>
      )}
    </>
  )
}
