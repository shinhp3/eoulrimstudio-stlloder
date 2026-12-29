import test from 'node:test'
import assert from 'node:assert/strict'
import { prepare } from '../src/model.js'
import { flutedFixture } from './fixture.js'
import { estimate } from '../src/quote.js'
import { BoxGeometry, TorusGeometry, SphereGeometry, CylinderGeometry, LatheGeometry, Vector2 } from 'three'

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
function from(g) {
  const p = g.rotateX(Math.PI / 2).toNonIndexed().attributes.position.array
  return Float32Array.from(p, (v) => Math.round(v * 10000) / 10000)
}
const lathe = (points) =>
  from(
    new LatheGeometry(
      points.map((p) => new Vector2(...p)),
      128,
    ),
  )
const cases = {
  urn: lathe([
    [0, 0],
    [26, 0],
    [26, 6],
    [36, 11],
    [56, 36],
    [62, 55],
    [64, 77],
    [60, 100],
    [54, 112],
    [38, 132],
    [36, 136],
    [38, 142],
    [0, 142],
  ]),
  porcelain: lathe([
    [0, 0],
    [19, 0],
    [19, 4],
    [29, 9],
    [32, 50],
    [35, 75],
    [32, 75],
    [29, 50],
    [26, 12],
    [16, 7],
    [0, 7],
  ]),
  relief: lathe([
    [0, 0],
    [34, 0],
    [33, 16],
    [35, 17],
    [35, 19],
    [33, 21],
    [31, 32],
    [34, 34],
    [34, 37],
    [31, 40],
    [27, 59],
    [22, 64],
    [0, 64],
  ]),
  planter: from(new CylinderGeometry(58, 40, 91, 8)),
  shallow: lathe([
    [0, 0],
    [31, 0],
    [33, 3],
    [65, 17],
    [71, 24],
    [70, 26],
    [67, 26],
    [60, 18],
    [32, 7],
    [0, 7],
  ]),
  stamp: from(new CylinderGeometry(16, 22, 24, 36)),
  moon: lathe([
    [0, 0],
    [20, 0],
    [20, 4],
    [28, 6],
    [35, 10],
    [43, 18],
    [48, 28],
    [51, 42],
    [52, 55],
    [50, 67],
    [46, 77],
    [39, 87],
    [29, 94],
    [19, 99],
    [18, 105],
    [0, 105],
  ]),
  teacup: lathe([
    [0, 0],
    [22, 0],
    [22, 5],
    [34, 9],
    [42, 39],
    [45, 55],
    [42, 55],
    [39, 39],
    [31, 12],
    [20, 8],
    [0, 8],
  ]),
  bud: lathe([
    [0, 0],
    [17, 0],
    [21, 5],
    [24, 32],
    [23, 53],
    [18, 62],
    [10, 74],
    [9, 82],
    [10, 90],
    [0, 90],
  ]),
  pedestal: lathe([
    [0, 0],
    [52, 0],
    [52, 4],
    [28, 12],
    [18, 24],
    [18, 54],
    [32, 68],
    [68, 90],
    [70, 94],
    [0, 94],
  ]),
  faceted: from(new CylinderGeometry(36, 52, 77, 10)),
  dish: lathe([
    [0, 0],
    [39, 0],
    [43, 5],
    [65, 19],
    [69, 26],
    [66, 27],
    [59, 19],
    [37, 8],
    [0, 8],
  ]),
  jar: lathe([
    [0, 0],
    [28, 0],
    [30, 4],
    [39, 11],
    [46, 25],
    [51, 39],
    [53, 54],
    [52, 67],
    [48, 80],
    [40, 91],
    [30, 98],
    [21, 102],
    [20, 108],
    [23, 112],
    [0, 112],
  ]),
  bowl: lathe([
    [0, 0],
    [25, 0],
    [25, 6],
    [38, 10],
    [51, 19],
    [62, 34],
    [70, 52],
    [72, 60],
    [68, 60],
    [62, 40],
    [54, 27],
    [42, 18],
    [23, 10],
    [0, 10],
  ]),
  master: lathe([
    [0, 0],
    [55, 0],
    [55, 2],
    [52, 32],
    [47, 78],
    [42, 108],
    [40, 110],
    [0, 110],
  ]),
  bottle: lathe([
    [0, 0],
    [27, 0],
    [30, 2],
    [30, 92],
    [29, 98],
    [25, 107],
    [18, 112],
    [13, 120],
    [13, 151],
    [15, 152],
    [15, 155],
    [0, 155],
  ]),
  tile: from(new BoxGeometry(92, 118, 11)),
  tumbler: lathe([
    [0, 0],
    [23, 0],
    [29, 83],
    [27, 83],
    [21, 4],
    [0, 4],
  ]),
  saucer: lathe([
    [0, 0],
    [36, 0],
    [41, 5],
    [85, 22],
    [86, 24],
    [84, 26],
    [52, 14],
    [37, 10],
    [0, 10],
  ]),
  vase: flutedFixture(),
  cube: from(new BoxGeometry(20, 20, 20)),
  box: from(new BoxGeometry(60, 60, 60)),
  cylinder: from(new CylinderGeometry(36, 36, 100, 128)),
  frustum: from(new CylinderGeometry(24, 54, 102, 100)),
  large: Float32Array.from(flutedFixture(), (v) => v * 1.5),
  mini: Float32Array.from(flutedFixture(), (v) => v * 0.5),
  plate: from(new CylinderGeometry(80, 70, 16, 128)),
  sphere: from(new SphereGeometry(40, 96, 64)),
  cup: from(
    new LatheGeometry(
      profile.map((p) => new Vector2(...p)),
      128,
    ),
  ),
  torus: from(new TorusGeometry(38, 12, 48, 128).rotateX(-Math.PI / 2)),
}

