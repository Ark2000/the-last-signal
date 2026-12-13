// Pure typed-array procedural surface generator for BakeHost (runs in Blob Worker
// with IndexedDB cache and 8ms time-sliced main-thread fallback).

function seed(s) {
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

const lerp = (a, b, t) => a + (b - a) * t

export function* bakeSurfaces() {
  const rand = seed(2077)
  const N = 512
  const n = N * N
  const fields = []

  for (let scale = 4; scale <= 256; scale *= 2) {
    const a = Float32Array.from({ length: scale * scale }, rand)
    const f = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      let u = ((i % N) * scale) / N
      let v = ((i >> 9) * scale) / N
      const x = u | 0
      const y = v | 0
      const x1 = (x + 1) % scale
      const y1 = (y + 1) % scale
      u -= x
      v -= y
      u *= u * (3 - 2 * u)
      v *= v * (3 - 2 * v)
      f[i] =
        lerp(
          lerp(a[x + scale * y], a[x1 + scale * y], u),
          lerp(a[x + scale * y1], a[x1 + scale * y1], u),
          v,
        ) - 0.5
    }
    fields.push(f)
    yield
  }

  const [a, b, c, d, e, f, k] = fields

  function buildSkin(type) {
    const albedo = new Uint8ClampedArray(n * 4)
    const roughArr = new Uint8ClampedArray(n * 4)
    const normArr = new Uint8ClampedArray(n * 4)
    const h = new Float32Array(n)

    const floor = type === 'floor'
    const wall = type === 'wall'
    const steel = type === 'steel'

    for (let i = 0; i < n; i++) {
      const x = i & 511
      const y = i >> 9
      const edge = Math.min(x, 511 - x, y, 511 - y)
      const dust = rand() - 0.5
      const weather =
        a[i] +
        0.62 * b[i] +
        0.4 * c[i] +
        0.28 * d[i] +
        e[i] * 0.24 +
        0.17 * f[i] +
        0.14 * k[i] +
        dust * 0.14
      const chips = Math.max(0, weather - 0.31)
      let black = 0.95 - Math.max(0, -weather - 0.24) * 0.65
      let r, g, bl, z, rough

      if (wall) {
        const paint = (y > 292 && y < 483) || (y > 264 && y < 278)
        const crust = weather + e[i] * 0.4 + f[i] * 0.22 + dust * 0.14
        const line = paint && crust < 0.48
        const dirt = y > 370 ? (y - 370) * 0.002 : 0
        r = line ? 60 : 161
        g = line ? 92 : 160
        bl = line ? 91 : 142
        if (crust > 0.61) {
          r = 102
          g = 74
          bl = 52
        }
        if (y >= 483) {
          r = 43
          g = 46
          bl = 43
        }
        z = weather * 27 + e[i] * 7 + k[i] * 7 + dust * 6 + (line ? 4 : 0)
        rough = 181 + weather * 55
        black *= 1 - dirt
        if ((x & 255) < 2 || edge <= 1) {
          black *= 0.48
          z -= 7
        }
        if (Math.hypot(Math.abs((x & 255) - 128) - 93, Math.abs(y - 253) - 181) < 5) {
          z -= 10
          black *= 0.45
        }
      } else if (floor) {
        const xm = x & 255
        const ym = y & 255
        const tile = Math.min(xm, 255 - xm, ym, 255 - ym)
        const wet = weather + 0.11 * c[i] - 0.04
        black *= tile < 2 ? 0.42 : tile < 5 ? 0.8 : 1
        r = 74
        g = 80
        bl = 79
        z = (weather * 16 + k[i] * 3 + dust * 2) * (wet > 0 ? 0.42 : 1) - (tile < 2 ? 5 : 0)
        rough = wet > 0 ? 42 + wet * 17 : 126 - weather * 54
      } else {
        r = 160
        g = 160
        bl = 148
        z = weather * 18 + k[i] * 5 + dust * 3
        rough = steel ? 113 + 75 * weather : 173
        if (chips > 0.15) {
          r = 115
          g = 78
          bl = 49
          z += 6
        }
      }
      const shade = weather * 46 + dust * 30 + f[i] * 15 + k[i] * 12
      const o = i * 4
      albedo[o] = (r + shade) * black
      albedo[o + 1] = (g + shade) * black
      albedo[o + 2] = (bl + shade) * black
      albedo[o + 3] = 255
      roughArr[o] = rough
      roughArr[o + 1] = rough
      roughArr[o + 2] = rough
      roughArr[o + 3] = 255
      h[i] = z
    }

    const s = floor ? 1.45 : 2.35
    for (let i = 0; i < n; i++) {
      const dx = h[(i + n - 1) & (n - 1)] - h[(i + 1) & (n - 1)]
      const dy = h[(i + N) & (n - 1)] - h[(i + n - N) & (n - 1)]
      const o = i * 4
      normArr[o] = 127 + dx * s
      normArr[o + 1] = 127 + dy * s
      normArr[o + 2] = 250
      normArr[o + 3] = 255
    }

    return { albedo: albedo.buffer, rough: roughArr.buffer, norm: normArr.buffer }
  }

  const steel = buildSkin('steel')
  yield
  const wall = buildSkin('wall')
  yield
  const floor = buildSkin('floor')
  return { steel, wall, floor }
}

export default { bakeSurfaces }
