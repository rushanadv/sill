export type Mode = 'aurora' | 'stars' | 'meteors' | 'rain' | 'snow' | 'clear'
export type View = 'garden' | 'window'
export type Flora = 'conifer' | 'broadleaf' | 'palm'

export interface Place {
  id: string
  name: string
  country: string
  lat: number
  lon: number
  /** 0 = flat horizon, 1 = high peaks */
  relief: number
  flora: Flora
}

export interface Conditions {
  /** unix ms this reading describes */
  time: number
  temp: number
  cloud: number // 0..1
  rain: number // mm/h
  snow: number // cm/h
  wind: number // km/h
  windDir: number
  snowDepth: number // m
  aurora: number // 0..100 % chance
  /** degrees of latitude from the place to the strongest nearby aurora, + is poleward */
  auroraOffset: number
  sunAlt: number
}

export interface RankedPlace extends Place {
  now: Conditions
  utcOffset: number
  score: Record<Mode, number>
  meteorRate: number
}

export interface ShowerNow {
  code: string
  name: string
  parent: string
  ra: number
  dec: number
  speed: number
  zhr: number
  peak: string
  daysToPeak: number
}

export interface SkyPayload {
  updated: number
  auroraFor: string | null
  kpNow: number | null
  kp: { t: number; kp: number }[]
  shower: ShowerNow | null
  places: RankedPlace[]
  best: Record<Mode, string[]>
  /** base64 Uint8, 360 x 181, row 0 = 90S */
  ovation: string | null
  weatherOk: boolean
}

export interface PlaceForecast {
  utcOffset: number
  elevation: number
  hours: Conditions[]
}
