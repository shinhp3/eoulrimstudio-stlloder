import { Vector3 } from 'three'

const next = (i) => (i % 3 === 2 ? i - 2 : i + 1)

// A collapsed face can leave one side of a seam as A-C and the other as
// C-B, B-A. Split the triangle with the long edge at B. Both triangles
// remain on the original surface. Never bridge a gap with nonzero area.
export function splitJunctions(p, { adjacent, boundaryIds: ids, badEdges }, limit) {
  if (badEdges < 3 || badEdges > 50000 || !limit) return null
  const edges = new Map()
  for (let e = 0; e < adjacent.length; e++) {
    if (adjacent[e] >= 0) continue
    const from = ids[e]
    edges.set(from, edges.has(from) ? -1 : e)
  }
  const splits = new Map()
  const a = new Vector3(),
    ab = new Vector3(),
    ac = new Vector3(),
    cross = new Vector3()
  for (const [from, e] of edges) {
    if (e < 0) continue
    const second = edges.get(ids[next(e)])
    if (!(second >= 0)) continue
    const third = edges.get(ids[next(second)])
    if (!(third >= 0) || ids[next(third)] !== from) continue
    a.fromArray(p, e * 3)
    ab.fromArray(p, next(e) * 3).sub(a)
    ac.fromArray(p, third * 3).sub(a)
    const projection = ab.dot(ac)
    if (projection <= 0 || projection >= ab.lengthSq() || cross.crossVectors(ab, ac).lengthSq() !== 0)
      continue
    const face = Math.floor(e / 3)
    if (!splits.has(face)) splits.set(face, [e, third])
    if (splits.size >= limit) break
  }
  if (!splits.size) return null
  const copy = new Float32Array(p.length + splits.size * 9)
  copy.set(p)
  let extra = p.length
  for (const [face, [e, mid]] of splits) {
    const end = next(e),
      tip = next(end)
    let offset = face * 9
    for (const v of [e, mid, tip]) {
      copy.set(p.subarray(v * 3, v * 3 + 3), offset)
      offset += 3
    }
    for (const v of [mid, end, tip]) {
      copy.set(p.subarray(v * 3, v * 3 + 3), extra)
      extra += 3
    }
  }
  return { copy, splits: splits.size }
}

// Propagate an orientation across shared edges. A contradiction means
// this mesh cannot be oriented consistently, so keep the original faces.
export function orientFaces(p, { adjacent, reversed }) {
  if (!reversed) return null
  const count = p.length / 9
  const signs = new Int8Array(count)
  const queue = new Uint32Array(count)
  const copy = p.slice()
  let flipped = 0
  for (let start = 0; start < count; start++) {
    if (signs[start]) continue
    signs[start] = 1
    queue[0] = start
    let size = 1,
      balance = 0
    for (let j = 0; j < size; j++) {
      const face = queue[j]
      balance += signs[face]
      for (let e = 3 * face; e < 3 * face + 3; e++) {
        const other = adjacent[e]
        if (other < 0) continue
        const sign = reversed[e] ? -signs[face] : signs[face]
        if (signs[other] === sign) continue
        if (signs[other]) return null
        signs[other] = sign
        queue[size++] = other
      }
    }
    // Preserve the majority orientation of each connected patch.
    for (let j = 0; j < size; j++) {
      const face = queue[j]
      if (signs[face] === (balance < 0 ? -1 : 1)) continue
      const i = 9 * face
      copy.set(p.subarray(i + 6, i + 9), i + 3)
      copy.set(p.subarray(i + 3, i + 6), i + 6)
      flipped++
    }
  }
  return flipped ? { copy, flipped } : null
}

// Integrate small missing patches for pricing only. The triangle fan is
// never added to the preview, ray tests or seam geometry. Reject ambiguous
// boundaries and large openings rather than closing a cup across its mouth.
export function patchEstimate(p, graph, stats) {
  const { adjacent, boundaryIds: ids, badEdges, reversed, nonManifold } = graph
  if (!badEdges || reversed || nonManifold || badEdges > 50000) return null
  const edges = new Map()
  for (let e = 0; e < adjacent.length; e++) {
    if (adjacent[e] >= 0) continue
    const from = ids[e]
    if (edges.has(from)) return null
    edges.set(from, ids[next(e)])
  }
  const center = new Vector3(),
    a = new Vector3(),
    b = new Vector3(),
    cross = new Vector3()
  let { volume, horizontal, vertical } = stats
  let added = 0
  for (const start of edges.keys()) {
    const loop = []
    let current = start
    center.set(0, 0, 0)
    do {
      loop.push(current)
      center.add(a.fromArray(p, current * 3))
      const end = edges.get(current)
      if (end === undefined) return null
      edges.delete(current)
      current = end
    } while (current !== start)
    if (loop.length < 3) return null
    center.multiplyScalar(1 / loop.length)
    for (let j = 0; j < loop.length; j++) {
      a.fromArray(p, loop[j] * 3).sub(center)
      b.fromArray(p, loop[(j + 1) % loop.length] * 3).sub(center)
      cross.crossVectors(b, a)
      added += cross.length() / 2
      if (added > stats.area * 0.02) return null
      volume += center.dot(cross) / 6
      horizontal += Math.abs(cross.z) / 2
      vertical += Math.hypot(cross.x, cross.y) / 2
    }
  }
  const [x, y, z] = stats.dims
  if (volume <= 0 || volume > x * y * z * 1.000001) return null
  return { volume, horizontal, vertical }
}
