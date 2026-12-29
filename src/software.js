import { Matrix4, Matrix3 } from 'three'

// Orthographic fallback for devices where WebGL 2 is disabled. Reuse the same
// camera, picking, vertex colors and section plane. A depth buffer keeps the
// rear surfaces of concave parts from covering nearer triangles.
export function softwareRenderer(canvas) {
  const context = canvas.getContext('2d')
  const transform = new Matrix4(),
    view = new Matrix4(),
    normal = new Matrix3()
  let pixels, depth
  const colors = [
    [232, 221, 202],
    [255, 186, 74],
    [252, 98, 72],
    [172, 184, 179],
  ]
  function setSize(w, h) {
    // Keep work and memory bounded on high DPI and large displays.
    const scale = Math.min(1.25, Math.sqrt(1050000 / (w * h)))
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    canvas.style.width = w + 'px'
    canvas.style.height = h + 'px'
    pixels = context.createImageData(canvas.width, canvas.height)
    depth = new Float32Array(canvas.width * canvas.height)
  }
  function render(scene, camera) {
    const mesh = scene.children.at(-1)
    const { width, height } = canvas
    if (!pixels || !mesh) return
    scene.updateMatrixWorld()
    camera.updateMatrixWorld()
    view.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld)
    const m = transform.multiplyMatrices(camera.projectionMatrix, view).elements
    const nm = normal.setFromMatrix4(camera.matrixWorldInverse).elements
    const { position, flag, normal: n } = mesh.geometry.attributes
    const p = position.array,
      ns = n.array,
      flags = flag.array
    const { heat, cut } = mesh.material.uniforms,
      plane = cut.value
    const buffer = pixels.data
    buffer.fill(0)
    depth.fill(Infinity)
    const x = [0, 0, 0],
      y = [0, 0, 0],
      z = [0, 0, 0],
      s = [0, 0, 0],
      d = [0, 0, 0]
    for (let i = 0; i < p.length; i += 9) {
      for (let j = 0; j < 3; j++) {
        const k = i + 3 * j,
          u = p[k],
          v = p[k + 1],
          w = p[k + 2]
        x[j] = ((m[0] * u + m[4] * v + m[8] * w + m[12] + 1) * width) / 2
        y[j] = ((1 - m[1] * u - m[5] * v - m[9] * w - m[13]) * height) / 2
        z[j] = m[2] * u + m[6] * v + m[10] * w + m[14]
        d[j] = plane.x * u + plane.y * v + plane.z * w + plane.w
      }
      if (d[0] < 0 && d[1] < 0 && d[2] < 0) continue
      const minX = Math.max(0, Math.floor(Math.min(x[0], x[1], x[2])))
      const maxX = Math.min(width - 1, Math.ceil(Math.max(x[0], x[1], x[2])))
      const minY = Math.max(0, Math.floor(Math.min(y[0], y[1], y[2])))
      const maxY = Math.min(height - 1, Math.ceil(Math.max(y[0], y[1], y[2])))
      if (minX > maxX || minY > maxY) continue
      const ux = x[1] - x[0],
        uy = y[1] - y[0],
        vx = x[2] - x[0],
        vy = y[2] - y[0]
      const det = ux * vy - uy * vx
      if (!det) continue
      const front = det < 0 ? 1 : -1
      for (let j = 0; j < 3; j++) {
        const k = i + 3 * j,
          u = ns[k],
          v = ns[k + 1],
          w = ns[k + 2]
        const nx = (nm[0] * u + nm[3] * v + nm[6] * w) * front
        const ny = (nm[1] * u + nm[4] * v + nm[7] * w) * front
        const nz = (nm[2] * u + nm[5] * v + nm[8] * w) * front
        s[j] =
          (0.81 - 0.15 * nx + 0.23 * ny + 0.14 * nz + 0.1 * (1 - Math.abs(nz)) ** 3) *
          (front === 1 ? 1 : 0.74)
      }
      const rgb = colors[heat.value ? flags[i / 3] : 0]
      const inv = 1 / det
      for (let py = minY; py <= maxY; py++) {
        const dy = py + 0.5 - y[0]
        for (let px = minX; px <= maxX; px++) {
          const dx = px + 0.5 - x[0]
          const b = (vy * dx - vx * dy) * inv
          if (b < 0 || b > 1) continue
          const c = (ux * dy - uy * dx) * inv,
            a = 1 - b - c
          if (a < 0 || c < 0 || a * d[0] + b * d[1] + c * d[2] < 0) continue
          const offset = py * width + px
          const dist = a * z[0] + b * z[1] + c * z[2]
          if (dist >= depth[offset]) continue
          depth[offset] = dist
          const intensity = a * s[0] + b * s[1] + c * s[2],
            k = offset * 4
          buffer[k] = intensity * rgb[0]
          buffer[k + 1] = intensity * rgb[1]
          buffer[k + 2] = intensity * rgb[2]
          buffer[k + 3] = 255
        }
      }
    }
    context.putImageData(pixels, 0, 0)
  }
  return { domElement: canvas, setSize, render }
}
