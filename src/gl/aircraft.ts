import * as THREE from 'three'
import { dirFrom } from '@/lib/astro'
import { xy, type Plane, type Point } from '@/lib/flights'
import { radial } from './garden'

export class FlightLights {
  readonly sky = new THREE.Group()
  private planes: Plane[] = []
  private origin: Point = { lat: 0, lon: 0 }
  private elevation = 0
  private map = radial()
  private materials = [0xff3022, 0x31ff80, 0xfff9ea].map(
    (color) =>
      new THREE.SpriteMaterial({ map: this.map, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  )
  clear() {
    this.planes = []
    this.sky.visible = false
  }
  set(planes: Plane[], origin: Point, elevation: number) {
    this.origin = origin
    this.elevation = elevation
    this.planes = planes.slice(0, 100)
    while (this.sky.children.length < this.planes.length * 3)
      this.sky.add(new THREE.Sprite(this.materials[this.sky.children.length % 3]))
  }
  frame(cam: THREE.Camera, facing: number, reduced: boolean) {
    this.sky.visible = this.planes.length > 0
    if (!this.sky.visible) return
    const now = Date.now(),
      rad = Math.PI / 180
    let i = 0
    for (const p of this.planes) {
      const age = (now - p.at) / 1000
      if (age > 60) continue
      const t = reduced ? 0 : Math.max(0, Math.min(age, 23))
      const { x, y } = xy(this.origin, p),
        s = Math.sin(p.heading * rad),
        c = Math.cos(p.heading * rad)
      const east = x + (t * s * p.speed) / 1943.84,
        north = y + (t * c * p.speed) / 1943.84
      const distance = Math.hypot(east, north),
        height = (p.feet - this.elevation + ((p.rate ?? 0) * t) / 60) * 0.0003048 - (distance * distance) / 12742
      if (height <= 0 || distance > 22) continue
      for (const wing of [-1, 1, 0]) {
        const light = this.sky.children[i++]
        light.visible = wing !== 0 || reduced || (now + p.call.charCodeAt(0) * 97) % 1600 < 150
        const e = east + wing * c * 0.018,
          n = north - wing * s * 0.018
        const d = dirFrom(Math.atan2(height, Math.hypot(e, n)) / rad, Math.atan2(e, n) / rad, facing)
        light.position.set(d[0], d[1], d[2]).multiplyScalar(500).add(cam.position)
        light.scale.setScalar(Math.min(7, 34 / Math.max(1, Math.hypot(height, distance))) * (wing ? 1 : 1.4))
      }
    }
    for (; i < this.sky.children.length; i++) this.sky.children[i].visible = false
  }
}
