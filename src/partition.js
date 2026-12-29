import { DoubleSide, Ray, Vector3 } from 'three'

// This is a search over a limited family of mold layouts, not a mold builder.
// The very same planes used to score each layout are sent to both renderers.
const SAMPLES = 6144
const EXTRA_PIECE_COST = 0.005
const TAU = 2 * Math.PI
const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1]
const direction = (angle) => [Math.cos(angle), Math.sin(angle), 0]
const flip = (v) => v.map((c) => -c)
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (v) => v.map((c) => (Math.abs(c) < 1e-10 ? 0 : c))
const plane = (n, offset = 0, gate = [0, 0, 0]) => ({ equation: [...unit(n), -offset], gate: unit(gate) })

function connected({ adjacent, stats }) {
  const seen = new Uint8Array(stats.count)
  const queue = new Uint32Array(stats.count)
  seen[0] = 1
  let tail = 1
  for (let i = 0; i < tail; i++) {
    const start = queue[i] * 3
    for (let edge = start; edge < start + 3; edge++) {
      const next = adjacent[edge]
      if (next >= 0 && !seen[next]) {
        seen[next] = 1
        queue[tail++] = next
      }
    }
  }
  return tail === stats.count
}

// Stratified in cumulative area, then quasi-uniform within each triangle.
// Large, sparsely triangulated faces get their fair share of tests.
function samples({ p, areas, normals, stats }) {
  const result = []
  let face = 0,
    sum = areas[0]
  for (let i = 0; i < SAMPLES; i++) {
    const target = ((i + 0.5) * stats.area) / SAMPLES
    while (sum < target && face + 1 < areas.length) sum += areas[++face]
    const r = Math.sqrt(((i + 1) * 0.7548776662466927) % 1)
    const v = r * (((i + 1) * 0.5698402909980532) % 1)
    const pos = [],
      normal = []
    for (let j = 0; j < 3; j++) {
      const k = face * 9 + j
      pos.push(p[k] * (1 - r) + p[k + 3] * (r - v) + p[k + 6] * v)
      normal.push(normals[face * 3 + j])
    }
    result.push({ pos, normal, face })
  }
  return result
}

// One straight travel test per sample and distinct direction. Do not charge
// a piece for a coplanar wall that slides clear of the rest of the model.
function travelTests(model, points) {
  const cache = new Map()
  const eps = Math.max(...model.stats.dims) * 1e-6
  const ray = new Ray(),
    n = new Vector3()
  return (vector) => {
    const key = vector.map((x) => Math.round(x * 1e7)).join(',')
    if (cache.has(key)) return cache.get(key)
    ray.direction.fromArray(unit(vector)).normalize()
    const blocked = new Uint8Array(points.length)
    for (let i = 0; i < points.length; i++) {
      const { pos, normal } = points[i]
      if (dot(normal, vector) < -1e-6) {
        blocked[i] = 1
        continue
      }
      n.fromArray(normal)
      ray.origin.fromArray(pos).addScaledVector(n, eps)
      if (model.tree.raycastFirst(ray, DoubleSide, eps)) blocked[i] = 1
    }
    cache.set(key, blocked)
    return blocked
  }
}

// For one piece there must be a usable, planar, exposed end. Treat masters
// dominated by parallel walls conservatively and try a split instead.
function openEnd(model, points, test) {
  for (const axis of [Z, X, Y])
    for (const sign of [1, -1]) {
      const d = axis.map((c) => c * sign)
      const pass = test(d),
        height = dot(axis, model.stats.dims)
      const eps = height * 1e-6
      let base = 0,
        parallel = 0,
        miss = 0
      for (let i = 0; i < points.length; i++) {
        const { pos, normal } = points[i]
        const angle = dot(d, normal)
        if (dot(d, pos) <= -height / 2 + eps && angle < -0.99999) base++
        else {
          if (Math.abs(angle) < 0.0087) parallel++
          miss += pass[i]
        }
      }
      if (base >= points.length * 0.012 && miss === 0 && parallel < (points.length - base) * 0.3) return true
    }
  return false
}

