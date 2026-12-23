import { dotMaterial } from './dot'
import * as THREE from 'three'
import { dirFrom } from '@/lib/astro'
import type { Track } from '@/lib/satellites'
import { onGlobe } from './globe'
import { radial } from './garden'

export class Satellites {
  readonly group = new THREE.Group()
  readonly sky = new THREE.Group()
  private positions = new THREE.BufferGeometry()
  private coverage = new THREE.BufferGeometry()
  private cloud = new THREE.BufferGeometry()
  private dots: THREE.Sprite[] = []
  private targets: THREE.Vector3[] = []
  private glow = new THREE.SpriteMaterial({
    map: radial(),
    color: 0xffefc2,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  constructor() {
    this.group.add(
      new THREE.Points(this.cloud, dotMaterial(innerWidth < 800 ? 2.3 : 3.2, 0xbfe0ff)),
      new THREE.Points(this.positions, dotMaterial(6, 0xffc788)),
      new THREE.LineSegments(this.coverage, new THREE.LineBasicMaterial({ color: 0xffefb5 })),
    )
    this.sky.renderOrder = 2
    this.group.visible = false
  }
  /** `field` is every satellite above the place, drawn over the globe at its true height. See Report. */
  update(rows: Track[], field: number[] = []) {
    this.group.visible = !!(rows.length || field.length)
    const high: number[] = []
    // Navigation satellites are three globes away, behind the camera
    for (let i = 0; i < field.length; i += 7)
      if (field[i + 5] < 3000 && field[i + 6] > 2) high.push(...onGlobe(field[i + 3], field[i + 4], 1 + field[i + 5] / 6371).toArray())
    const points: number[] = [],
      lines: number[] = []
    for (const s of rows) {
      const v = onGlobe(s.lat, s.lon, 1.006)
      points.push(...v.toArray())
      if (!s.swath) continue
      const east = onGlobe(0, s.lon + 90),
        north = new THREE.Vector3().crossVectors(v, east).normalize()
      const across = east
        .multiplyScalar(Math.cos(s.bearing))
        .addScaledVector(north, -Math.sin(s.bearing))
        .multiplyScalar(s.swath / 12742)
      for (const sign of [-1, 1]) lines.push(...v.clone().addScaledVector(across, sign).toArray())
    }
    for (const [geo, values] of [
      [this.positions, points],
      [this.coverage, lines],
      [this.cloud, high],
    ] as const) {
      geo.dispose()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(values, 3))
      geo.computeBoundingSphere()
    }
    this.rows = rows.filter((s) => s.lit && s.alt > 3 && s.height < 2000 && s.id !== 25544).slice(0, 24)
    while (this.dots.length < this.rows.length) {
      const dot = new THREE.Sprite(this.glow)
      dot.scale.setScalar(6)
      this.dots.push(dot)
      this.targets.push(new THREE.Vector3())
      this.sky.add(dot)
    }
  }
  private rows: Track[] = []
  frame(cam: THREE.Camera, facing: number, dt: number, dark: boolean) {
    this.sky.visible = dark
    this.dots.forEach((dot, i) => {
      const s = this.rows[i]
      if (!s) {
        dot.visible = false
        return
      }
      const d = dirFrom(s.alt, s.az, facing),
        t = this.targets[i].set(d[0], d[1], d[2]).multiplyScalar(500).add(cam.position)
      if (!dot.visible || dot.position.distanceToSquared(t) > 90 * 90) dot.position.copy(t)
      else dot.position.lerp(t, 1 - Math.exp(-dt * 1.3))
      dot.visible = true
    })
  }
}
