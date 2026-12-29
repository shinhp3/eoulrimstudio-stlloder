import { DoubleSide, Ray, Vector3 } from 'three'

// dir points from the stationary master towards the departing plaster.
// 0 clear, 1 shallow draft, 2 undercut, 3 intentionally exposed base.
export function analyze(model, {axis=2,sign=1,split=false,draft=2,omitBase=true}={}) {
  const {p,normals,areas,stats,tree} = model
  const flags = new Uint8Array(stats.count)
  const ray = new Ray(), dir = new Vector3().setComponent(axis, sign)
  const normal = new Vector3(), a=new Vector3(), b=new Vector3(), c=new Vector3()
  const threshold = Math.sin(draft*Math.PI/180)
  const epsilon = Math.max(...stats.dims)*0.000001
  const near = -stats.dims[axis]/2 + epsilon
  const surface = [0,0,0,0]
  const sampleArea = stats.area / 12000
  function blocked(side,u,v) {
    ray.direction.copy(dir).multiplyScalar(side)
    ray.origin.copy(a).multiplyScalar(1-u-v).addScaledVector(b,u).addScaledVector(c,v)
    ray.origin.addScaledVector(normal,epsilon)
    return tree.raycastFirst(ray,DoubleSide,epsilon) !== null
  }
  for (let i=0; i<stats.count; i++) {
    const k=i*9
    normal.fromArray(normals,i*3)
    const dot=normal.dot(dir)
    let flag=0
    if (!split && omitBase && p[k+axis]*sign<=near &&
        p[k+3+axis]*sign<=near && p[k+6+axis]*sign<=near) flag=3
    else if (!split && dot < -1e-6) flag=2
    else {
      a.fromArray(p,k); b.fromArray(p,k+3); c.fromArray(p,k+6)
      const side=split && dot<0 ? -1 : 1
      const tangent=split && Math.abs(dot)<=1e-6
      const obscured=(u,v)=>blocked(side,u,v) && (!tangent || blocked(-side,u,v))
      let hit=obscured(1/3,1/3)
      if (!hit && areas[i]>sampleArea) {
        hit=obscured(.15,.15) || obscured(.7,.15) || obscured(.15,.7)
      }
      if (hit) flag=2
      else if (Math.abs(dot)<threshold) flag=1
    }
    flags[i]=flag
    surface[flag]+=areas[i]
  }
  const inspected=surface[0]+surface[1]+surface[2]
  const groups=regions(model,flags)
  return {flags,surface,inspected,risk:inspected?surface[2]/inspected:0,
    shallow:inspected?surface[1]/inspected:0,regions:groups.slice(0,12),groupCount:groups.length}
}

function regions({p,adjacent,stats,areas,normals},flags) {
  const seen=new Uint8Array(flags.length)
  const stack=new Uint32Array(flags.length)
  const groups=[]
  for (let i=0;i<flags.length;i++) {
    if (flags[i]!==2 || seen[i]) continue
    seen[i]=1
    let length=1, low=Infinity, high=-Infinity, area=0, best=-Infinity, focus=i
    stack[0]=i
    while (length) {
      const f=stack[--length]
      area+=areas[f]
      const score=normals[3*f]*0.5-normals[3*f+1]*0.8+normals[3*f+2]*0.3
      if (score>best) {focus=f; best=score}
      for (let k=0;k<3;k++) {
        const z=p[f*9+k*3+2]+stats.dims[2]/2
        low=Math.min(low,z); high=Math.max(high,z)
        const next=adjacent[f*3+k]
        if (next!==-1 && flags[next]===2 && !seen[next]) {
          stack[length++]=next
          seen[next]=1
        }
      }
    }
    groups.push({low,high,area,focus})
  }
  return groups.sort((a,b)=>b.area-a.area)
}
