'use client'
import { useEffect, useRef, type ReactNode } from 'react'
import GLOW from '@/data/glow.json'
import { altAz, moonEq, moonLit } from '@/lib/astro'
import { FUEL, SOURCE, type Feeds, type Row } from '@/lib/lenses'
import { FUELS, type AirDetail, type Cam, type Conditions, type InternetDetail, type Lens, type Measured, type SpacePayload } from '@/lib/live/types'
import type { Pass } from '@/lib/station'
import type { PlaceForecast } from '@/lib/types'
import { ago, clock, deg, here, light, pct, signed } from '@/lib/words'
import { Camera } from './Camera'
import { Spark } from './Charts'

interface P { lens: Lens; topic: string; row: Row; feeds: Feeds; cond: Conditions | null; rate: number; cams: Cam[] | null; net: InternetDetail | null; air: AirDetail | null; wx: PlaceForecast | null; space: SpacePayload | null; measured: Measured | null; pass: Pass | null; offset: number; at: number; onClose: () => void }
const ss = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
const Meter = ({ name, v, say }: { name: string; v: number; say: string }) => <li><span>{name}</span><i style={{ '--v': Math.min(1, Math.max(0.01, v)) } as React.CSSProperties} /><b>{say}</b></li>
const Out = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>

function Cams({ cams }: { cams: Cam[] | null }) {
  if (!cams) return <p className="quiet">Looking for a camera nearby.</p>
  if (!cams.length) return <p className="quiet">No open camera within 150 km has sent a picture in the last three hours.</p>
  return <>{cams.map((c) => <Camera key={c.id} cam={c} />)}</>
}

function Place({ topic, row, cond: c, rate, cams, feeds, space, measured: m, pass, offset }: P) {
  if (!c) return <p className="quiet">Reading the sky there.</p>
  const mo = moonEq(c.time), moon = moonLit(c.time) * ss(-2, 20, altAz(mo.ra, mo.dec, row.lat, row.lon, c.time).alt), lit = (GLOW as Record<string, number>)[`${row.lat},${row.lon}`]
  const w = feeds.weather?.places.find((p) => p.id === row.key), cam = cams?.[0], camera = <Meter name="Camera" v={cam ? 1 - Math.min(1, (cam.km ?? 0) / 260) : 0} say={cam ? `${cam.km} km away` : 'none near'} />
  const sky = <Meter name="Clear sky" v={1 - c.cloud} say={`${pct(c.cloud * 100)} cloud`} />, dark = (a: number, b: number) => <Meter name="Darkness" v={ss(a, b, c.sunAlt)} say={light(c.sunAlt)} />
  return (<>
    <h3>What the cameras see</h3><Cams cams={cams} />
    <h3>Why it ranks here</h3>
    <ul className="meters">
      {topic === 'aurora' && <><Meter name="Aurora forecast" v={c.aurora / 60} say={pct(c.aurora)} />{dark(-5, -13)}{sky}{camera}</>}
      {topic === 'stars' && <>{dark(-10, -18)}{sky}<Meter name="No moonlight" v={1 - moon} say={moon < 0.03 ? 'moon is down' : `${pct(moon * 100)} moonlight`} />{lit !== undefined && <Meter name="Few street lights" v={1 - Math.min(1, lit * 2.2)} say={lit < 0.05 ? 'very dark ground' : lit < 0.2 ? 'some lights' : 'city glow'} />}</>}
      {topic === 'meteors' && <><Meter name="Meteors" v={rate / 80} say={`${Math.round(rate)} an hour`} />{dark(-7, -16)}{sky}</>}
      {(topic === 'rain' || topic === 'snow') && <><Meter name={topic === 'rain' ? 'Rain' : 'Snow'} v={topic === 'rain' ? c.rain / 10 : c.snow / 4} say={topic === 'rain' ? `${c.rain.toFixed(1)} mm an hour` : `${c.snow.toFixed(1)} cm an hour`} />{w?.radar && <Meter name="Movement" v={w.moving} say={w.moving > 0.6 ? 'moving fast' : w.moving > 0.3 ? 'moving' : 'slow'} />}{camera}</>}
      {topic === 'clear' && <>{sky}<Meter name="Golden light" v={Math.exp(-(((c.sunAlt - 9) / 8) ** 2))} say={`sun ${Math.round(c.sunAlt)}° up`} /><Meter name="Mild" v={Math.exp(-(((c.temp - 22) / 11) ** 2))} say={deg(c.temp)} /><Meter name="Light wind" v={1 - ss(5, 50, c.wind)} say={`${Math.round(c.wind)} km/h`} /></>}
    </ul>
    {topic === 'aurora' && space && (space.wind || space.power) && <><h3>What is arriving from the Sun</h3><ul className="meters">
      {space.wind?.speed != null && <Meter name="Wind speed" v={(space.wind.speed - 250) / 550} say={`${space.wind.speed} km/s`} />}
      {space.wind?.bz != null && <Meter name="Southward field" v={-space.wind.bz / 15} say={Math.abs(space.wind.bz) < 0.5 ? 'close to zero' : space.wind.bz < 0 ? `${Math.abs(space.wind.bz)} nT south` : `none, ${space.wind.bz} nT north`} />}
      {space.power && <Meter name="Aurora power" v={(row.lat >= 0 ? space.power.north : space.power.south) / 120} say={`${row.lat >= 0 ? space.power.north : space.power.south} GW`} />}</ul>
      <p className="src">{space.storm ? `NOAA has a G${space.storm.level} geomagnetic storm ${space.storm.kind} out, issued ${ago(space.storm.t)}, on a scale of 1 to 5. ` : 'NOAA has no storm watch out. '}A southward field opens the door, a fast wind pushes harder. Measured between the Earth and the Sun by <Out href="https://www.swpc.noaa.gov/products/real-time-solar-wind">NOAA</Out>.</p></>}
    {m && <><h3>What the airport measures</h3><p>{m.name}, {m.km} km away: {deg(m.temp)}{m.sky ? `, ${m.sky}` : ''}{m.cover ? `, ${m.cover}` : ''}{m.wind !== null ? `, ${m.wind} km/h wind` : ''}. Read {ago(m.t)}, against {deg(c.temp)} and {pct(c.cloud * 100)} cloud in the forecast. From <Out href="https://aviationweather.gov/">Aviation Weather Center</Out>.</p></>}
    {pass && <><h3>The Space Station</h3><p>It crosses at {clock(pass.start, offset)} local time, from {pass.from} to {pass.to}, {Math.round(pass.alt)}° high, for {Math.max(1, Math.round((pass.end - pass.start) / 60e3))} minutes. It looks like a bright star that does not blink. Orbit from <Out href="https://celestrak.org/">CelesTrak</Out>.</p></>}
    <h3>Where this comes from</h3>
    <p className="src">{topic === 'aurora' && <>Aurora from <Out href="https://www.swpc.noaa.gov/products/aurora-30-minute-forecast">NOAA’s 30 minute forecast</Out>{feeds.sky?.auroraFor ? ` for ${here(Date.parse(feeds.sky.auroraFor))}` : ''}. </>}{(topic === 'rain' || topic === 'snow') && w?.radar && <>Rain and snow from <Out href="https://www.rainviewer.com/">RainViewer</Out> radar, {ago((feeds.weather?.frames.at(-1) ?? 0) * 1e3)}. Radar does not cover the whole planet, so dimmer areas are places it cannot see. </>}Cloud, wind and temperature from <Out href="https://open-meteo.com/">Open-Meteo</Out>. Times are yours unless they say “there”.</p>
  </>)
}

