export const defaults = {
  kg: 18875,
  hourly: 2500,
  layer: 0.2,
  walls: 2,
  infill: 15,
  speed: 250,
  extra: 0,
  scale: 100,
}

export function estimate(stats, params = defaults) {
  const { kg, hourly, layer, walls, infill, speed, extra, scale } = params
  if (!stats.volume || stats.badEdges) return null
  const s = scale / 100,
    width = 0.42
  const volume = stats.volume * s ** 3
  // Integral of perimeter over Z, plus the projected areas of roofs and floors.
  const wall = Math.min(volume, stats.vertical * s * s * width * walls)
  const skin = Math.min(volume - wall, stats.horizontal * s * s * layer * 4)
  const fill = ((volume - wall - skin) * infill) / 100
  const plastic = (wall + skin + fill) * (1 + extra / 100)
  const grams = (plastic * 1.24) / 1000
  const meters = plastic / (Math.PI * (1.75 / 2) ** 2) / 1000
  // Approximate X1 Carbon 0.4 mm / single-color PLA. The flow ceiling and
  // cooling floor limit the effect of increasing nominal path speed.
  const flow = Math.min(21, layer * width * speed)
  const layers = Math.ceil((stats.dims[2] * s) / layer)
  const perimeter = (stats.vertical / stats.dims[2]) * s
  const thickness = volume / (stats.vertical * s * s)
  const bends = Math.min(5, Math.max(0, stats.turns - 1))
  const slowerWalls = 0.18 * bends + Math.min(0.85, (3.5 * stats.overhang) / stats.vertical)
  const wallSeconds = (wall * (1 + slowerWalls)) / (0.84 * flow)
  // The leading perimeter on nearly horizontal undersides can slow to
  // 10 mm/s. Only apply its incremental cost over the normal wall pass.
  let steep = 0
  for (let i = 0; i < stats.slopes.length; i++) {
    const unsupported = ((i / 100) * layer) / width
    steep += stats.slopes[i] * Math.min(1, Math.max(0, (unsupported - 0.5) / 0.4))
  }
  const undersideSeconds = ((steep * s * s) / layer) * Math.max(0, 0.1 - (layer * width) / (0.84 * flow))
  // Short fill strokes stop and reverse more often than across a wide body.
  const fillSeconds = (fill * (1 + 3.5 / Math.max(1, thickness - walls * width))) / flow
  const skinSeconds = skin / (0.58 * flow)
  const travel = layers * (0.24 + perimeter / 360 + 0.1 * bends)
  const printing = wallSeconds + undersideSeconds + skinSeconds + fillSeconds + travel
  const seconds = 435 + Math.max(layers * 5, printing) * (1 + extra / 100)
  const minutes = Math.ceil(seconds / 60)
  const material = Math.round((grams * kg) / 1000),
    machine = Math.round((hourly * minutes) / 60)
  return { grams, meters, minutes, material, machine, total: material + machine, layers }
}
