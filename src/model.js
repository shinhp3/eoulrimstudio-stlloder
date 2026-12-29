import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh'

export const MAX_FACES = 800000
export const MAX_BYTES = 64 * 1024 * 1024
const formatError = '완전한 STL 삼각형을 읽을 수 없어요. 파일을 다시 내보내 주세요.'
function checkCount(n) {
  if (!n) throw Error(formatError)
  if (n > MAX_FACES) throw Error('삼각형이 80만 개를 넘어요. 메쉬를 단순화해 주세요.')
}

export function parseSTL(buffer) {
  if (buffer.byteLength > MAX_BYTES) throw Error('64 MB 이하의 STL 파일을 선택해 주세요.')
  const view = new DataView(buffer)
  const count = buffer.byteLength >= 84 ? view.getUint32(80, true) : 0
  if (count && 84 + 50 * count === buffer.byteLength) {
    checkCount(count)
    const p = new Float32Array(count * 9)
    for (let i = 0; i < count; i++) {
      for (let j = 0; j < 9; j++) p[9 * i + j] = view.getFloat32(96 + 50 * i + 4 * j, true)
    }
    return p
  }
  const text = new TextDecoder().decode(buffer)
  if (!/^\s*solid\b/i.test(text) || !/\bendsolid\b/i.test(text) || text.includes('\0'))
    throw Error(formatError)
  const n = (text.match(/\bfacet\b/gi) || []).length
  checkCount(n)
  const p = new Float32Array(n * 9)
  let offset = 0
  const tokens = /\b(facet|endfacet)\b|\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/gi
  let open = false,
    vertices = 0
  for (const m of text.matchAll(tokens)) {
    if (m[1]?.toLowerCase() === 'facet') {
      if (open) throw Error(formatError)
      open = true
      vertices = 0
    } else if (m[1]) {
      if (!open || vertices !== 3) throw Error(formatError)
      open = false
    } else {
      if (!open || ++vertices > 3) throw Error(formatError)
      for (let j = 2; j <= 4; j++) p[offset++] = Number(m[j])
    }
  }
  if (open || offset !== p.length) throw Error(formatError)
  return p
}

// A solid fluted ceramic master, with a foot and rolled lip.
// Radius, height, flute depth. Keep both ends capped; do not model a hollow print.
export function example() {
  const profile = [
    [0, 0, 0],
    [25, 0, 0],
    [26, 0.4, 0],
    [26.5, 1.2, 0],
    [26.5, 4, 0],
    [27, 5, 0],
    [30, 6, 0.3],
    [35, 8, 0.8],
    [39, 11, 1.35],
    [42, 15, 1.65],
    [43.2, 20, 1.8],
    [43, 26, 1.85],
    [41.5, 34, 1.85],
    [39, 43, 1.8],
    [35.5, 53, 1.7],
    [31.5, 63, 1.5],
    [27.5, 72, 1.2],
    [24, 80, 0.85],
    [21.5, 87, 0.45],
    [20, 94, 0.12],
    [19.6, 100, 0],
    [19.85, 105, 0],
    [20.5, 109, 0],
    [22, 112, 0],
    [24, 114, 0],
    [24.5, 115.5, 0],
    [24, 117, 0],
    [22.5, 118, 0],
    [20, 118, 0],
    [18, 117.5, 0],
    [16.5, 116, 0],
    [15, 114, 0],
    [13, 113, 0],
    [0, 113, 0],
  ]
  const steps = 240
  const rings = profile.map(([r, z, d]) =>
    Array.from({ length: steps }, (_, i) => {
      const a = (2 * Math.PI * i) / steps
      const radius = r + d * (Math.pow((1 + Math.cos(20 * a)) / 2, 0.65) - 0.5)
      return [radius * Math.cos(a), radius * Math.sin(a), z]
    }),
  )
  const out = []
  for (let j = 1; j < rings.length; j++)
    for (let i = 0; i < steps; i++) {
      const k = (i + 1) % steps,
        a = rings[j - 1],
        b = rings[j]
      if (j !== 1) out.push(...a[i], ...a[k], ...b[k])
      if (j !== rings.length - 1) out.push(...a[i], ...b[k], ...b[i])
    }
  return new Float32Array(out)
}

