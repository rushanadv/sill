import type { Cam } from './live/types'
export const fresh = (c: Cam, now: number) => !!c.taken && c.taken <= now && now - c.taken < 10800000
export function secureUrl(value: string) {
  try {
    const u = new URL(value)
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && u.hostname.includes('.') && !/^[\d.]+$/.test(u.hostname)
  } catch {
    return false
  }
}
export function allowed(c: Cam) {
  if (!secureUrl(c.img) || !secureUrl(c.link)) return false
  const h = new URL(c.img).hostname
  return (
    (c.id.startsWith('ca-') && h === 'cwwp2.dot.ca.gov') ||
    (c.id.startsWith('wa-') && h === 'images.wsdot.wa.gov') ||
    (c.kind === 'river' && h === 'usgs-nims-images.s3.amazonaws.com') ||
    (c.kind === 'sea' && h === 'www.ndbc.noaa.gov')
  )
}
export const priority = (c: Cam) => ({ allsky: 0, nature: 0, sea: 1, river: 1, road: 2, web: 3 })[c.kind]
export const credit = (c: Cam) => (c.id.startsWith('wa-') ? 'Camera image provided by WSDOT' : c.credit)
