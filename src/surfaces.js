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
const createdTextures = []
export function texture(g, tile = false, color = true) {
  let t = new T.CanvasTexture(g.canvas)
  if (color) t.colorSpace = T.SRGBColorSpace
  if (tile) t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 4
  createdTextures.push(t)
  return t
}
function dataTex(buf, N, color = false) {
  const arr = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  const t = new T.DataTexture(arr, N, N, T.RGBAFormat)
  if (color) t.colorSpace = T.SRGBColorSpace
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 4
  t.flipY = true
  t.generateMipmaps = true
  t.minFilter = T.LinearMipmapLinearFilter
  t.magFilter = T.LinearFilter
  t.needsUpdate = true
  createdTextures.push(t)
  return t
}
export function restoreTextures() {
  for (let i = 0; i < createdTextures.length; i++) createdTextures[i].needsUpdate = true
  for (let i = 0; i < signs.length; i++) {
    const e = signs[i]
    if (e.tex) e.tex.needsUpdate = true
    if (e.glowTex) e.glowTex.needsUpdate = true
  }
}
const lerp = (a, b, t) => a + (b - a) * t
export function surfaces(baked = null) {
  const rand = seed(2077)
  const N = 512,
    n = N * N
  let fields = null
  if (!baked) {
    // Sync fallback (headless / test)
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
  }
  const [a, b, c, d, e, f, k] = fields || []
  function skin(type) {
    const floor = type === 'floor',
      wall = type === 'wall',
      steel = type === 'steel'
    const albedo = canvas(N)
    let roughTex, normTex
    if (baked && baked[type]) {
      const bData = baked[type]
      albedo.putImageData(new ImageData(new Uint8ClampedArray(bData.albedo), N, N), 0, 0)
      roughTex = dataTex(bData.rough, N, false)
      normTex = dataTex(bData.norm, N, false)
    } else {
      const rr = canvas(N),
        nn = canvas(N),
        v = albedo.createImageData(N, N),
        q = rr.createImageData(N, N),
        h = new Float32Array(n)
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
      roughTex = texture(rr, true, false)
      normTex = texture(nn, true, false)
    }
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
      roughnessMap: roughTex,
      normalMap: normTex,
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
// Signs are kept so they can be redrawn when the language changes.
const signs = []
const CJK = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Noto Sans SC","Source Han Sans SC",sans-serif'
let translate = (s) => s
function letters(g, words, { w, h, face, size }, fit = 0.91) {
  const wide = /[　-鿿]/.test(words)
  g.font = (wide ? 'bold ' : '') + h * size * (wide ? 0.86 : 1) + 'px ' + face + ',' + CJK
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(words, w / 2, h * 0.5, w * fit)
}
// A backlit sign is a lightbox: a steel frame around an acrylic face with the
// lettering cut from a dark film. Two canvases: what the face looks like under
// the room's light, and how much light the tubes behind push through it.
function paintBox(e) {
  const { g, glow, opts, look } = e,
    { w, h, bg, ink, face, size } = opts
  const words = translate(e.words)
  const r = seed(look.seed)
  const rim = Math.round(h * 0.075)
  // Face: dull film, milky lettering, a painted steel rim, grime.
  g.globalCompositeOperation = 'source-over'
  g.fillStyle = '#26292a'
  g.fillRect(0, 0, w, h)
  g.fillStyle = '#3a3e3d'
  g.fillRect(2, 2, w - 4, h - 4)
  g.fillStyle = bg || '#122222'
  g.fillRect(rim, rim, w - rim * 2, h - rim * 2)
  g.fillStyle = '#0006'
  g.fillRect(rim, rim, w - rim * 2, 3)
  g.fillStyle = ink
  g.globalAlpha = 0.62
  letters(g, words, { w, h, face, size }, 0.84)
  g.globalAlpha = 1
  // Damp and dust settle along the bottom; a few runs and fingerprints.
  let grime = g.createLinearGradient(0, h * 0.45, 0, h)
  grime.addColorStop(0, '#2a1d0e00')
  grime.addColorStop(1, '#2a1d0e99')
  g.fillStyle = grime
  g.fillRect(0, 0, w, h)
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(${20 + r() * 30},${16 + r() * 20},10,${0.05 + r() * 0.18})`
    g.beginPath()
    g.ellipse(r() * w, h * (0.3 + r() * 0.75), 2 + r() * 18, 1 + r() * 7, 0, 0, Math.PI * 2)
    g.fill()
  }
  for (let i = 0; i < 9; i++) {
    const x = r() * w
    g.fillStyle = '#1a120a55'
    g.fillRect(x, rim, 1 + r() * 2, h * (0.2 + r() * 0.6))
  }
  g.strokeStyle = '#ffffff14'
  for (let i = 0; i < 26; i++) {
    g.lineWidth = r() * 1.2
    g.beginPath()
    const x = r() * w,
      y = r() * h
    g.moveTo(x, y)
    g.lineTo(x + (r() - 0.5) * 80, y + (r() - 0.5) * 10)
    g.stroke()
  }
  // Light through the face: lettering passes most of it, the film a little,
  // the rim none. Softened, as acrylic diffuses what it lets through.
  glow.globalCompositeOperation = 'source-over'
  glow.fillStyle = '#000'
  glow.fillRect(0, 0, w, h)
  glow.fillStyle = '#1c1c1c'
  glow.fillRect(rim, rim, w - rim * 2, h - rim * 2)
  glow.fillStyle = '#fff'
  glow.shadowColor = '#fff'
  glow.shadowBlur = h * 0.06
  letters(glow, words, { w, h, face, size }, 0.84)
  glow.shadowBlur = 0
  // The tubes behind: hot through the middle, falling off to the ends and the
  // corners, sometimes with one end burnt out.
  glow.globalCompositeOperation = 'multiply'
  const across = glow.createLinearGradient(0, 0, w, 0)
  const dead = look.dead
  for (let i = 0; i <= 10; i++) {
    const u = i / 10
    let k = 1 - 0.55 * Math.abs(2 * u - 1) ** 2
    if (dead) k *= Math.min(1, Math.max(0.14, (dead > 0 ? 0.78 - u : u - 0.22) * 4))
    const c = Math.round(255 * k)
    across.addColorStop(u, `rgb(${c},${c},${c})`)
  }
  glow.fillStyle = across
  glow.fillRect(0, 0, w, h)
  const down = glow.createLinearGradient(0, 0, 0, h)
  down.addColorStop(0, '#9a9a9a')
  down.addColorStop(0.45, '#ffffff')
  down.addColorStop(1, '#7a7a7a')
  glow.fillStyle = down
  glow.fillRect(0, 0, w, h)
  // Dead insects and dust inside the box, scratches in the film.
  for (let i = 0; i < 30; i++) {
    glow.fillStyle = `rgb(${90 + r() * 120 | 0},${90 + r() * 120 | 0},${90 + r() * 120 | 0})`
    glow.beginPath()
    glow.ellipse(r() * w, h * (0.55 + r() * 0.45), 2 + r() * 10, 1 + r() * 4, 0, 0, Math.PI * 2)
    glow.fill()
  }
  glow.globalCompositeOperation = 'source-over'
  e.map.needsUpdate = e.glowMap.needsUpdate = true
}
function paint(e) {
  if (e.glow) return paintBox(e)
  const { g, opts } = e,
    { w, h, bg, ink, border, face, size, wear } = opts
  const words = translate(e.words)
  g.clearRect(0, 0, w, h)
  if (bg) {
    g.fillStyle = bg
    g.fillRect(0, 0, w, h)
  }
  if (border) {
    g.lineWidth = 4
    g.strokeStyle = ink
    g.strokeRect(5, 5, w - 10, h - 10)
  }
  g.fillStyle = ink
  letters(g, words, { w, h, face, size })
  let r = seed(35)
  for (let i = 0; i < w * h * wear; i++) {
    g.clearRect(r() * w, r() * h, 1 + r() ** 4 * 5, r() * 2)
  }
  e.map.needsUpdate = true
}
export function relabel(fn) {
  translate = fn
  for (const e of signs) paint(e)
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
  const map = texture(g)
  const e = { g, words, map, opts: { w, h, bg, ink, border, face, size, wear } }
  signs.push(e)
  if (!lit) {
    paint(e)
    const opt = { map, transparent: !bg, alphaTest: 0.35, color }
    if (!color) delete opt.color
    return new T.MeshStandardMaterial({ ...opt, roughness: 0.8 })
  }
  // Each lightbox has its own age: brightness, a burnt-out end, a bad starter.
  let hash = 7
  for (const c of words) hash = Math.imul(hash ^ c.charCodeAt(0), 2654435761) >>> 0
  const r = seed(hash + boxes.length * 977)
  r()
  const look = {
    seed: hash,
    base: 0.6 + r() * 0.32,
    dead: r() < 0.22 ? (r() < 0.5 ? 1 : -1) : 0,
    flicker: r() < 0.3,
    phase: r() * 100,
  }
  e.look = look
  e.glow = canvas(w, h)
  e.glowMap = texture(e.glow)
  paint(e)
  // Aged acrylic: the light comes through a little warmer and greyer than the ink.
  const tint = new T.Color(ink).lerp(new T.Color(0xffe2b8), 0.25)
  const m = new T.MeshStandardMaterial({
    map,
    emissiveMap: e.glowMap,
    emissive: tint,
    emissiveIntensity: look.base,
    color: color ?? 0xffffff,
    roughness: 0.34,
    metalness: 0,
  })
  boxes.push({ m, look })
  return m
}
// Lightboxes run off the mains, with a battery that keeps them faintly lit
// when it is down. A few have a failing starter and drop out now and then.
const boxes = []
export function tickSigns(t, power, flashFX = true) {
  for (const { m, look } of boxes) {
    let k = look.base * power * (0.985 + 0.015 * Math.sin(t * 7.3 + look.phase))
    if (look.flicker) {
      const fit = Math.sin(t * 0.61 + look.phase) + Math.sin(t * 1.37 + look.phase * 2.3)
      if (fit > 1.45) k *= flashFX ? (Math.sin(t * 43 + look.phase) > -0.2 ? 0.18 : 1) : 0.6
    }
    m.emissiveIntensity = k
  }
}
// Self-lit surfaces. Each has a pattern, so up close it reads as a frosted
// tube, a moulded lens or a strip of diodes, and an HDR colour, so the bloom
// spreads it into the air instead of a flat block of colour.
const patterns = {}
function pattern(kind) {
  if (patterns[kind]) return patterns[kind]
  let g
  if (kind === 'tube') {
    // v runs along the tube. Blackened ends, bright phosphor, faint banding.
    g = canvas(32, 256)
    for (let y = 0; y < 256; y++) {
      const v = y / 255,
        end = Math.min(v, 1 - v),
        cap = end < 0.035,
        burn = Math.min(1, Math.max(0, (end - 0.035) / 0.09))
      let k = cap ? 0.08 : 0.32 + 0.68 * burn ** 0.6
      k *= 0.94 + 0.06 * Math.sin(y * 0.9)
      for (let x = 0; x < 32; x++) {
        const u = x / 31,
          core = 0.82 + 0.18 * Math.cos((u - 0.5) * Math.PI * 2)
        const c = Math.round(255 * Math.min(1, k * core))
        g.fillStyle = cap ? `rgb(${c},${c},${c})` : `rgb(${c},${c},${c})`
        g.fillRect(x, y, 1, 1)
      }
    }
  } else if (kind === 'lens') {
    // A moulded lens in a dark bezel: hot centre, dot-matrix diffuser, soft edge.
    g = canvas(64)
    g.fillStyle = '#0c0d0d'
    g.fillRect(0, 0, 64, 64)
    const grad = g.createRadialGradient(32, 30, 2, 32, 32, 34)
    grad.addColorStop(0, '#ffffff')
    grad.addColorStop(0.45, '#b8b8b8')
    grad.addColorStop(0.85, '#4a4a4a')
    grad.addColorStop(1, '#262626')
    g.fillStyle = grad
    g.beginPath()
    g.roundRect(6, 6, 52, 52, 9)
    g.fill()
    g.globalCompositeOperation = 'multiply'
    for (let y = 8; y < 58; y += 4)
      for (let x = 8; x < 58; x += 4) {
        g.fillStyle = '#9a9a9a'
        g.fillRect(x + 3, y, 1, 4)
        g.fillRect(x, y + 3, 4, 1)
      }
    g.globalCompositeOperation = 'source-over'
    g.fillStyle = '#ffffff30'
    g.fillRect(12, 10, 24, 3)
  } else if (kind === 'bar') {
    // A strip of diodes behind a frosted rail.
    g = canvas(256, 16)
    g.fillStyle = '#141515'
    g.fillRect(0, 0, 256, 16)
    for (let x = 2; x < 254; x += 8) {
      const grad = g.createRadialGradient(x + 3, 8, 0, x + 3, 8, 6)
      grad.addColorStop(0, '#fff')
      grad.addColorStop(1, '#5a5a5a')
      g.fillStyle = grad
      g.fillRect(x, 2, 6, 12)
    }
  } else {
    // 'ribbed': a caged emergency lamp, ribbed glass over a filament glow.
    g = canvas(64)
    const grad = g.createRadialGradient(32, 32, 1, 32, 32, 34)
    grad.addColorStop(0, '#fff')
    grad.addColorStop(0.35, '#c9c9c9')
    grad.addColorStop(1, '#3a3a3a')
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
    for (let y = 0; y < 64; y += 6) {
      g.fillStyle = '#00000055'
      g.fillRect(0, y, 64, 2)
      g.fillStyle = '#ffffff22'
      g.fillRect(0, y + 2, 64, 1)
    }
  }
  return (patterns[kind] = texture(g))
}
export function emitter(kind, color, strength = 3) {
  const m = new T.MeshBasicMaterial({ map: pattern(kind), color })
  m.color.multiplyScalar(strength)
  m.userData.base = new T.Color(color)
  m.userData.strength = strength
  return m
}
// Light thrown onto a nearby surface by a small emitter: an additive smudge.
let spillMap
export function spillMaterial(color, opacity = 0.5) {
  if (!spillMap) {
    const g = canvas(128),
      grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (const [r, a] of [
      [0, 0.9],
      [0.18, 0.5],
      [0.45, 0.16],
      [0.75, 0.04],
      [1, 0],
    ])
      grad.addColorStop(r, 'rgba(255,255,255,' + a + ')')
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
    spillMap = texture(g)
  }
  return new T.MeshBasicMaterial({
    map: spillMap,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: T.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
}