// Reconstruct shared vertices and opposite edges using compact open-address tables.
// Adjacent triangles must use their common edge in opposite directions.
export function topology(p) {
  const vertexCount = p.length / 3
  const size = 2 ** Math.ceil(Math.log2(vertexCount * 1.5))
  const table = new Uint32Array(size),
    mask = size - 1
  const bits = new Uint32Array(p.buffer, p.byteOffset, p.length)
  const ids = new Uint32Array(vertexCount)
  for (let i = 0; i < vertexCount; i++) {
    const k = i * 3
    let h = Math.imul(bits[k], 73856093) ^ Math.imul(bits[k + 1], 19349663) ^ Math.imul(bits[k + 2], 83492791)
    h = (h ^ (h >>> 16)) & mask
    while (table[h]) {
      const t = (table[h] - 1) * 3
      if (p[k] === p[t] && p[k + 1] === p[t + 1] && p[k + 2] === p[t + 2]) break
      h = (h + 1) & mask
    }
    if (!table[h]) table[h] = i + 1
    ids[i] = table[h] - 1
  }
  table.fill(0)
  const adjacent = new Int32Array(vertexCount).fill(-1)
  const next = (i) => (i % 3 === 2 ? i - 2 : i + 1)
  let badEdges = 0
  for (let i = 0; i < vertexCount; i++) {
    const a = ids[i],
      b = ids[next(i)]
    let h = (Math.imul(Math.min(a, b), 73856093) ^ Math.imul(Math.max(a, b), 19349663)) & mask
    while (table[h]) {
      const j = table[h] - 1,
        c = ids[j],
        d = ids[next(j)]
      if ((a === c && b === d) || (a === d && b === c)) {
        if (adjacent[j] !== -1 || a === c) badEdges++
        else {
          adjacent[j] = Math.floor(i / 3)
          adjacent[i] = Math.floor(j / 3)
        }
        break
      }
      h = (h + 1) & mask
    }
    if (!table[h]) table[h] = i + 1
  }
  for (const index of adjacent) if (index === -1) badEdges++
  return { adjacent, badEdges, boundaryIds: badEdges ? ids : null }
}

// Many revolved STL files encode the same seam twice with tiny trigonometric
// differences. Only consider vertices on unmatched edges. Discard the repair
// unless it closes every edge and preserves every nondegenerate triangle.
function closeSeams(p, { adjacent, boundaryIds: ids, badEdges }, span) {
  if (!badEdges || badEdges > 50000) return null
  const tolerance = Math.min(span * 1e-6, 0.0001)
  const cells = new Map(),
    remap = new Map()
  function consider(id) {
    if (remap.has(id)) return
    const x = p[id * 3],
      y = p[id * 3 + 1],
      z = p[id * 3 + 2]
    const i = Math.floor(x / tolerance),
      j = Math.floor(y / tolerance),
      k = Math.floor(z / tolerance)
    for (let u = i - 1; u <= i + 1; u++)
      for (let v = j - 1; v <= j + 1; v++)
        for (let w = k - 1; w <= k + 1; w++) {
          const near = cells.get(u + ',' + v + ',' + w)
          if (!near) continue
          for (const n of near) {
            if ((p[n * 3] - x) ** 2 + (p[n * 3 + 1] - y) ** 2 + (p[n * 3 + 2] - z) ** 2 <= tolerance ** 2) {
              remap.set(id, n)
              return
            }
          }
        }
    const key = i + ',' + j + ',' + k
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(id)
    remap.set(id, id)
  }
  for (let i = 0; i < adjacent.length; i++)
    if (adjacent[i] < 0) {
      consider(ids[i])
      consider(ids[i % 3 === 2 ? i - 2 : i + 1])
    }
  let joined = 0
  for (const [a, b] of remap) if (a !== b) joined++
  if (!joined) return null
  const copy = p.slice()
  for (let i = 0; i < ids.length; i++) {
    const target = remap.get(ids[i])
    if (target === undefined || target === ids[i]) continue
    for (let j = 0; j < 3; j++) copy[i * 3 + j] = p[target * 3 + j]
  }
  if (topology(copy).badEdges) return null
  return { copy, joined }
}

