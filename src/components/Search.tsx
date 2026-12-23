'use client'
import { useEffect, useId, useRef, useState } from 'react'
type Hit = { id: number; name: string; country: string; lat: number; lon: number; area: string }

export function Search({ onPick, label = 'Find a place', inline = false, choices }: { choices?:import('@/lib/lenses').Row[];onPick: (h: Hit) => void; label?: string; inline?: boolean }) {
  const list = useId()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[] | null>(null)
  const [open, setOpen] = useState(false)
  const [i, setI] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (q.trim().length < 2) { setHits(null); return }
    if(choices){
      setI(0)
      setHits(choices.filter(r=>r.name.toLowerCase().startsWith(q.trim().toLowerCase())||r.airport&&[r.sub,r.airport.name].some(s=>s.toLowerCase().includes(q.trim().toLowerCase()))).slice(0,6).map((r,id)=>({id,name:r.name,country:r.sub,lat:r.lat,lon:r.lon,area:''})))
      return
    }
    const c = new AbortController()
    const t = setTimeout(() => {
      fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&name=${encodeURIComponent(q.trim())}`, { signal: c.signal }).then((r) => r.json())
        .then((d) => { setI(0); setHits((d.results ?? []).map((r: Record<string, string | number>) => ({ id: r.id, name: r.name, country: r.country ?? '', area: r.admin1 ?? '', lat: r.latitude, lon: r.longitude }))) }).catch((e) => e.name !== 'AbortError' && setHits([]))
    }, 220)
    return () => { clearTimeout(t); c.abort() }
  }, [q,choices])
  useEffect(() => { const f = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }; addEventListener('pointerdown', f); return () => removeEventListener('pointerdown', f) }, [])
  const pick = (h: Hit) => { onPick(h); setQ(''); setHits(null); setOpen(false); (document.activeElement as HTMLElement)?.blur() }
  const show = open && hits !== null
  return (
    <div className={`find ${inline ? 'inline' : ''}`} ref={box}>
      <input type="text" role="combobox" aria-expanded={show} aria-controls={list} aria-autocomplete="list" aria-activedescendant={show && hits[i] ? `${list}${i}` : undefined} aria-label={label} placeholder={label} autoComplete="off" spellCheck={false} value={q}
        onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true) }}
        onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); setQ('') } if (!hits?.length) return; if (e.key === 'ArrowDown') { e.preventDefault(); setI((i + 1) % hits.length) } if (e.key === 'ArrowUp') { e.preventDefault(); setI((i - 1 + hits.length) % hits.length) } if (e.key === 'Enter') pick(hits[i]) }} />
      {show && <ul id={list} role="listbox">{hits.length ? hits.map((h, k) => <li key={h.id} id={`${list}${k}`} role="option" aria-selected={k === i} onPointerMove={() => setI(k)} onClick={() => pick(h)}><b>{h.name}</b><span>{[h.area, h.country].filter(Boolean).join(', ')}</span></li>) : <li className="none">No place by that name</li>}</ul>}
    </div>
  )
}
