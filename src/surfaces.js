import * as T from 'three'
export function seed(s) {
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}
export function canvas(w, h = w) {
  let a = document.createElement('canvas')
  a.width = w
  a.height = h
  return a.getContext('2d')
}
export function texture(g, tile = false, color = true) {
  let t = new T.CanvasTexture(g.canvas)
  if (color) t.colorSpace = T.SRGBColorSpace
  if (tile) t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 4
  return t
}
const lerp = (a, b, t) => a + (b - a) * t
export function surfaces() {
  const rand = seed(2077)
  // Periodic gradient fields at seven scales for peeling paint, corrosion and damp.
  const N = 512,
    n = N * N,
    fields = []
  for (let scale = 4; scale <= 256; scale *= 2) {
    let a = Float32Array.from({ length: scale ** 2 }, rand),
      f = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      let u = ((i % N) * scale) / N,
        v = ((i >> 9) * scale) / N,
        x = u | 0,
        y = v | 0,
        x1 = (x + 1) % scale,
        y1 = (y + 1) % scale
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
  }
  let [a, b, c, d, e, f, k] = fields
  function skin(type) {
    const albedo = canvas(N),
      rr = canvas(N),
      nn = canvas(N),
      v = albedo.createImageData(N, N),
      q = rr.createImageData(N, N),
      h = new Float32Array(n)
    const floor = type === 'floor',
      wall = type === 'wall',
      steel = type === 'steel'
    for (let i = 0; i < n; i++) {
      let x = i % N,
        y = i >> 9,
        edge = Math.min(x, 511 - x, y, 511 - y),
        dust = rand() - 0.5
      let weather =
        a[i] +
        0.62 * b[i] +
        0.4 * c[i] +
        0.28 * d[i] +
        e[i] * 0.24 +
        0.17 * f[i] +
        0.14 * k[i] +
        dust * 0.14
      let chips = Math.max(0, weather - 0.31),
        black = 0.95 - Math.max(0, -weather - 0.24) * 0.65
      let r, g, bl, z, rough
      if (wall) {
        let paint = (y > 292 && y < 483) || (y > 264 && y < 278)
        let crust = weather + e[i] * 0.4 + f[i] * 0.22 + dust * 0.14
        let line = paint && crust < 0.48,
          dirt = y > 370 ? (y - 370) * 0.002 : 0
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
        if (x % 256 < 2 || edge <= 1) {
          black *= 0.48
          z -= 7
        }
        if (Math.hypot(Math.abs((x % 256) - 128) - 93, Math.abs(y - 253) - 181) < 5) {
          z -= 10
          black *= 0.45
        }
      } else if (floor) {
        let tile = Math.min(x % 256, 255 - (x % 256), y % 256, 255 - (y % 256)),
          wet = weather + 0.11 * c[i] - 0.04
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
      let shade = weather * 46 + dust * 30 + f[i] * 15 + k[i] * 12
      v.data.set([(r + shade) * black, (g + shade) * black, (bl + shade) * black, 255], i * 4)
      q.data.set([rough, rough, rough, 255], i * 4)
      h[i] = z
    }
    let normal = nn.createImageData(N, N)
    for (let i = 0; i < n; i++) {
      let x = h[(i + n - 1) % n] - h[(i + 1) % n],
        y = h[(i + N) % n] - h[(i + n - N) % n],
        s = floor ? 1.45 : 2.35
      normal.data.set([127 + x * s, 127 + y * s, 250, 255], i * 4)
    }
    albedo.putImageData(v, 0, 0)
    rr.putImageData(q, 0, 0)
    nn.putImageData(normal, 0, 0)
    if (wall || steel) {
      for (let j = 0; j < 420; j++) {
        let x = rand() * N,
          y = rand() * 470,
          l = rand() ** 3 * 161,
          gr = albedo.createLinearGradient(x, y, x, y + l)
        gr.addColorStop(0, 'rgba(39,22,9,' + rand() * 0.46 + ')')
        gr.addColorStop(1, '#26190700')
        albedo.fillStyle = gr
        albedo.fillRect(x, y, rand() ** 4 * 13 + 1, l)
      }
    }
    for (let j = 0; j < 130; j++) {
      let x = rand() * N,
        y = rand() * N
      albedo.strokeStyle = j % 2 ? '#fffdda33' : '#080b0980'
      albedo.lineWidth = rand() * 1.6
      albedo.beginPath()
      albedo.moveTo(x, y)
      if (steel) albedo.lineTo(x + rand() * 55, y + rand() * 7)
      else
        for (let i = 0; i < rand() * 27; i++)
          albedo.lineTo((x += rand() * 10 - 2), (y += rand() * 10 - 3))
      albedo.stroke()
    }
    return {
      map: texture(albedo, true),
      roughnessMap: texture(rr, true, false),
      normalMap: texture(nn, true, false),
      metalness: steel ? 0.55 : floor ? 0.24 : 0.08,
    }
  }
  const steel = skin('steel')
  const pbr = (color, opt = {}) => new T.MeshStandardMaterial({ color, ...opt })
  let glow = canvas(128),
    gr = glow.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (let [r, a] of [
    [0, 1],
    [0.11, 0.63],
    [0.25, 0.28],
    [0.5, 0.085],
    [1, 0],
  ])
    gr.addColorStop(r, 'rgba(255,255,255,' + a + ')')
  glow.fillStyle = gr
  glow.fillRect(0, 0, 128, 128)
  let shadow = canvas(128)
  let g = shadow.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#000e')
  g.addColorStop(0.42, '#000a')
  g.addColorStop(1, '#0000')
  shadow.fillStyle = g
  shadow.fillRect(0, 0, 128, 128)
  let stripe = canvas(256)
  stripe.fillStyle = '#1f211f'
  stripe.fillRect(0, 0, 256, 256)
  stripe.transform(1, 0, -1, 1, 0, 0)
  stripe.fillStyle = '#e2a342'
  for (let x = 0; x < 512; x += 128) stripe.fillRect(x, 0, 64, 256)
  let mar = canvas(512, 64)
  mar.fillStyle = '#e4af53'
  mar.fillRect(0, 0, 512, 64)
  for (let a of [stripe, mar])
    for (let j = 0; j < 4500; j++) {
      a.fillStyle = '#1316118a'
      a.fillRect(rand() * 512, rand() * 256, rand() * 9, rand() * 7)
    }
  return {
    wall: pbr(0xffffff, skin('wall')),
    floor: pbr(0xffffff, skin('floor')),
    steel: pbr(0xadb6b2, steel),
    white: pbr(0xeee4d2, steel),
    dark: pbr(0x4a5656, steel),
    rust: pbr(0xbf5930, steel),
    green: pbr(0x487777, steel),
    wire: pbr(0x101313),
    stripe: pbr(0xffffff, { map: texture(stripe, true) }),
    line: pbr(0xffffff, { map: texture(mar, true) }),
    glow: texture(glow),
    shadow: new T.MeshBasicMaterial({ map: texture(shadow), transparent: true, depthWrite: false }),
  }
}
export function sign(
  words,
  {
    w = 640,
    h = 128,
    bg = '#122222',
    ink = '#e4ecdb',
    color,
    lit = false,
    border = true,
    face = 'Barlow',
    size = 0.65,
    wear = 0.08,
  } = {},
) {
  let g = canvas(w, h)
  if (bg) {
    g.fillStyle = bg
    g.fillRect(0, 0, w, h)
  }
  if (border) {
    g.lineWidth = 4
    g.strokeStyle = ink
    g.strokeRect(5, 5, w - 10, h - 10)
  }
  g.font = h * size + 'px ' + face
  g.fillStyle = ink
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(words, w / 2, h * 0.5, w * 0.91)
  let r = seed(35)
  for (let i = 0; i < w * h * wear; i++) {
    g.clearRect(r() * w, r() * h, 1 + r() ** 4 * 5, r() * 2)
  }
  const map = texture(g)
  const opt = { map, transparent: !bg, alphaTest: 0.35, color }
  if (!color) delete opt.color
  return lit ? new T.MeshBasicMaterial(opt) : new T.MeshStandardMaterial({ ...opt, roughness: 0.8 })
}