// Fit one separating plane to two opposite straight travel directions.
// Prefer a centered seam if sliding it over a flat region gives the same fit.
function pair(points, test, dir) {
  const positive = test(dir),
    negative = test(flip(dir))
  const coords = new Float64Array(points.length)
  const bins = new Int32Array(256)
  let width = 0,
    bad = 0
  for (let i = 0; i < points.length; i++) {
    coords[i] = dot(dir, points[i].pos)
    width = Math.max(width, Math.abs(coords[i]))
    bad += positive[i]
  }
  if (!width) return null
  for (let i = 0; i < points.length; i++) {
    const index = Math.max(0, Math.min(255, Math.floor(128 + (coords[i] * 128) / width)))
    bins[index] += negative[i] - positive[i]
  }
  let distance = 0,
    loss = Infinity
  for (let bin = 1; bin < 256; bin++) {
    bad += bins[bin - 1]
    const d = (bin - 128) / 128
    if (Math.abs(d) > 0.94) continue
    const cost = bad + Math.abs(d) * 2
    if (cost < loss) {
      loss = cost
      distance = d * width
    }
  }
  const errors = new Uint8Array(points.length)
  for (let i = 0; i < points.length; i++) errors[i] = coords[i] < distance ? negative[i] : positive[i]
  return { sides: 2, planes: [plane(dir, distance)], errors }
}

// On a hollow vessel a horizontal plane would slice through both walls.
// Instead, let a core follow the cavity to its mouth. Accept the contour
// only if each of the two assigned surfaces is one connected patch.
function contour(model, points, test, axis, reverse = false) {
  const { stats, normals, p, adjacent } = model
  const d = [X, Y, Z][axis],
    plus = test(d),
    minus = test(flip(d))
  let misses = 0
  for (let i = 0; i < points.length; i++) if (plus[i] && minus[i] && ++misses > 6) return null
  const side = new Uint8Array(stats.count)
  let widestEnd = 0
  const u = (axis + 1) % 3,
    v = (axis + 2) % 3
  for (const { pos } of points) widestEnd += pos[axis] * (pos[u] ** 2 + pos[v] ** 2)
  for (let i = 0; i < side.length; i++) {
    const dotAxis = normals[i * 3 + axis]
    if (Math.abs(dotAxis) > 1e-6) side[i] = Number(dotAxis > 0)
    else {
      const k = i * 9
      const inward =
        (p[k + u] + p[k + u + 3] + p[k + u + 6]) * normals[i * 3 + u] +
          (p[k + v] + p[k + v + 3] + p[k + v + 6]) * normals[i * 3 + v] <
        0
      side[i] = Number(inward === (widestEnd >= 0 !== reverse))
    }
  }
  misses = 0
  for (let i = 0; i < points.length; i++) {
    if (side[points[i].face] ? plus[i] : minus[i]) misses++
  }
  const alternate = () => (reverse ? null : contour(model, points, test, axis, true))
  if (misses > 6) return alternate()
  const queue = new Uint32Array(stats.count),
    seen = new Uint8Array(stats.count)
  let groups = 0
  for (let i = 0; i < side.length; i++) {
    if (seen[i]) continue
    if (++groups > 2) return alternate()
    seen[i] = 1
    queue[0] = i
    let tail = 1
    for (let j = 0; j < tail; j++) {
      const k = queue[j] * 3
      for (let e = k; e < k + 3; e++) {
        const neighbor = adjacent[e]
        if (neighbor >= 0 && !seen[neighbor] && side[neighbor] === side[i]) {
          queue[tail++] = neighbor
          seen[neighbor] = 1
        }
      }
    }
  }
  return groups === 2 ? { pieces: 2, planes: [], lower: null, upper: null, side, approximate: false } : null
}

// Three or more side pieces meet around the build axis. A half-plane ends
// at the centerline, so a three-way join renders three rays, never six.
function sectors(points, test, count, phase) {
  const planes = [],
    directions = [],
    trials = []
  for (let k = 0; k < count; k++) {
    const angle = phase + (k * TAU) / count
    const end = angle + Math.PI / count
    directions.push(direction(angle))
    trials.push(test(directions[k]))
    planes.push(plane(direction(end + Math.PI / 2), 0, direction(end)))
  }
  const errors = new Uint8Array(points.length)
  for (let i = 0; i < points.length; i++) {
    let best = -Infinity,
      side = 0
    for (let k = 0; k < count; k++) {
      const score = dot(directions[k], points[i].pos)
      if (score > best) {
        best = score
        side = k
      }
    }
    errors[i] = trials[side][i]
  }
  return { sides: count, planes, errors }
}

