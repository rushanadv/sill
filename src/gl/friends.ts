import * as THREE from 'three'
import type { Person } from '@/lib/together/protocol'
import { timeNow } from '@/lib/clock'
/** Each person's place, counted from the middle outwards. */
const PLACE = [-0.5, 0.5, -1.5, 1.5, -2.5, 2.5, -3.5, 3.5]
export type Hang = (place: number) => { at: THREE.Vector3; size: number }
/** Outside, along the string of bulbs. */
export const alongBulbs: Hang = (p) => ({ at: strand(p * 0.76), size: 1 })
const DROP = [0.34, 0.52, 0.56, 0.3, 0.32, 0.5, 0.54, 0.34]
function strand(x: number) {
  const t = (x + 7.4) / 16
  return new THREE.Vector3(x, 4.3 + 0.2 * t - 1.35 * 4 * t * (1 - t), -8.6 - t)
}
/** How bright a lantern is, some time after it was tapped. */
export const glowAt = (since: number) => (since < 0 ? 1 : Math.exp(-since / 1700) * Math.min(1, since / 160 + 0.3))
interface Hung {
  all: THREE.Group
  body: THREE.Group
  paper: THREE.MeshBasicMaterial
  halo: THREE.Sprite
  person: Person | null
  shown: number
  light: number
}
export class Friends {
  group = new THREE.Group()
  private hung: Hung[]
  constructor(
    glow: THREE.Texture,
    private hang: Hang,
  ) {
    const iron = new THREE.MeshStandardMaterial({ color: 0x1c1a19, roughness: 0.6 })
    const paper = new THREE.SphereGeometry(0.115, 20, 14),
      ring = new THREE.CylinderGeometry(0.05, 0.05, 0.018, 16),
      rib = new THREE.TorusGeometry(1, 0.0035, 5, 28)
    this.hung = PLACE.map((_, i) => {
      const all = new THREE.Group(),
        body = new THREE.Group(),
        drop = DROP[i]
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, drop, 5), iron)
      cord.position.y = -drop / 2
      const m = new THREE.MeshBasicMaterial({ color: 0xffffff })
      const shade = new THREE.Mesh(paper, m)
      shade.scale.y = 1.18
      shade.position.y = -drop - 0.13
      body.add(cord, shade)
      for (const y of [0.13, -0.13]) {
        const r = new THREE.Mesh(ring, iron)
        r.position.y = shade.position.y + y
        body.add(r)
      }
      for (const y of [-0.075, -0.025, 0.025, 0.075]) {
        const r = new THREE.Mesh(rib, iron)
        r.rotation.x = Math.PI / 2
        r.position.y = shade.position.y + y
        r.scale.setScalar(Math.sqrt(1 - (y / 0.136) ** 2) * 0.117)
        body.add(r)
      }
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffa050 }),
      )
      halo.position.y = shade.position.y
      body.add(halo)
      all.add(body)
      all.visible = false
      this.group.add(all)
      return { all, body, paper: m, halo, person: null, shown: 0, light: 0 }
    })
  }
  set(people: Person[]) {
    this.hung.forEach((h, i) => (h.person = people.find((p) => p.seat === i) ?? null))
  }
  frame(dt: number, time: number, breeze: number, still: boolean) {
    const now = timeNow()
    this.hung.forEach((h, i) => {
      const p = h.person
      h.shown += ((p ? 1 : 0) - h.shown) * (still ? 1 : 1 - Math.exp(-dt * 2.4))
      h.all.visible = h.shown > 0.01
      if (!h.all.visible) return
      const place = this.hang(PLACE[i])
      h.all.position.copy(place.at)
      h.all.scale.setScalar(place.size)
      const lift = p?.lit ? glowAt(now - p.lit) : 0,
        want = p ? (p.here ? 0.2 : 0.05) + lift * 1.3 : 0
      h.light += (want - h.light) * (1 - Math.exp(-dt * 9))
      const flick = still ? 1 : 1 + 0.05 * Math.sin(time * 6.3 + i * 2.1) * Math.sin(time * 2.7 + i)
      h.paper.color.setRGB(3.9, 1.5, 0.42).multiplyScalar(h.light * flick + 0.01)
      ;(h.halo.material as THREE.SpriteMaterial).opacity = Math.min(1, h.light * 1.3 * flick)
      h.halo.scale.setScalar(0.75 + h.light * 0.9)
      h.body.scale.setScalar(h.shown)
      if (!still) h.body.rotation.z = Math.sin(time * 0.8 + i * 1.7) * (0.025 + breeze * 0.09)
    })
  }
  /** Is this point of the screen on the lantern in that seat? */
  hit(seat: number, x: number, y: number, cam: THREE.Camera, w: number, h: number) {
    const l = this.hung[seat]
    if (!l?.all.visible) return false
    const p = l.halo.getWorldPosition(new THREE.Vector3()).project(cam)
    return p.z < 1 && Math.hypot(((p.x - x) * w) / 2, ((p.y - y) * h) / 2) < 30
  }
}