// Bambu Studio 02.06.00.51 CLI: X1 Carbon 0.4, 0.20 Standard, Bambu PLA Basic.
// [total_predication in seconds including preparation, total_used_g in grams]
const reference = {
  moon: [9216.35, 149.42],
  teacup: [3879.33, 38.75],
  bud: [2825.62, 32.87],
  pedestal: [11486.69, 126.11],
  faceted: [6450.93, 111.72],
  dish: [6157.13, 52.56],
  bottle: [6047.6, 89.13],
  bowl: [7637.81, 75.33],
  box: [3835.43, 60.95],
  cube: [959.23, 3.96],
  cup: [4903.12, 57.09],
  cylinder: [6042.88, 105.51],
  frustum: [7234.83, 127.02],
  jar: [9285.57, 164.43],
  large: [20220.03, 309.06],
  master: [10580.09, 200.99],
  mini: [2318.05, 16.83],
  plate: [5823.78, 92.05],
  saucer: [9997.93, 73.06],
  sphere: [5135.95, 70.67],
  tile: [3872.49, 45.31],
  torus: [3905.02, 38.18],
  tumbler: [2606.03, 36.82],
  vase: [8044.77, 101.79],
}

const validation = {
  planter: [8523.39, 155.997],
  porcelain: [3937.12, 39.609],
  relief: [3671.83, 54.607],
  shallow: [6394.54, 50.581],
  stamp: [1281.96, 9.839],
  urn: [15992.1, 294.087],
}

for (const [label, data] of [
  ['calibration', reference],
  ['validation', validation],
]) {
  test(label + ' geometries stay near the Bambu Studio reference', (t) => {
    let time = 0,
      weight = 0
    for (const [name, [seconds, grams]] of Object.entries(data)) {
      const q = estimate(prepare(cases[name]).stats)
      const timeDiff = Math.abs((q.minutes * 60) / seconds - 1)
      const weightDiff = Math.abs(q.grams / grams - 1)
      assert.ok(timeDiff < 0.2 && weightDiff < 0.12, name)
      time += timeDiff
      weight += weightDiff
    }
    const n = Object.keys(data).length
    t.diagnostic(
      'Mean absolute percentage difference on ' +
        n +
        ' shapes: time ' +
        ((time * 100) / n).toFixed(1) +
        '%, mass ' +
        ((weight * 100) / n).toFixed(1) +
        '%',
    )
    assert.ok(time / n < (label === 'calibration' ? 0.06 : 0.08) && weight / n < 0.05)
  })
}
