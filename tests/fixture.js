// A solid fluted ceramic master, with a foot and rolled lip.
// Radius, height, flute depth. Keep both ends capped; do not model a hollow print.
export function flutedFixture() {
  const profile = [
    [0, 0, 0],
    [25, 0, 0],
    [26, 0.4, 0],
    [26.5, 1.2, 0],
    [26.5, 4, 0],
    [27, 5, 0],
    [30, 6, 0.3],
    [35, 8, 0.8],
    [39, 11, 1.35],
    [42, 15, 1.65],
    [43.2, 20, 1.8],
    [43, 26, 1.85],
    [41.5, 34, 1.85],
    [39, 43, 1.8],
    [35.5, 53, 1.7],
    [31.5, 63, 1.5],
    [27.5, 72, 1.2],
    [24, 80, 0.85],
    [21.5, 87, 0.45],
    [20, 94, 0.12],
    [19.6, 100, 0],
    [19.85, 105, 0],
    [20.5, 109, 0],
    [22, 112, 0],
    [24, 114, 0],
    [24.5, 115.5, 0],
    [24, 117, 0],
    [22.5, 118, 0],
    [20, 118, 0],
    [18, 117.5, 0],
    [16.5, 116, 0],
    [15, 114, 0],
    [13, 113, 0],
    [0, 113, 0],
  ]
  const steps = 240
  const rings = profile.map(([r, z, d]) =>
    Array.from({ length: steps }, (_, i) => {
      const a = (2 * Math.PI * i) / steps
      const radius = r + d * (Math.pow((1 + Math.cos(20 * a)) / 2, 0.65) - 0.5)
      return [radius * Math.cos(a), radius * Math.sin(a), z]
    }),
  )
  const out = []
  for (let j = 1; j < rings.length; j++)
    for (let i = 0; i < steps; i++) {
      const k = (i + 1) % steps,
        a = rings[j - 1],
        b = rings[j]
      if (j !== 1) out.push(...a[i], ...a[k], ...b[k])
      if (j !== rings.length - 1) out.push(...a[i], ...b[k], ...b[i])
    }
  return new Float32Array(out)
}

// Two short edges oppose one long edge, with a zero-area triangle
// between them. The geometry and enclosed volume are unchanged.
export function withCollapsedFace(p) {
  const a = p.slice(0, 3),
    b = p.slice(3, 6),
    c = p.slice(6, 9)
  const mid = a.map((v, i) => (v + b[i]) / 2)
  return Float32Array.from([...a, ...mid, ...c, ...mid, ...b, ...c, ...a, ...b, ...mid, ...p.subarray(9)])
}
