import type { Orbit } from '@/lib/station'
import type { Conditions, RankedPlace } from '@/lib/types'
export type Lens = 'sky' | 'weather' | 'internet' | 'electricity' | 'air' | 'radio' | 'flights'

export interface Frame { t: number; url: string }
export interface Cam { id: string; name: string; lat: number; lon: number; kind: 'road' | 'allsky' | 'sea' | 'web' | 'nature' | 'river'; credit: string; link: string; img: string; km?: number; taken?: number | null; frames?: Frame[] }

export interface WeatherPayload {
  updated: number
  /** radar frame times, unix seconds, oldest first */
  frames: number[]
  radarOk: boolean
  raining: number
  places: (RankedPlace & { radar: number[] | null; moving: number; cam: number | null })[]
  best: { rain: string[]; snow: string[] }
}

export type Source = 'bgp' | 'ping-slash24' | 'gtr-norm' | 'merit-nt' | 'atlas' | 'ris'
export interface Signal { s: Source; now: number; usual: number; ratio: number; noise: number; down: boolean; age: number }
export interface Country { code: string; name: string; lat: number; lon: number; drop: number; score: number; agree: number; of: number; since: number | null; trend: 'falling' | 'steady' | 'recovering'; signals: Signal[]; h: (number | null)[] }
export interface InternetPayload { updated: number; partial: boolean; sources: Source[]; missing: Source[]; times: number[]; countries: Country[]; best: string[]; below: number }
export interface InternetDetail { code: string; times: number[]; series: { s: Source; v: (number | null)[]; usual: (number | null)[] }[]; regions: { below: number; of: number; names: string[] } | null; atlas: { up: number; lost: number } | null }

export interface SpacePayload { updated: number; wind: { speed: number | null; bz: number | null } | null; power: { north: number; south: number } | null; storm: { level: number; kind: 'watch' | 'warning'; t: number } | null; iss: Orbit | null }
export interface Measured { name: string; km: number; t: number; temp: number; wind: number | null; sky: string | null; cover: string | null }

export const FUELS = ['bio', 'hydro', 'nuclear', 'solar', 'wind', 'gas', 'coal', 'other'] as const
export type Fuel = (typeof FUELS)[number]
export interface Grid { code: string; name: string; lat: number; lon: number; ci: number | null; low: number; change: number; age: number; ok: boolean; why: string | null; cover: number | null; unit: 'MW' | '%'; h: (number | null)[]; mix: (number[] | null)[]; credit: string; link: string }
export interface PowerPayload { updated: number; partial: boolean; waiting: number; times: number[]; grids: Grid[]; best: { clean: string[]; moving: string[] } }

export interface AirCity { id: string; name: string; cc: string; country: string; lat: number; lon: number; n: number; now: number; avg: number; change: number; agree: number; score: number; h: (number | null)[] | null; src: string[] }
/** lat, lon, now, 24 hour mean, hourly history or 0 */
export type AirDot = [number, number, number, number, (number | null)[] | 0]
export interface AirPayload { updated: number; partial: boolean; stations: number; times: number[]; cities: AirCity[]; dots: AirDot[]; best: { change: string[]; india: string[] }; missing: string[] }
export interface AirStation { id: string; name: string; src: string; km: number; now: number; avg: number; t: number }
export interface AirDetail { stations: AirStation[]; times: number[]; measured: (number | null)[]; measuredN: number; model: (number | null)[] | null }
export type { Conditions }
