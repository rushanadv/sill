import { secureUrl } from './windowCamera'
export type Station = {
  id: string
  name: string
  url: string
  site: string
  language: string
  tags: string[]
  hls: boolean
  checked: number
}
export type RadioCity = {
  id: string
  name: string
  code: string
  lat: number
  lon: number
  count: number
  languages: number
  score: number
  checked: number
}
export type RadioFeed = { updated: number; cities: RadioCity[] }
export type Headline = { outlet: string; date: number; title: string; link: string }
export function stationUrl(url: string) {
  if (typeof url !== 'string' || url.length > 2000) return false
  try {
    const u = new URL(url)
    if (
      !secureUrl('https://' + u.hostname) ||
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      /\.(local|internal|localhost|test|invalid)$/.test(u.hostname)
    )
      return false
    return true
  } catch {
    return false
  }
}
const local: Record<string, string> = {
  US: 'english',
  CA: 'english|french',
  GB: 'english',
  AU: 'english',
  NZ: 'english',
  DE: 'german',
  FR: 'french',
  IN: 'hindi|tamil|marathi|telugu|bengali|kannada|malayalam|punjabi',
  ES: 'spanish|catalan',
  IT: 'italian',
  AR: 'spanish',
  CL: 'spanish',
  MX: 'spanish',
  CO: 'spanish',
  PE: 'spanish',
  BR: 'portuguese',
  PT: 'portuguese',
  JP: 'japanese',
  ZA: 'afrikaans|zulu|xhosa|english',
  KE: 'swahili|english',
  NG: 'yoruba|hausa|igbo|english',
  EG: 'arabic',
  TR: 'turkish',
  NL: 'dutch',
  PL: 'polish',
  ID: 'indonesian',
  PH: 'filipino|tagalog',
  CN: 'chinese|mandarin',
  KR: 'korean',
  RU: 'russian',
}
export function scoreCity(code: string, stations: Station[]) {
  const languages = new Set(stations.flatMap((s) => s.language.split(',')).filter(Boolean))
  const tags = new Set(stations.flatMap((s) => s.tags))
  const native = local[code]?.split('|')
  const share = native
    ? stations.filter((s) => s.language.split(',').some((l) => native.includes(l))).length / Math.max(1, stations.length)
    : 0
  return {
    languages: languages.size,
    score: Math.log2(1 + stations.length) * 3 + Math.log2(1 + tags.size) + share * 3 + Math.min(5, languages.size) * 0.4,
  }
}
export function deduplicate(list: Station[]) {
  const seen = new Set<string>()
  return list.filter((s) => {
    const key = s.name
      .toLowerCase()
      .replace(/\s*[(\[]?\d+\s*k(?:bps)?(?:\s*(?:mp3|aac\+?))?[)\]]?$/i, '')
      .replace(/[^\p{L}\p{N}]/gu, '')
    if (!key || seen.has(key) || seen.has(s.url)) return false
    seen.add(key)
    seen.add(s.url)
    return true
  })
}