// Fit optional top and bottom pieces. Choose non-overlapping horizontal
// boundaries using cumulative costs. Each piece must have real surface area.
function caps(layout, points, down, up, consider) {
  const count = points.length
  const lower = new Int32Array(count + 1),
    upper = new Int32Array(count + 1)
  for (let j = 0; j < count; j++) {
    lower[j + 1] = lower[j] + layout.errors[j] - down[j]
    const i = count - j - 1
    upper[i] = upper[i + 1] + layout.errors[i] - up[i]
  }
  const margin = Math.ceil(count * 0.008)
  let bottom = -1,
    top = -1,
    lo = -1,
    hi = -1,
    bestGain = 0
  const level = (i) => (points[i - 1].pos[2] + points[i].pos[2]) / 2
  const valid = (i) => points[i - 1].pos[2] < points[i].pos[2] - 1e-9
  for (let j = margin; j < count - margin; j++) {
    if (!valid(j)) continue
    if (upper[j] > 0 && (top < 0 || upper[j] > upper[top])) top = j
    if (bottom >= 0 && j - bottom > count * 0.12 && lower[bottom] + upper[j] > bestGain) {
      bestGain = lower[bottom] + upper[j]
      lo = bottom
      hi = j
    }
    if (lower[j] > 0 && (bottom < 0 || lower[j] > lower[bottom])) bottom = j
  }
  if (bottom >= 0) consider(layout, level(bottom), null)
  if (top >= 0) consider(layout, null, level(top))
  if (lo >= 0 && hi >= 0) consider(layout, level(lo), level(hi))
}

export function estimateMold(model) {
  if (model.stats.sheetNormal) {
    return { pieces: 1, planes: [], lower: null, upper: null, flat: true }
  }
  // The layout search tests travel from the actual surface. It works
  // independently of the volume and filling assumptions used for pricing.
  const plan = layoutForSurface(model)
  plan.multiple = !connected(model)
  return plan
}

function layoutForSurface(model) {
  const { stats } = model
  const points = samples(model).sort((a, b) => a.pos[2] - b.pos[2])
  const test = travelTests(model, points)
  if (openEnd(model, points, test))
    return { pieces: 1, planes: [], lower: null, upper: null, approximate: false }
  const up = test(Z),
    down = test(flip(Z))
  let best,
    score = Infinity
  function consider(layout, lower = null, upper = null) {
    const pieces = layout.sides + Number(lower !== null) + Number(upper !== null)
    const extra = (pieces - 2) * EXTRA_PIECE_COST
    if (extra >= score) return
    let misses = 0
    for (let i = 0; i < points.length; i++) {
      const z = points[i].pos[2]
      misses += lower !== null && z < lower ? down[i] : upper !== null && z > upper ? up[i] : layout.errors[i]
    }
    const loss = misses / points.length
    if (loss + extra < score) {
      best = { pieces, planes: layout.planes, lower, upper, approximate: loss > 0.012 }
      score = loss + extra
    }
  }
  const candidates = []
  for (const dir of [
    X,
    Y,
    Z,
    ...[45, 135, 15, 30, 60, 75, 105, 120, 150, 165].map((a) => direction((a * Math.PI) / 180)),
  ]) {
    const layout = pair(points, test, dir)
    if (!layout) continue
    consider(layout)
    if (score === 0) {
      const axis = [X, Y, Z].indexOf(dir)
      if (axis >= 0 && Math.abs(layout.planes[0].equation[3]) > stats.dims[axis] * 0.01)
        return contour(model, points, test, axis) ?? best
      return best
    }
    if (dir !== Z) candidates.push(layout)
  }
  if (score > 0.001)
    for (const axis of [2, 0, 1]) {
      const curved = contour(model, points, test, axis)
      if (curved) return curved
    }
  for (const layout of candidates) caps(layout, points, down, up, consider)
  for (let sides = 3; sides <= 6 && (sides - 2) * EXTRA_PIECE_COST < score; sides++) {
    for (let j = 0; j < 8; j++) {
      const layout = sectors(points, test, sides, (TAU * j) / (8 * sides))
      consider(layout)
      if ((sides - 1) * EXTRA_PIECE_COST < score) caps(layout, points, down, up, consider)
    }
  }
  return best
}
