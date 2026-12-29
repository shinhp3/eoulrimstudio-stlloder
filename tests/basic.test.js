import test from 'node:test'
import assert from 'node:assert/strict'
import { BoxGeometry, CylinderGeometry, SphereGeometry } from 'three'
import { parseSTL, prepare } from '../src/model.js'
import { estimateMold } from '../src/partition.js'
import { defaults, estimate } from '../src/quote.js'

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
