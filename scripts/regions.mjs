// Builds the map data the globe reads: a region-id raster, borders, region names, city names and how lit each city is.
// Run with: node scripts/regions.mjs
import fs from 'node:fs'
import zlib from 'node:zlib'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import * as topo from 'topojson-client'
const require = createRequire(import.meta.url)
const iso = require('i18n-iso-countries')
const world = require('world-atlas/countries-50m.json')
const states = require('us-atlas/states-10m.json')
const W = 4096, H = 2048

const feats = topo.feature(world, world.objects.countries).features.map((f) => {
  let code = f.id ? iso.numericToAlpha2(f.id) : null
  if (f.properties.name === 'Kosovo') code = 'XK'
  if (f.properties.name === 'Somaliland') code = 'SO'
  if (f.properties.name === 'N. Cyprus') code = 'CY'
  return { code: code ?? `-${f.properties.name}`, name: f.properties.name, geometry: f.geometry }
})
// Two grids that publish open live data cover one US state each, near enough
for (const [name, code] of [['California', 'US-CA'], ['New York', 'US-NY']]) {
  const f = topo.feature(states, states.objects.states).features.find((s) => s.properties.name === name)
  feats.push({ code, name, geometry: f.geometry })
}
// Russia, Fiji and Antarctica cross the date line. Each outline is walked without jumping from 180 to -180.
const walk = (r) => {
  const o = []
  let turn = 0
  for (const [lo, la] of r) { if (o.length) { const d = lo + turn - o.at(-1)[0]; if (d > 180) turn -= 360; else if (d < -180) turn += 360 } o.push([lo + turn, la]) }
  if (Math.abs(o.at(-1)[0] - o[0][0]) > 180) o.push([o.at(-1)[0], -90], [o[0][0], -90])
  return o
}
const polys = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []).map((p) => p.map(walk))
const area = (ring) => { let a = 0; for (let i = 0; i < ring.length - 1; i++) a += (ring[i + 1][0] - ring[i][0]) * (Math.sin((ring[i + 1][1] * Math.PI) / 180) + Math.sin((ring[i][1] * Math.PI) / 180)); return Math.abs(a) }

const codes = [], list = []
let svg = ''
for (const f of feats) {
  let id = codes.indexOf(f.code) + 1
  if (!id) {
    codes.push(f.code); id = codes.length
    let big = null, ba = -1
    for (const p of polys(f.geometry)) { const a = area(p[0]); if (a > ba) { ba = a; big = p[0] } }
    let x = 0, y = 0, z = 0
    for (const [lo, la] of big) { const A = (la * Math.PI) / 180, B = (lo * Math.PI) / 180; x += Math.cos(A) * Math.cos(B); y += Math.cos(A) * Math.sin(B); z += Math.sin(A) }
    list.push({ code: f.code, name: f.name, lat: +((Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI).toFixed(2), lon: +((Math.atan2(y, x) * 180) / Math.PI).toFixed(2), size: +Math.sqrt(ba).toFixed(2) })
  }
  const d = polys(f.geometry).flatMap((p) => { const x = p[0].map((q) => q[0]), lo = Math.min(...x), hi = Math.max(...x); return [0, ...(lo < -180 ? [360] : []), ...(hi > 180 ? [-360] : [])].map((k) => p.map((r) => r.map(([a, b]) => [a + k, b]))) }).map((p) => p.map((r) => 'M' + r.map(([lo, la]) => `${(((lo + 180) / 360) * W).toFixed(2)} ${(((90 - la) / 180) * H).toFixed(2)}`).join('L') + 'Z').join('')).join('')
  svg += `<path d="${d}" fill="rgb(${id},${id},${id})" fill-rule="evenodd"/>`
}
if (codes.length > 255) throw new Error('too many regions for one byte')
const { data, info } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" shape-rendering="crispEdges"><rect width="${W}" height="${H}" fill="#000"/>${svg}</svg>`), { unlimited: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const ids = Buffer.alloc(W * H)
for (let i = 0; i < W * H; i++) ids[i] = data[i * info.channels]
const seen = new Set(ids)
console.log('regions', codes.length, 'drawn', seen.size - 1, 'missing', list.filter((_, i) => !seen.has(i + 1)).map((r) => r.name).join(', '))
fs.writeFileSync('public/tex/regions.bin', zlib.gzipSync(ids, { level: 9 }))

// Borders and coasts as line strips, two decimals is under a kilometre
const lines = [topo.mesh(world, world.objects.countries, (a, b) => a !== b), topo.mesh(world, world.objects.countries, (a, b) => a === b), topo.mesh(states, { type: 'GeometryCollection', geometries: states.objects.states.geometries.filter((g) => ['California', 'New York'].includes(g.properties.name)) })]
const out = []
lines.forEach((m, kind) => { for (const l of m.coordinates) { let last = null; for (const p of l) { if (last) { if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.09 && p !== l.at(-1)) continue; out.push(last[0], last[1], p[0], p[1], kind) } last = p } } })
const f32 = new Int16Array(out.length)
for (let i = 0; i < out.length; i++) f32[i] = i % 5 === 4 ? out[i] : Math.round(out[i] * 180)
fs.writeFileSync('public/tex/borders.bin', zlib.gzipSync(Buffer.from(f32.buffer), { level: 9 }))
console.log('segments', out.length / 5)

