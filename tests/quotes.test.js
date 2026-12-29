import test from 'node:test'
import assert from 'node:assert/strict'
import { example,prepare } from '../src/model.js'
import { estimate } from '../src/quote.js'
import { BoxGeometry, TorusGeometry, SphereGeometry, CylinderGeometry, LatheGeometry, Vector2 } from 'three'

const profile=[[0,0],[28,0],[28,3],[30,3],[40,90],[40,95],[37,95],[37,90],[27,5],[0,5]]
function from(g){const p=g.rotateX(Math.PI/2).toNonIndexed().attributes.position.array;return Float32Array.from(p,v=>Math.round(v*10000)/10000)}
const lathe=points=>from(new LatheGeometry(points.map(p=>new Vector2(...p)),128))
const cases={
 jar:lathe([[0,0],[28,0],[30,4],[39,11],[46,25],[51,39],[53,54],[52,67],[48,80],[40,91],[30,98],[21,102],[20,108],[23,112],[0,112]]),
 bowl:lathe([[0,0],[25,0],[25,6],[38,10],[51,19],[62,34],[70,52],[72,60],[68,60],[62,40],[54,27],[42,18],[23,10],[0,10]]),
 master:lathe([[0,0],[55,0],[55,2],[52,32],[47,78],[42,108],[40,110],[0,110]]),
 bottle:lathe([[0,0],[27,0],[30,2],[30,92],[29,98],[25,107],[18,112],[13,120],[13,151],[15,152],[15,155],[0,155]]),
 tile:from(new BoxGeometry(92,118,11)),
 tumbler:lathe([[0,0],[23,0],[29,83],[27,83],[21,4],[0,4]]),
 saucer:lathe([[0,0],[36,0],[41,5],[85,22],[86,24],[84,26],[52,14],[37,10],[0,10]]),
 vase:example(), cube:from(new BoxGeometry(20,20,20)), box:from(new BoxGeometry(60,60,60)),
 cylinder:from(new CylinderGeometry(36,36,100,128)), frustum:from(new CylinderGeometry(24,54,102,100)),
 large:Float32Array.from(example(),v=>v*1.5), mini:Float32Array.from(example(),v=>v*.5),
 plate:from(new CylinderGeometry(80,70,16,128)),sphere:from(new SphereGeometry(40,96,64)),
 cup:from(new LatheGeometry(profile.map(p=>new Vector2(...p)),128)),
 torus:from(new TorusGeometry(38,12,48,128).rotateX(-Math.PI/2))
}

// Bambu Studio 02.06.00.51 CLI: X1 Carbon 0.4, 0.20 Standard, Bambu PLA Basic.
// [total_predication in seconds including preparation, total_used_g in grams]
const reference={
  bottle:[6047.60,89.13],bowl:[7637.81,75.33],box:[3835.43,60.95],cube:[959.23,3.96],
  cup:[4903.12,57.09],cylinder:[6042.88,105.51],frustum:[7234.83,127.02],jar:[9285.57,164.43],
  large:[20220.03,309.06],master:[10580.09,200.99],mini:[2318.05,16.83],plate:[5823.78,92.05],
  saucer:[9997.93,73.06],sphere:[5135.95,70.67],tile:[3872.49,45.31],torus:[3905.02,38.18],
  tumbler:[2606.03,36.82],vase:[8044.77,101.79]
}

test('calibration geometries stay near the Bambu Studio reference',t=>{
  let time=0,weight=0
  for(const [name,[seconds,grams]] of Object.entries(reference)){
    const q=estimate(prepare(cases[name]).stats)
    const timeDiff=Math.abs(q.minutes*60/seconds-1)
    const weightDiff=Math.abs(q.grams/grams-1)
    assert.ok(timeDiff<.20 && weightDiff<.12,name)
    time+=timeDiff
    weight+=weightDiff
  }
  const n=Object.keys(reference).length
  t.diagnostic('Mean absolute percentage difference on '+n+' shapes: time '+(time*100/n).toFixed(1)+'%, mass '+(weight*100/n).toFixed(1)+'%')
  assert.ok(time/n<.06 && weight/n<.05)
})
