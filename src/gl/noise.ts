import * as THREE from 'three'

export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Smooth seeded value noise, roughly -1..1 */
export function makeNoise2(seed: number) {
  const r = rng(seed)
  const N = 256
  const g = new Float32Array(N * N)
  for (let i = 0; i < g.length; i++) g[i] = r() * 2 - 1
  const at = (x: number, y: number) => g[(y & 255) * N + (x & 255)]
  const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y)
    const u = f(x - xi), v = f(y - yi)
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
  }
}

/** Tileable RGBA field, four independent smooth channels in 0..1. Base lattice is 8 cells per tile. */
export function noiseTexture() {
  const S = 256
  const out = new Uint16Array(S * S * 4)
  const lat = [8, 16, 32]
  for (let ch = 0; ch < 4; ch++) {
    const r = rng(1013 * (ch + 3))
    const grids = lat.map((n) => Array.from({ length: n * n }, () => r()))
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        let v = 0, amp = 0.6, tot = 0
        for (let o = 0; o < 3; o++) {
          const n = lat[o]
          const fx = (x / S) * n, fy = (y / S) * n
          const xi = Math.floor(fx), yi = Math.floor(fy)
          let u = fx - xi, w = fy - yi
          u = u * u * u * (u * (u * 6 - 15) + 10); w = w * w * w * (w * (w * 6 - 15) + 10)
          const g = grids[o]
          const A = g[(yi % n) * n + (xi % n)], B = g[(yi % n) * n + ((xi + 1) % n)]
          const C = g[((yi + 1) % n) * n + (xi % n)], D = g[((yi + 1) % n) * n + ((xi + 1) % n)]
          v += amp * (A + (B - A) * u + (C - A) * w + (A - B - C + D) * u * w)
          tot += amp; amp *= 0.42
        }
        out[(y * S + x) * 4 + ch] = THREE.DataUtils.toHalfFloat(v / tot)
      }
  }
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat, THREE.HalfFloatType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}
