// Intersect the chosen boundaries with the original triangles. The result is
// in model coordinates, so rear lines stay hidden when the user orbits.
export function seamSegments(model, plan) {
  const { p, adjacent, stats } = model
  const out = []
  if (!plan.pieces || plan.pieces === 1) return new Float32Array()
  if (plan.side) {
    for (let e = 0; e < adjacent.length; e++) {
      const f = Math.floor(e / 3),
        g = adjacent[e]
      if (f >= g || plan.side[f] === plan.side[g]) continue
      const a = e * 3,
        b = e % 3 === 2 ? a - 6 : a + 3
      out.push(p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2])
    }
    return new Float32Array(out)
  }
  const eps = Math.max(...stats.dims) * 1e-8
  const a = [0, 0, 0],
    b = [0, 0, 0]
  function clip(x, y) {
    if (x < 0 && y < 0) return false
    if (x < 0 || y < 0) {
      const t = x / (x - y),
        target = x < 0 ? a : b
      for (let k = 0; k < 3; k++) target[k] = a[k] + (b[k] - a[k]) * t
    }
    return true
  }
  function intersect({ equation, gate }, cap = false) {
    const [nx, ny, nz, w] = equation
    const distance = (i) => nx * p[i] + ny * p[i + 1] + nz * p[i + 2] + w
    const project = (v) => gate[0] * v[0] + gate[1] * v[1] + gate[2] * v[2]
    const d = [0, 0, 0]
    for (let i = 0; i < p.length; i += 9) {
      for (let j = 0; j < 3; j++) {
        const s = distance(i + j * 3)
        d[j] = Math.abs(s) < eps ? 0 : s
      }
      if (d[0] === 0 && d[1] === 0 && d[2] === 0) continue
      if (Math.min(d[0], d[1], d[2]) > 0 || Math.max(d[0], d[1], d[2]) < 0) continue
      // If the cut runs along an existing mesh edge, draw that edge once.
      const shared =
        d[0] === 0 && d[1] === 0 ? 0 : d[1] === 0 && d[2] === 0 ? 1 : d[2] === 0 && d[0] === 0 ? 2 : -1
      if (shared >= 0) {
        const other = adjacent[i / 3 + shared] * 9
        if (
          other >= 0 &&
          other < i &&
          (Math.abs(distance(other)) >= eps ||
            Math.abs(distance(other + 3)) >= eps ||
            Math.abs(distance(other + 6)) >= eps)
        )
          continue
      }
      let count = 0
      for (let j = 0; j < 3; j++) {
        const k = (j + 1) % 3
        if (d[j] !== 0 && d[j] * d[k] >= 0) continue
        const t = d[j] === 0 ? 0 : d[j] / (d[j] - d[k])
        const dst = count === 0 ? a : b
        for (let l = 0; l < 3; l++) dst[l] = p[i + j * 3 + l] * (1 - t) + p[i + k * 3 + l] * t
        count++
      }
      if (count !== 2) continue
      if (!cap) {
        if (plan.lower !== null && !clip(a[2] - plan.lower, b[2] - plan.lower)) continue
        if (plan.upper !== null && !clip(plan.upper - a[2], plan.upper - b[2])) continue
        if (!clip(project(a), project(b))) continue
      }
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > eps) out.push(...a, ...b)
    }
  }
  for (const plane of plan.planes) intersect(plane)
  for (const z of [plan.lower, plan.upper]) if (z !== null) intersect({ equation: [0, 0, 1, -z] }, true)
  return new Float32Array(out)
}
