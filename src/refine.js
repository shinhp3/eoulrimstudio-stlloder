import { topology } from './model.js'

// Midpoints are inserted on both sides of a shared edge. Children keep their
// parent's plane normal and exact area fractions. The ray tree and estimates
// continue to use the original triangles, including on nearly flat facets.
export function refine(model) {
  const { stats } = model
  const originalCount = stats.count
  const minLength = Math.max(...stats.dims) / 52
  const minArea = stats.area / 90000
  const limit = Math.min(800000, Math.max(originalCount + 60000, 90000))
  for (let pass = 0; pass < 9; pass++) {
    const { p, normals, areas, adjacent } = model
    const count = areas.length
    if (count >= limit) break
    const masks = new Uint8Array(count)
    let total = count
    for (let f = 0; f < count; f++) {
      for (let edge = 0; edge < 3; edge++) {
        const neighbor = adjacent[f * 3 + edge]
        if (areas[f] < minArea && (neighbor < 0 || areas[neighbor] < minArea)) continue
        const a = f * 9 + edge * 3,
          b = f * 9 + ((edge + 1) % 3) * 3
        const d = (p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2
        if (d > minLength * minLength) {
          masks[f] |= 1 << edge
          total++
        }
      }
    }
    if (total === count || total > limit) break
    const nextP = new Float32Array(total * 9)
    const nextN = new Float32Array(total * 3)
    const nextArea = new Float64Array(total)
    const v = new Float32Array(18)
    let out = 0
    function emit(f, a, b, c, weight) {
      for (let j = 0; j < 3; j++) {
        nextP[out * 9 + j] = v[a * 3 + j]
        nextP[out * 9 + j + 3] = v[b * 3 + j]
        nextP[out * 9 + j + 6] = v[c * 3 + j]
        nextN[out * 3 + j] = normals[f * 3 + j]
      }
      nextArea[out] = areas[f] * weight
      out++
    }
    for (let f = 0; f < count; f++) {
      const mask = masks[f]
      for (let j = 0; j < 9; j++) v[j] = p[9 * f + j]
      if (!mask) {
        emit(f, 0, 1, 2, 1)
        continue
      }
      for (let j = 0; j < 9; j++) v[j + 9] = (v[j] + v[(j + 3) % 9]) / 2 || 0
      if (mask === 7) {
        emit(f, 0, 3, 5, 0.25)
        emit(f, 3, 1, 4, 0.25)
        emit(f, 5, 4, 2, 0.25)
        emit(f, 3, 4, 5, 0.25)
      } else {
        // Rotate so the first edge is split and the preceding one is intact.
        const a = mask === 1 || mask === 3 ? 0 : mask === 2 || mask === 6 ? 1 : 2
        const b = (a + 1) % 3,
          c = (a + 2) % 3
        emit(f, a, a + 3, c, 0.5)
        if (mask & (1 << b)) {
          emit(f, a + 3, b, b + 3, 0.25)
          emit(f, a + 3, b + 3, c, 0.25)
        } else emit(f, a + 3, b, c, 0.5)
      }
    }
    const graph = topology(nextP)
    if (graph.badEdges && !stats.badEdges) break
    model = { ...model, p: nextP, normals: nextN, areas: nextArea, adjacent: graph.adjacent }
  }
  return model
}