function Net({ row, feeds, net }: P) {
  const c = row.country, n = feeds.internet
  if (!c) return <p className="quiet">None of these sources has enough readings from {row.name} to say anything.</p>
  return (<>
    <h3>What each source shows</h3>
    <ul className="signals">{c.signals.map((s) => { const d = net?.series.find((x) => x.s === s.s); return (
      <li key={s.s}><div><b>{SOURCE[s.s].name}</b><em className={s.down ? 'down' : ''}>{s.down ? `${Math.round((1 - s.ratio) * 100)}% below usual` : 'as usual'}</em></div><p>{SOURCE[s.s].what}. {s.s === 'gtr-norm' ? 'An index, compared with the same time on other days.' : s.s === 'atlas' ? `${s.now} connected of ${s.usual} seen in the last day.` : `${Math.round(s.now).toLocaleString('en')} now, usually ${Math.round(s.usual).toLocaleString('en')}.`} {s.s !== 'atlas' && ago(Date.now() - s.age * 1e3)}</p>{d && <Spark v={d.v} usual={d.usual} />}</li>) })}</ul>
    {n && n.missing.length > 0 && <p className="quiet">Not answering right now: {n.missing.map((s) => SOURCE[s].name).join(', ')}. The ranking uses what is left.</p>}
    <h3>How widespread it is</h3>
    {net?.regions ? <p>{net.regions.below ? `${net.regions.below} of ${net.regions.of} regions have lost routes: ${net.regions.names.join(', ')}${net.regions.below > net.regions.names.length ? ' and others' : ''}.` : `None of its ${net.regions.of} regions has lost routes, so this is not one area going dark.`}</p> : <p className="quiet">{net ? 'There is no regional breakdown for this country right now.' : 'Checking region by region.'}</p>}
    <h3>How to read it</h3>
    <p className="src">Usual means the same time of day over the past six days. A drop in one source alone can be a fault in the measuring, so countries where sources agree rank higher. From <Out href="https://ioda.inetintel.cc.gatech.edu/">IODA, Georgia Tech</Out> and RIPE’s <Out href="https://atlas.ripe.net/">Atlas</Out> and <Out href="https://stat.ripe.net/">routing statistics</Out>. The second opinion on routes is only asked for countries that already look troubled, and for the one you open. This shows that connectivity fell, not why.</p>
  </>)
}