// Cities, with how brightly lit the ground is around each one at night
const night = await sharp('public/tex/earth-night.webp').removeAlpha().raw().toBuffer({ resolveWithObject: true })
const lit = (la, lo) => { const { width: w, height: h, channels: c } = night.info; let s = 0, n = 0; const R = Math.max(1, Math.round((0.35 / 360) * w)); const x = Math.floor(((lo + 180) / 360) * w), y = Math.floor(((90 - la) / 180) * h); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { s += night.data[(Math.min(h - 1, Math.max(0, y + j)) * w + ((x + i + w) % w)) * c]; n++ } return s / n }
const cities = require('all-the-cities').filter((c) => c.population >= 40000 && !/^PPL[XQWH]$/.test(c.featureCode)).sort((a, b) => b.population - a.population)
const rows = cities.map((c) => [c.name, c.country, +c.loc.coordinates[1].toFixed(2), +c.loc.coordinates[0].toFixed(2), Math.round(c.population / 1000)])
fs.writeFileSync('src/data/cities.json', JSON.stringify(rows))
// Smaller towns, only where the open road cameras are, so a camera is named after a place and not a junction
const near = { FI: 0, IS: 0, NZ: 0, GB: 0, HK: 0, SG: 0, AU: 0, LT: 0, CA: (la, lo) => lo < -113, US: (la, lo, pop) => pop >= 15000 || lo < -113 || (la > 40 && la < 44 && lo > -97 && lo < -90) }
const towns = require('all-the-cities').filter((c) => c.country in near && c.population >= (c.country === 'IS' ? 150 : c.country === 'FI' ? 900 : 1500) && !/^PPL[XQWH]$/.test(c.featureCode) && (!near[c.country] || near[c.country](c.loc.coordinates[1], c.loc.coordinates[0], c.population))).map((c) => [c.name, c.country, +c.loc.coordinates[1].toFixed(2), +c.loc.coordinates[0].toFixed(2), Math.round(c.population / 1000)])
fs.writeFileSync('src/data/towns.json', JSON.stringify(towns)); console.log('towns', towns.length)
const src = fs.readFileSync('src/lib/places.ts', 'utf8'), glow = {}
for (const m of src.matchAll(/\['([^']+)','([^']+)',(-?[\d.]+),(-?[\d.]+),/g)) glow[`${m[3]},${m[4]}`] = +(lit(+m[3], +m[4]) / 255).toFixed(3)
fs.writeFileSync('src/data/glow.json', JSON.stringify(glow))
fs.writeFileSync('src/data/regions.json', JSON.stringify(list))
console.log('cities', rows.length, 'places lit', Object.keys(glow).length)
