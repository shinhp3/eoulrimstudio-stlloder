import test from 'node:test'
import assert from 'node:assert/strict'
import { BoxGeometry, CylinderGeometry, SphereGeometry } from 'three'
import { parseSTL, prepare, example } from '../src/model.js'
import { analyze, probe } from '../src/analysis.js'
import { refine } from '../src/refine.js'
import { defaults, estimate } from '../src/quote.js'

const box = () => new BoxGeometry(20, 20, 20).toNonIndexed().attributes.position.array
test('cube volume, contact plane and parallel walls', () => {
  const m = prepare(box())
  assert.equal(m.stats.badEdges, 0)
  assert.equal(m.stats.area, 2400)
  assert.ok(Math.abs(m.stats.volume - 8000) < 1e-6)
  for (const axis of [0, 1, 2])
    for (const sign of [1, -1]) {
      assert.deepEqual(analyze(m, { axis, sign }).surface, [400, 1600, 0, 400])
      assert.deepEqual(analyze(m, { axis, sign, omitBase: false }).surface, [400, 1600, 400, 0])
      assert.deepEqual(analyze(m, { axis, sign, split: true }).surface, [800, 1600, 0, 0])
    }
})
test('reversed winding and translated coordinates', () => {
  const positions = box()
  for (let i = 0; i < positions.length; i++) positions[i] = 1000 - positions[i]
  const m = prepare(positions)
  assert.deepEqual(analyze(m).surface, [400, 1600, 0, 400])
})
test('numerical seams close, a real hole is still rejected', () => {
  for (const geometry of [new CylinderGeometry(30, 30, 80, 128), new SphereGeometry(50, 100, 100)]) {
    const p = geometry.toNonIndexed().attributes.position.array
    const m = prepare(p.slice())
    assert.equal(m.stats.badEdges, 0)
    assert.ok(m.stats.joined > 0)
    assert.ok(estimate(m.stats))
    assert.equal(estimate(prepare(p.slice(9)).stats), null)
  }
})
test('an overhanging lip also obstructs outward faces below it', () => {
  const m = prepare(example())
  assert.equal(m.stats.badEdges, 0)
  const r = analyze(m)
  assert.equal(r.groupCount, 2)
  assert.ok(r.regions[1].low < 95)
  assert.ok(analyze(m, { split: true, axis: 0 }).risk < r.risk)
})
test('volume and quotes scale, 100% fill is solid', () => {
  const m = prepare(box())
  const full = estimate(m.stats, { ...defaults, infill: 100 })
  assert.ok(Math.abs(full.grams - 9.92) < 1e-5)
  assert.equal(full.total, full.machine + full.material)
  assert.ok(estimate(m.stats).grams < full.grams)
  assert.equal(estimate(m.stats, { ...defaults, infill: 100, scale: 200 }).grams, full.grams * 8)
})
test('open surface has no quote, malformed files are rejected', () => {
  const data = new TextEncoder().encode(
    'solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 0\nendloop\nendfacet\nendsolid x',
  )
  const m = prepare(parseSTL(data.buffer))
  assert.ok(m.stats.badEdges > 0)
  assert.equal(estimate(m.stats), null)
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
test('a small obstruction covers only part of a large triangle', () => {
  const slab = (width, z, h) =>
    new BoxGeometry(width, width, h).translate(0, 0, z).toNonIndexed().attributes.position.array
  const m = refine(prepare(Float32Array.from([...slab(100, 0, 10), ...slab(20, 20, 5)])))
  const r = analyze(m)
  assert.equal(r.groupCount, 2)
  // 400 mm² on the underside + 400 mm² of hidden top surface.
  assert.ok(Math.abs(r.surface[2] - 800) < 25)
  assert.equal(
    r.surface.reduce((x, y) => x + y),
    m.stats.area,
  )
  assert.equal(analyze(m, { split: true, axis: 0 }).risk, 0)
  assert.equal(m.stats.count, 24)
  const top = m.normals.findIndex((v, i) => i % 3 === 2 && v === 1 && m.p[(i - 2) * 3 + 2] === -3.75)
  assert.ok(top >= 0)
  const options = { axis: 2, sign: 1, split: false, omitBase: true, draft: 2 }
  const hit = probe(m, options, (top - 2) / 3, [0, 0, -3.75])
  assert.equal(hit.kind, 'blocked')
  assert.ok(Math.abs(hit.distance - 12.5) < 0.001)
  assert.equal(probe(m, options, (top - 2) / 3, [25, 25, -3.75]).kind, 'clear')
})