function Power({ row, feeds, wx, at }: P) {
  const g = row.grid, p = feeds.electricity
  if (!g) return <p className="quiet">{row.name} has no open live feed of its power mix that this page can read.</p>
  const m = g.mix[at] ?? [...g.mix].reverse().find(Boolean), t = m?.reduce((a, b) => a + b, 0) || 1, w = wx?.hours[0]
  return (<>
    {g.why && <p className="warn">Shown, not ranked. {g.why}.</p>}
    <h3>Every source at that hour</h3>
    {m && <table><thead><tr><th scope="col">Source</th>{g.unit === 'MW' && <th scope="col">MW</th>}<th scope="col">Share</th><th scope="col">g/kWh</th></tr></thead><tbody>{FUELS.map((f, i) => m[i] > 0 && <tr key={f}><th scope="row"><i style={{ background: FUEL[f].hex }} />{FUEL[f].name}</th>{g.unit === 'MW' && <td>{Math.round(m[i]).toLocaleString('en')}</td>}<td>{pct((m[i] / t) * 100)}</td><td>{FUEL[f].g}</td></tr>)}</tbody></table>}
    {w && <><h3>The weather there now</h3><p>{Math.round(w.wind)} km/h wind and {pct(w.cloud * 100)} cloud near the middle of {row.name}, {light(w.sunAlt)}.</p></>}
    <h3>How to read it</h3>
    <p className="src">Grams of CO₂ for each unit of power made there, counted over a plant’s whole life with the same IPCC figures everywhere, so regions can be compared. Imports are left out. Newest reading {ago(Date.now() - g.age * 1e3)}, from <Out href={g.link}>{g.credit}</Out>.</p>
    {p && <p className="src">{p.grids.filter((x) => x.ok).length} grids are ranked.{p.grids.some((x) => !x.ok) && ` Left out for old or thin data: ${p.grids.filter((x) => !x.ok).map((x) => x.name).join(', ')}.`} Other countries do not publish open live figures.</p>}
  </>)
}

function Air({ row, air, feeds }: P) {
  if (!air) return <p className="quiet">Collecting the stations.</p>
  return (<>
    <h3>Station by station</h3>
    {air.stations.length ? <div className="scroll" tabIndex={0} role="region" aria-label="Stations"><table><thead><tr><th scope="col">Station</th><th scope="col">Now</th><th scope="col">Change</th><th scope="col">Read</th></tr></thead><tbody>{air.stations.map((s) => <tr key={s.id}><th scope="row">{s.name}<small>{s.src}, {s.km} km</small></th><td>{Math.round(s.now)}</td><td>{signed(s.now - s.avg)}</td><td>{ago(s.t).replace(' ago', '')}</td></tr>)}</tbody></table></div> : <p className="quiet">No open station within 40 km of {row.name}.</p>}
    <h3>How to read it</h3>
    <p className="src">PM2.5 is dust fine enough to reach the lungs, in micrograms per cubic metre. The change compares the last hour with the average of the last 24. Cities are ranked by the size of that change, in micrograms and in proportion, and only when most of their stations moved the same way.</p>
    <p className="src">From <Out href="https://sensor.community/">Sensor.Community</Out>, <Out href="https://www.airnow.gov/">AirNow</Out>, <Out href="https://www.umweltbundesamt.de/en/data/air/air-data">UBA</Out> in Germany, <Out href="https://www.haze.gov.sg/">NEA</Out> in Singapore and <Out href="https://airquality.cpcb.gov.in/AQI_India/">CPCB</Out> in India, whose index is converted back to micrograms. Community sensors read high in fog. AirNow figures are preliminary.{feeds.air?.missing.length ? ` Not answering right now: ${feeds.air.missing.join(', ')}.` : ''} {air.model && <>The model line is the Copernicus forecast through <Out href="https://open-meteo.com/">Open-Meteo</Out>.</>}</p>
  </>)
}

export function Evidence(p: P) {
  const x = useRef<HTMLButtonElement>(null)
  useEffect(() => { x.current?.focus({ preventScroll: true }) }, [])
  return (
    <aside className="evidence" aria-label={`Evidence for ${p.row.name}`}>
      <header><h2>{p.row.name}</h2><button ref={x} className="link" onClick={p.onClose}>Close</button></header>
      <div className="body">{p.lens === 'internet' ? <Net {...p} /> : p.lens === 'electricity' ? <Power {...p} /> : p.lens === 'air' ? <Air {...p} /> : <Place {...p} />}</div>
    </aside>
  )
}
