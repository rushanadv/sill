'use client'
import {credit} from '@/lib/windowCamera'
import { useEffect, useMemo, useState } from 'react'
import type { Cam } from '@/lib/live/types'
import { ago, here } from '@/lib/words'

/** A real camera. Where its owner keeps old pictures you can go back through them. */
export function Camera({ cam }: { cam: Cam }) {
  const list = useMemo(() => { const f = cam.frames ?? [], s = Math.max(1, Math.ceil(f.length / 72)), l = f.filter((_, i) => (f.length - 1 - i) % s === 0); return cam.taken && (!l.length || cam.taken - l.at(-1)!.t > 60e3) ? [...l, { t: cam.taken, url: cam.img }] : l }, [cam])
  const [i, setI] = useState(list.length - 1), [play, setPlay] = useState(false), [bad, setBad] = useState(false)
  useEffect(() => { setI(list.length - 1); setPlay(false); setBad(false) }, [list])
  // The next picture is fetched before it is shown, so playback never flashes
  useEffect(() => { if (!play) return; if (i >= list.length - 1) { setPlay(false); return } let dead = false; const im = new Image(), go = () => { if (!dead) setTimeout(() => !dead && setI(i + 1), 60) }; im.onload = go; im.onerror = go; im.src = list[i + 1].url; return () => { dead = true } }, [play, i, list])
  const f = list[i] ?? { t: cam.taken ?? 0, url: cam.img }
  return (
    <figure className={`cam ${cam.kind}`}>
      {bad ? <p className="gone">The picture did not load. <a href={cam.link} target="_blank" rel="noreferrer">Open the camera’s own page</a>.</p> : <img src={f.url} alt={`${cam.name}, picture taken at ${here(f.t)}`} onError={() => setBad(true)} referrerPolicy="no-referrer" />}
      {list.length > 2 && (
        <div className="reel"><button className="link" onClick={() => { if (!play && i >= list.length - 1) setI(0); setPlay(!play) }}>{play ? 'Stop' : 'Play'}</button><input type="range" min={0} max={list.length - 1} value={i} onChange={(e) => { setPlay(false); setI(+e.target.value) }} aria-label="Time of the picture" aria-valuetext={here(f.t)} style={{ '--p': `${(i / (list.length - 1)) * 100}%` } as React.CSSProperties} /></div>
      )}
      <figcaption><b>{cam.name}</b><span>{here(f.t)}, {ago(f.t)}. {cam.km} km away. <a href={cam.link} target="_blank" rel="noreferrer">{credit(cam)}</a></span></figcaption>
    </figure>
  )
}
