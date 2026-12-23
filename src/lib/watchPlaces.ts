export interface WatchPlace {
  airport: string
  name: string
  lat: number
  lon: number
  runway: string
  light: string
  access: string
  source: string
  verifiedBy: string | null
  verifiedOn: string | null
}

// Draft map pins only. Never publish an entry until the owner approves both verification fields.
export const candidates: WatchPlace[] = [
  {
    airport: 'EDDF',
    name: 'Northwest observation deck',
    lat: 50.041,
    lon: 8.5257,
    runway: '07L/25R',
    light: 'Midday with the sun to the south',
    access: 'Use the airport’s signed Northwest viewpoint. Check the airport map before visiting.',
    source: 'https://www.frankfurt-airport.com/en/at-the-airport/visit-the-airport/our-viewpoints.html',
    verifiedBy: null,
    verifiedOn: null,
  },
  {
    airport: 'EHAM',
    name: 'Polderbaan spotter area',
    lat: 52.342,
    lon: 4.707,
    runway: '18R/36L',
    light: 'Afternoon, facing east',
    access: 'Public spotter area on the west side at the end of IJweg. Check local closures.',
    source: 'https://www.schiphol.nl/en/you-and-schiphol/special-places-schiphol/',
    verifiedBy: null,
    verifiedOn: null,
  },
  {
    airport: 'KDFW',
    name: 'Founders’ Plaza',
    lat: 32.9187,
    lon: -97.059,
    runway: '18R/36L',
    light: 'Afternoon, facing east',
    access: 'Use the designated observation plaza and parking. Check posted hours.',
    source: 'https://www.dfwairport.com/explore/plan/foundersplaza/',
    verifiedBy: null,
    verifiedOn: null,
  },
  {
    airport: 'KSFO',
    name: 'SkyTerrace',
    lat: 37.6175,
    lon: -122.3835,
    runway: '10L/28R',
    light: 'Late afternoon, facing east',
    access: 'Before security in Terminal 2. Limited opening days, entry screening and equipment rules apply.',
    source: 'https://www.flysfo.com/skyterrace',
    verifiedBy: null,
    verifiedOn: null,
  },
  {
    airport: 'YSSY',
    name: 'Shep’s Mound',
    lat: -33.95,
    lon: 151.18,
    runway: '16R/34L',
    light: 'Morning, facing west',
    access: 'Use the raised public platforms and designated parking. Check the airport’s current access advice.',
    source: 'https://www.sydneyairport.com.au/corporate/sustainability/supporting-our-people-and-communities/aviation-enthusiasts',
    verifiedBy: null,
    verifiedOn: null,
  },
]
export const approved = candidates.filter(
  (p) => p.verifiedBy?.trim() && p.verifiedOn && /^\d{4}-\d\d-\d\d$/.test(p.verifiedOn) && p.source.startsWith('https://'),
)
