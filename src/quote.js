export const defaults = {
  kg:18875, hourly:2500, layer:0.2, walls:2, infill:15, speed:120, extra:0, scale:100
}

export function estimate(stats, params=defaults) {
  const {kg,hourly,layer,walls,infill,speed,extra,scale} = params
  if (!stats.volume || stats.badEdges) return null
  const s=scale/100, width=.42
  const volume=stats.volume*s**3
  // Integral of perimeter over Z, plus the projected areas of roofs and floors.
  const wall=Math.min(volume,stats.vertical*s*s*width*walls)
  const skin=Math.min(volume-wall, stats.horizontal*s*s*layer*4)
  const fill=(volume-wall-skin)*infill/100
  const plastic=(wall+skin+fill)*(1+extra/100)
  const grams=plastic*1.24/1000
  const meters=plastic/(Math.PI*(1.75/2)**2)/1000
  const flow=Math.min(18,layer*width*speed)
  const layers=Math.ceil(stats.dims[2]*s/layer)
  const extruding=(wall/.85+skin/.68+fill)/(flow)
  const seconds=300 + Math.max(layers*5, extruding*1.12*(1+extra/100)+layers*1.5)
  const minutes=Math.ceil(seconds/60)
  const material=Math.round(grams*kg/1000), machine=Math.round(hourly*minutes/60)
  return {grams,meters,minutes,material,machine,total:material+machine,layers}
}
