import * as THREE from 'three'

/** Small round lights with a soft edge. Plain point sprites are drawn as squares. */
export function dotMaterial(size: number, color: number) {
  const m = new THREE.PointsMaterial({ size, sizeAttenuation: false, color, transparent: true, depthWrite: false })
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n  diffuseColor.a *= smoothstep(0.5, 0.22, length(gl_PointCoord - 0.5));',
    )
  }
  return m
}
