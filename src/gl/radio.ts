import * as THREE from 'three'

export function radioSet() {
  const set = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({ color: 0x854526, roughness: 0.62 })
  const rim = new THREE.MeshStandardMaterial({ color: 0xc39a62, metalness: 0.38 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x241b1b })
  const light = new THREE.MeshBasicMaterial({ color: 0xffb656 })
  function box(x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
    m.position.set(x, y, z)
    set.add(m)
  }
  box(0, 0.076, 0, 0.25, 0.15, 0.1, wood)
  box(0, 0.077, 0.051, 0.232, 0.13, 0.005, rim)
  box(0, 0.077, 0.055, 0.225, 0.12, 0.005, dark)
  for (let i = 0; i < 16; i++) box(-0.105 + i * 0.008, 0.077, 0.06, 0.003, 0.107, 0.003, rim)
  box(0.069, 0.108, 0.06, 0.071, 0.028, 0.003, light)
  for (let i = 0; i < 9; i++) box(0.04 + i * 0.007, 0.099, 0.064, 0.001, i % 2 ? 0.006 : 0.011, 0.002, dark)
  for (const x of [0.048, 0.089]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.016, 24), rim)
    knob.rotation.x = Math.PI / 2
    knob.position.set(x, 0.052, 0.065)
    set.add(knob)
    box(x, 0.06, 0.074, 0.002, 0.012, 0.001, dark)
  }
  for (const x of [-0.065, 0.065]) box(x, 0.165, 0, 0.008, 0.03, 0.012, rim)
  box(0, 0.18, 0, 0.14, 0.009, 0.014, wood)
  set.visible = false
  return set
}
