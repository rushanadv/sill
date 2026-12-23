// Rebuilds src/data/zones.json: one city for each time zone, so the first page can open on a likely sky
// without asking anybody where they are. Run with: node scripts/zones.mjs
import { readFileSync, writeFileSync } from 'node:fs'
const cities = JSON.parse(readFileSync('src/data/cities.json', 'utf8')),
  towns = JSON.parse(readFileSync('src/data/towns.json', 'utf8'))
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/gi, '').toLowerCase()
// Browsers still report some old spellings
const now = { Calcutta: 'Kolkata', Saigon: 'Ho Chi Minh City', Ho_Chi_Minh: 'Ho Chi Minh City', Katmandu: 'Kathmandu', Rangoon: 'Yangon', Kiev: 'Kyiv', New_York: 'New York City', Dacca: 'Dhaka', Ulan_Bator: 'Ulaanbaatar', Faeroe: 'Torshavn', Costa_Rica: 'San José', Guatemala: 'Guatemala City', Kuwait: 'Kuwait City', Qatar: 'Doha', Bahrain: 'Manama', Puerto_Rico: 'San Juan', El_Salvador: 'San Salvador', Fiji: 'Suva', Mauritius: 'Port Louis', Bahia: 'Salvador', Ulaanbaatar: 'Ulan Bator', Canary: 'Las Palmas', Reunion: 'Saint-Denis', Tirane: 'Tirana', Malta: 'Valletta', Hovd: 'Khovd' }
const extra = ['Asia/Calcutta', 'Asia/Kolkata', 'Asia/Saigon', 'Asia/Ho_Chi_Minh', 'Asia/Katmandu', 'Asia/Kathmandu', 'Asia/Rangoon', 'Asia/Yangon', 'Europe/Kiev', 'Europe/Kyiv', 'America/Godthab', 'America/Nuuk', 'Atlantic/Faeroe', 'Atlantic/Faroe', 'America/Buenos_Aires', 'America/Argentina/Buenos_Aires']
const out = {},
  lost = []
for (const z of [...new Set([...Intl.supportedValuesOf('timeZone'), ...extra])].sort()) {
  if (!z.includes('/') || z.startsWith('Etc/')) continue
  const last = z.split('/').at(-1),
    want = plain(now[last] ?? last)
  const at = new Date('2026-01-15T12:00:00Z'),
    off = (Date.parse(at.toLocaleString('en-US', { timeZone: z }) + ' UTC') - at) / 3600e3
  // The same name on the other side of the world is the wrong city
  const near = (c) => Math.abs(((c[3] - off * 15 + 540) % 360) - 180) < 50
  const hit = [cities, towns].map((l) => l.filter((c) => plain(c[0]) === want && near(c)).sort((a, b) => b[4] - a[4])[0]).find(Boolean)
  if (hit) out[z] = hit.slice(0, 4)
  else lost.push(z)
}
writeFileSync('src/data/zones.json', JSON.stringify(out))
console.log(Object.keys(out).length, 'zones,', lost.length, 'without a city:', lost.join(' '))