// Integrate absolute contour turns along the build axis. Flutes and many
// islands force more slowdowns than one convex perimeter of the same length.
function printFeatures(p, adjacent, normals, areas, height) {
  let turns = 0,
    overhang = 0
  // Downward contours by radial step per unit height. Preserve the slope
  // distribution so changing layer height can change the slowdown.
  const slopes = Array(501).fill(0)
  for (let i = 0; i < adjacent.length; i++) {
    const face = Math.floor(i / 3),
      other = adjacent[i]
    const a = face * 3,
      b = other * 3
    if (i === a && normals[a + 2] < -0.45 && normals[a + 2] > -0.9999) {
      const contour = areas[face] * Math.hypot(normals[a], normals[a + 1])
      overhang += contour
      const run = -normals[a + 2] / Math.hypot(normals[a], normals[a + 1])
      slopes[Math.min(500, Math.round(run * 100))] += contour
    }
    if (other <= face) continue
    const end = i % 3 === 2 ? i - 2 : i + 1
    const dz = Math.abs(p[3 * i + 2] - p[3 * end + 2])
    if (!dz) continue
    const cross = normals[a] * normals[b + 1] - normals[b] * normals[a + 1]
    const dot = normals[a] * normals[b] + normals[a + 1] * normals[b + 1]
    turns += Math.abs(Math.atan2(cross, dot)) * dz
  }
  return { turns: height ? turns / (2 * Math.PI * height) : 0, overhang, slopes }
}

export function prepare(p, allowRepair = true) {
  checkCount(p.length / 9)
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < p.length; i++) {
    if (!Number.isFinite(p[i])) throw Error('STL에 올바르지 않은 좌표가 있어요.')
    min[i % 3] = Math.min(min[i % 3], p[i])
    max[i % 3] = Math.max(max[i % 3], p[i])
  }
  const dims = max.map((n, i) => n - min[i])
  const span = Math.max(...dims)
  if (span > 100000 || span < 0.0001) throw Error('모델 크기를 확인하고 mm 단위로 저장해 주세요.')
  const origin = min.map((n, i) => n + dims[i] / 2)
  for (let i = 0; i < p.length; i++) p[i] = p[i] - origin[i % 3] || 0
  let volume = 0,
    area = 0,
    count = 0,
    horizontal = 0,
    vertical = 0
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    cross = new Vector3()
  let normals = new Float32Array(p.length / 3),
    areas = new Float64Array(p.length / 9)
  for (let i = 0; i < p.length; i += 9) {
    a.fromArray(p, i)
    b.fromArray(p, i + 3).sub(a)
    c.fromArray(p, i + 6).sub(a)
    cross.crossVectors(b, c)
    const length = cross.length()
    if (!length) continue
    volume += a.dot(cross) / 6
    area += length / 2
    horizontal += Math.abs(cross.z) / 2
    vertical += Math.hypot(cross.x, cross.y) / 2
    areas[count] = length / 2
    cross.multiplyScalar(1 / length).toArray(normals, count * 3)
    if (i !== count * 9) p.copyWithin(count * 9, i, i + 9)
    count++
  }
  checkCount(count)
  const removed = p.length / 9 - count
  p = p.subarray(0, count * 9)
  normals = normals.subarray(0, count * 3)
  areas = areas.subarray(0, count)
  if (volume < 0) {
    for (let i = 0; i < normals.length; i++) normals[i] *= -1
    for (let i = 0; i < p.length; i += 9)
      for (let j = i + 3; j < i + 6; j++) {
        const t = p[j]
        p[j] = p[j + 3]
        p[j + 3] = t
      }
  }
  const graph = topology(p)
  const { adjacent, badEdges } = graph
  if (allowRepair && badEdges) {
    const repair = closeSeams(p, graph, span)
    if (repair) {
      const fixed = prepare(repair.copy, false)
      if (!fixed.stats.badEdges && fixed.stats.count === count) {
        fixed.stats.origin = fixed.stats.origin.map((x, i) => x + origin[i])
        fixed.stats.joined = repair.joined
        fixed.stats.removed = removed
        return fixed
      }
    }
  }
  const stats = {
    dims,
    origin,
    volume: Math.abs(volume),
    area,
    horizontal,
    vertical,
    count,
    badEdges,
    removed,
  }
  Object.assign(stats, printFeatures(p, adjacent, normals, areas, dims[2]))
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(p, 3))
  const tree = new MeshBVH(geometry, { indirect: true })
  return { p, normals, areas, adjacent, stats, tree }
}
