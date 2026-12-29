import test from 'node:test'
import assert from 'node:assert/strict'
import { BoxGeometry, CylinderGeometry, LatheGeometry, Vector2, SphereGeometry } from 'three'
import { prepare } from '../src/model.js'
import { estimateMold } from '../src/partition.js'
import { seamSegments } from '../src/seams.js'
import { flutedFixture } from './fixture.js'

const positions = (g) => g.toNonIndexed().attributes.position.array
function seams(mesh) {
  const model = prepare(mesh)
  const plan = estimateMold(model)
  const lines = seamSegments(model, plan)
  assert.equal(lines.length % 6, 0)
  assert.ok(lines.every(Number.isFinite))
  return { model, plan, lines }
}
test('a tapered master with a broad flat end needs no parting line in this estimate', () => {
  const { plan, lines } = seams(positions(new CylinderGeometry(20, 35, 60, 64).rotateX(Math.PI / 2)))
  assert.equal(plan.pieces, 1)
  assert.equal(lines.length, 0)
})
test('a two-piece box has a closed, centered seam on the actual faces', () => {
  const { plan, lines } = seams(positions(new BoxGeometry(20, 20, 20)))
  assert.equal(plan.pieces, 2)
  let length = 0
  for (let i = 0; i < lines.length; i += 6) {
    const [x, y, z, u, v, w] = lines.slice(i, i + 6)
    assert.ok(Math.abs(x) < 1e-6 && Math.abs(u) < 1e-6)
    assert.equal(Math.max(Math.abs((y + v) / 2), Math.abs((z + w) / 2)), 10)
    length += Math.hypot(x - u, y - v, z - w)
  }
  assert.equal(length, 80)
})
test('a spherical seam on existing edges is not counted twice', () => {
  const { plan, lines } = seams(positions(new SphereGeometry(20, 64, 64)))
  assert.equal(plan.pieces, 2)
  let length = 0
  for (let i = 0; i < lines.length; i += 6)
    length += Math.hypot(lines[i] - lines[i + 3], lines[i + 1] - lines[i + 4], lines[i + 2] - lines[i + 5])
  assert.ok(Math.abs(length - 40 * Math.PI) < 0.2)
})
test('hollow vessel separates along its mouth instead of slicing through both walls', () => {
  const profile = [
    [0, 0],
    [28, 0],
    [28, 3],
    [30, 3],
    [40, 90],
    [40, 95],
    [37, 95],
    [37, 90],
    [27, 5],
    [0, 5],
  ]
  const cup = new LatheGeometry(
    profile.map((p) => new Vector2(...p)),
    80,
  ).rotateX(Math.PI / 2)
  const { plan, lines } = seams(positions(cup))
  assert.equal(plan.pieces, 2)
  assert.equal(lines.length, 80 * 6)
  for (let i = 2; i < lines.length; i += 3) assert.ok(Math.abs(lines[i] - 47.5) < 1e-4)
})
test('a complex fluted profile produces more than two pieces and stable seams', () => {
  const { plan, lines } = seams(flutedFixture())
  assert.ok(plan.pieces > 2)
  assert.equal(plan.pieces, plan.planes.length + Number(plan.lower !== null) + Number(plan.upper !== null))
  assert.ok(lines.length > 0)
  const scaled = seams(Float32Array.from(flutedFixture(), (v) => v * 2))
  assert.equal(scaled.plan.pieces, plan.pieces)
  assert.deepEqual(
    scaled.lines,
    Float32Array.from(lines, (v) => v * 2),
  )
})
test('straight-sided vessels have one mouth seam, including when laid on their side', () => {
  const profile = [
    [0, 0],
    [34, 0],
    [34, 40],
    [32, 40],
    [32, 2],
    [0, 2],
  ]
  for (const axis of [0, 1, 2]) {
    const g = new LatheGeometry(
      profile.map((p) => new Vector2(...p)),
      96,
    )
    if (axis === 0) g.rotateZ(-Math.PI / 2)
    if (axis === 2) g.rotateX(Math.PI / 2)
    const { plan, lines } = seams(positions(g))
    assert.equal(plan.pieces, 2)
    assert.equal(lines.length, 96 * 6)
    for (let i = axis; i < lines.length; i += 3) assert.ok(Math.abs(lines[i] - 20) < 1e-4)
  }
})
test('a recessed foot can add a third piece with its own boundary', () => {
  const profile = [
    [0, 8],
    [19, 8],
    [20, 0],
    [23, 0],
    [23, 7],
    [42, 16],
    [48, 42],
    [44, 66],
    [18, 82],
    [16, 90],
    [20, 94],
    [0, 94],
  ]
  const { plan, lines } = seams(
    positions(
      new LatheGeometry(
        profile.map((p) => new Vector2(...p)),
        96,
      ).rotateX(Math.PI / 2),
    ),
  )
  assert.equal(plan.pieces, 3)
  assert.ok(plan.lower !== null && plan.upper === null)
  assert.ok(lines.some((z, i) => i % 3 === 2 && Math.abs(z - plan.lower) < 0.0001))
  assert.ok(lines.every((z, i) => i % 3 !== 2 || z >= plan.lower - 0.0001))
})
test('open and disconnected surfaces still have usable estimates and seams', () => {
  const a = positions(new BoxGeometry(10, 10, 10))
  const b = positions(new BoxGeometry(10, 10, 10).translate(30, 0, 0))
  for (const mesh of [a.slice(9), Float32Array.from([...a, ...b])]) {
    const { plan, lines } = seams(mesh)
    assert.equal(plan.pieces, 2)
    assert.equal(plan.multiple, mesh.length > a.length)
    assert.ok(lines.length > 0)
  }
})
test('a cylinder without end caps keeps both ends open and has no seams across empty space', () => {
  const { model, plan, lines } = seams(
    positions(new CylinderGeometry(30, 30, 70, 96, 1, true).rotateX(Math.PI / 2)),
  )
  assert.ok(model.stats.badEdges > 0)
  assert.equal(plan.pieces, 2)
  assert.ok(lines.length > 0)
  for (let i = 0; i < lines.length; i += 6) {
    const x = (lines[i] + lines[i + 3]) / 2,
      y = (lines[i + 1] + lines[i + 4]) / 2
    assert.ok(Math.abs(Math.hypot(x, y) - 30) < 0.02)
  }
})
test('a tilted planar STL is treated as a single-sided impression', () => {
  const { plan, lines } = seams(
    Float32Array.from([0, 0, 0, 10, 0, 10, 0, 10, 10, 0, 10, 10, 10, 0, 10, 10, 10, 20]),
  )
  assert.ok(plan.flat)
  assert.equal(plan.pieces, 1)
  assert.equal(lines.length, 0)
})
