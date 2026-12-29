import { DoubleSide, Ray, Vector3 } from 'three'

// Inspect the exact clicked position; a colored triangle uses a sample
// whereas a nearby point on that triangle may lie across an occlusion edge.
export function probe(model, { axis, sign, split, draft, omitBase }, face, point) {
  const { tree, normals, stats, p } = model
  const normal = new Vector3().fromArray(normals, face * 3)
  const dir = new Vector3().setComponent(axis, sign)
  const epsilon = Math.max(...stats.dims) * 0.000001
  const near = -stats.dims[axis] / 2 + epsilon
  const base = !split && omitBase && [0, 3, 6].every((d) => p[face * 9 + d + axis] * sign <= near)
  const dot = normal.dot(dir)
  const angle = (Math.asin(Math.min(1, Math.max(-1, split ? Math.abs(dot) : dot))) * 180) / Math.PI
  const height = point[2] + stats.dims[2] / 2
  if (base) return { kind: 'base', height }
  if (!split && dot < -1e-6) return { kind: 'reverse', angle, height }
  if (split && dot < 0) dir.negate()
  const ray = new Ray(new Vector3().fromArray(point).addScaledVector(normal, epsilon), dir)
  const first = tree.raycastFirst(ray, DoubleSide, epsilon)
  if (first) {
    const opposite = split && Math.abs(dot) <= 1e-6
    if (opposite) ray.direction.negate()
    const second = opposite ? tree.raycastFirst(ray, DoubleSide, epsilon) : first
    if (second) return { kind: 'blocked', angle, height, distance: Math.min(first.distance, second.distance) }
  }
  return { kind: Math.abs(angle) < draft ? 'shallow' : 'clear', angle, height }
}

// dir points from the stationary master towards the departing plaster.
// 0 clear, 1 shallow draft, 2 undercut, 3 intentionally exposed base.
export function analyze(
  model,
  { axis = 2, sign = 1, split = false, draft = 2, omitBase = true } = {},
  summaryOnly = false,
) {
  const { p, normals, areas, stats, tree } = model
  const flags = new Uint8Array(areas.length)
  const ray = new Ray(),
    dir = new Vector3().setComponent(axis, sign)
  const normal = new Vector3(),
    a = new Vector3(),
    b = new Vector3(),
    c = new Vector3()
  const threshold = Math.sin((draft * Math.PI) / 180)
  const epsilon = Math.max(...stats.dims) * 0.000001
  const near = -stats.dims[axis] / 2 + epsilon
  const surface = [0, 0, 0, 0]
  const sampleArea = stats.area / 12000
  // Visibility depends on the pull axis and sign, not on draft tolerance.
  // Reuse it for opposite pulls, two-piece molds and repeated comparisons.
  model.visibility ??= []
  const cached = (model.visibility[axis] ??= new Uint8Array(areas.length))
  function blocked(side, u, v) {
    ray.direction.copy(dir).multiplyScalar(side)
    ray.origin
      .copy(a)
      .multiplyScalar(1 - u - v)
      .addScaledVector(b, u)
      .addScaledVector(c, v)
    ray.origin.addScaledVector(normal, epsilon)
    return tree.raycastFirst(ray, DoubleSide, epsilon) !== null
  }
  function hidden(i, side) {
    const known = side * sign > 0 ? 1 : 2
    if (cached[i] & known) return Boolean(cached[i] & (known << 2))
    a.fromArray(p, i * 9)
    b.fromArray(p, i * 9 + 3)
    c.fromArray(p, i * 9 + 6)
    const hit =
      blocked(side, 1 / 3, 1 / 3) ||
      (areas[i] > sampleArea &&
        (blocked(side, 0.15, 0.15) || blocked(side, 0.7, 0.15) || blocked(side, 0.15, 0.7)))
    cached[i] |= known | (hit ? known << 2 : 0)
    return hit
  }
  for (let i = 0; i < areas.length; i++) {
    const k = i * 9
    normal.fromArray(normals, i * 3)
    const dot = normal.dot(dir)
    let flag = 0
    if (
      !split &&
      omitBase &&
      p[k + axis] * sign <= near &&
      p[k + 3 + axis] * sign <= near &&
      p[k + 6 + axis] * sign <= near
    )
      flag = 3
    else if (!split && dot < -1e-6) flag = 2
    else {
      const side = split && dot < 0 ? -1 : 1
      const tangent = split && Math.abs(dot) <= 1e-6
      const hit = hidden(i, side) && (!tangent || hidden(i, -side))
      if (hit) flag = 2
      else if (Math.abs(dot) < threshold) flag = 1
    }
    flags[i] = flag
    surface[flag] += areas[i]
  }
  const inspected = surface[0] + surface[1] + surface[2]
  const summary = {
    surface,
    inspected,
    risk: inspected ? surface[2] / inspected : 0,
    shallow: inspected ? surface[1] / inspected : 0,
  }
  if (summaryOnly) return summary
  const groups = regions(model, flags)
  return { ...summary, flags, regions: groups.slice(0, 12), groupCount: groups.length }
}

function regions({ p, adjacent, stats, areas, normals }, flags) {
  const seen = new Uint8Array(flags.length)
  const stack = new Uint32Array(flags.length)
  const groups = []
  for (let i = 0; i < flags.length; i++) {
    if (flags[i] !== 2 || seen[i]) continue
    seen[i] = 1
    let length = 1,
      low = Infinity,
      high = -Infinity,
      area = 0,
      best = -Infinity,
      focus = i
    stack[0] = i
    while (length) {
      const f = stack[--length]
      area += areas[f]
      const score = normals[3 * f] * 0.5 - normals[3 * f + 1] * 0.8 + normals[3 * f + 2] * 0.3
      if (score > best) {
        focus = f
        best = score
      }
      for (let k = 0; k < 3; k++) {
        const z = p[f * 9 + k * 3 + 2] + stats.dims[2] / 2
        low = Math.min(low, z)
        high = Math.max(high, z)
        const next = adjacent[f * 3 + k]
        if (next !== -1 && flags[next] === 2 && !seen[next]) {
          stack[length++] = next
          seen[next] = 1
        }
      }
    }
    groups.push({ low, high, area, focus })
  }
  return groups.sort((a, b) => b.area - a.area)
}
