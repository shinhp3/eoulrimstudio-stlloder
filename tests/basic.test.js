import test from 'node:test'
import assert from 'node:assert/strict'
import { BoxGeometry, CylinderGeometry, SphereGeometry } from 'three'
import { parseSTL, prepare } from '../src/model.js'
import { estimateMold } from '../src/partition.js'
import { defaults, estimate } from '../src/quote.js'
import { withCollapsedFace } from './fixture.js'

const box = () => new BoxGeometry(20, 20, 20).toNonIndexed().attributes.position.array
test('cube volume and connectivity', () => {
  const m = prepare(box())
  assert.equal(m.stats.badEdges, 0)
  assert.equal(m.stats.area, 2400)
  assert.ok(Math.abs(m.stats.volume - 8000) < 1e-6)
  assert.equal(estimateMold(m).pieces, 2)
})
test('reversed winding and translated coordinates', () => {
  const positions = box()
  for (let i = 0; i < positions.length; i++) positions[i] = 1000 - positions[i]
  const m = prepare(positions)
  assert.equal(estimateMold(m).pieces, 2)
})
test('numerical seams close and small holes use a separate estimate', () => {
  for (const geometry of [new CylinderGeometry(30, 30, 80, 128), new SphereGeometry(50, 100, 100)]) {
    const p = geometry.toNonIndexed().attributes.position.array
    const m = prepare(p.slice())
    assert.equal(m.stats.badEdges, 0)
    assert.ok(m.stats.joined > 0)
    assert.ok(estimate(m.stats))
    const open = prepare(p.slice(9))
    assert.ok(open.stats.badEdges > 0)
    assert.equal(open.stats.volume, 0)
    assert.ok(open.stats.patch)
    assert.ok(Math.abs(open.stats.patch.volume / m.stats.volume - 1) < 1e-6)
    assert.equal(estimate(open.stats).shell, false)
    assert.equal(open.p.length, m.p.length - 9)
  }
})
test('volume and quotes scale, 100% fill is solid', () => {
  const m = prepare(box())
  const full = estimate(m.stats, { ...defaults, infill: 100 })
  assert.ok(Math.abs(full.grams - 9.92) < 1e-5)
  assert.equal(full.total, full.machine + full.material)
  assert.ok(estimate(m.stats).grams < full.grams)
  assert.equal(estimate(m.stats, { ...defaults, infill: 100, scale: 200 }).grams, full.grams * 8)
})
test('a single flat facet gets a shell quote, malformed files are rejected', () => {
  const data = new TextEncoder().encode(
    'solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 0\nendloop\nendfacet\nendsolid x',
  )
  const m = prepare(parseSTL(data.buffer))
  assert.ok(m.stats.badEdges > 0)
  const q = estimate(m.stats)
  assert.equal(q.shell, true)
  assert.ok(Math.abs(q.grams - (50 * 0.84 * 1.24) / 1000) < 1e-10)
  assert.equal(q.layers, 5)
  assert.ok(Number.isFinite(q.total))
  assert.equal(estimateMold(m).pieces, 1)
  assert.throws(() => parseSTL(data.slice(0, 40).buffer))
  assert.throws(() => prepare(new Float32Array([NaN, 0, 0, 0, 0, 0, 0, 1, 0])))
})
test('binary STL with solid header', () => {
  const p = box(),
    buffer = new ArrayBuffer(84 + 50 * 12)
  new Uint8Array(buffer).set(new TextEncoder().encode('solid box'))
  const v = new DataView(buffer)
  v.setUint32(80, 12, true)
  for (let i = 0; i < p.length; i++) v.setFloat32(96 + 50 * Math.floor(i / 9) + 4 * (i % 9), p[i], true)
  assert.deepEqual(parseSTL(buffer), p)
})

test('a collapsed triangle is repaired without changing the original surface', () => {
  const mesh = withCollapsedFace(box())
  const raw = prepare(mesh.slice(), false)
  assert.equal(raw.stats.badEdges, 3)
  const model = prepare(mesh.slice())
  const reference = prepare(box())
  assert.equal(model.stats.removed, 1)
  assert.equal(model.stats.splits, 1)
  assert.equal(model.stats.badEdges, 0)
  assert.equal(model.stats.area, reference.stats.area)
  assert.ok(Math.abs(model.stats.volume - reference.stats.volume) < 1e-7)
  assert.deepEqual(model.stats.dims, reference.stats.dims)
  assert.ok(model.adjacent.every((i) => i >= 0))
  assert.equal(estimateMold(model).pieces, 2)
  assert.equal(estimate(model.stats).total, estimate(reference.stats).total)
})
test('a locally reversed face is oriented before volume integration', () => {
  const p = box()
  p.set([...p.subarray(6, 9), ...p.subarray(3, 6)], 3)
  const { stats } = prepare(p)
  assert.equal(stats.badEdges, 0)
  assert.equal(stats.flipped, 1)
  assert.ok(Math.abs(stats.volume - 8000) < 1e-6)
})
test('large openings use the existing surface without pricing an imaginary interior', () => {
  const m = prepare(box().slice(18))
  assert.ok(m.stats.badEdges > 0)
  assert.equal(m.stats.patch, null)
  assert.equal(m.stats.volume, 0)
  const q = estimate(m.stats)
  assert.equal(q.shell, true)
  assert.ok(Math.abs(q.grams - (2000 * 0.84 * 1.24) / 1000) < 1e-7)
  assert.equal(estimate(m.stats, { ...defaults, infill: 100 }).grams, q.grams)
  assert.equal(estimate(m.stats, { ...defaults, scale: 200 }).grams, q.grams * 4)
  assert.equal(estimate(m.stats, { ...defaults, walls: 4 }).grams, q.grams * 2)
})
test('multiple triangles sharing the same edge still get a finite surface estimate', () => {
  const p = box()
  const model = prepare(Float32Array.from([...p, ...p.slice(0, 9)]))
  assert.ok(model.stats.badEdges > 0)
  const q = estimate(model.stats)
  assert.equal(q.shell, true)
  assert.ok(Number.isFinite(q.total) && q.total > 0)
})
test('Float32 imprecision does not add a spurious extra layer', () => {
  const p = new BoxGeometry(50, 50, 50.000003814697266).toNonIndexed().attributes.position.array
  assert.equal(estimate(prepare(p).stats).layers, 250)
})
