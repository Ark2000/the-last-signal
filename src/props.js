import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { emitter } from './surfaces.js'

// One in-memory atlas shared by every metal surface, instrument and decal.
const BONE = 0,
  GREEN = 1,
  RUST = 2,
  IRON = 3,
  STEEL = 4,
  BLACK = 5,
  MESH = 6,
  STRIPE = 7,
  FORM = 8,
  WARNING = 9,
  TAG = 10,
  SCOPE = 11,
  METER = 12,
  KEYS = 13,
  GLASS = 14,
  COPPER = 15,
  LIME = 16,
  AMBER = 17,
  LINEN = 18
const PI = Math.PI,
  HALF = PI / 2
const vec = (x, y, z) => new T.Vector3(x, y, z)
function canvas(n) {
  const c = document.createElement('canvas')
  c.width = c.height = n
  return c.getContext('2d', { willReadFrequently: true })
}
function texture(ctx) {
  const t = new T.CanvasTexture(ctx.canvas)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}

// Multiscale dirt, with local rust around worn panel edges.
function finishes(random) {
  const ctx = canvas(1024)
  const blot = canvas(256)
  for (let size = 8; size <= 256; size *= 2) {
    const field = canvas(size),
      bits = field.createImageData(size, size)
    for (let i = 0; i < bits.data.length; i += 4) {
      const v = 255 * random()
      bits.data[i] = bits.data[i + 1] = bits.data[i + 2] = v
      bits.data[i + 3] = 255
    }
    field.putImageData(bits, 0, 0)
    blot.globalAlpha = size === 8 ? 1 : 0.36
    blot.drawImage(field.canvas, 0, 0, 256, 256)
  }
  const noise = blot.getImageData(0, 0, 256, 256).data
  const paint = ['#c7c1a6', '#526e66', '#bf572b', '#494e4d', '#a6acad', '#232627']
  const rect = (c, x, y, w, h) => {
    ctx.fillStyle = c
    ctx.fillRect(x, y, w, h)
  }
  const line = (c, w, ...pts) => {
    ctx.beginPath()
    for (let j = 0; j < pts.length; j += 2) ctx.lineTo(pts[j], pts[j + 1])
    ctx.strokeStyle = c
    ctx.lineWidth = w
    ctx.stroke()
  }
  const label = (c, text, x, y, h, font = 'Arial') => {
    ctx.font = 'bold ' + h + 'px ' + font
    ctx.fillStyle = c
    ctx.fillText(text, x, y, 248 - x)
  }
  const gradient = (colors, x = 0, y = 0, x2 = 256, y2 = 0) => {
    const g = ctx.createLinearGradient(x, y, x2, y2)
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c))
    return g
  }
  for (let k = 0; k < 16; k++) {
    ctx.save()
    ctx.translate(256 * (k % 4), 256 * (k >> 2))
    ctx.beginPath()
    ctx.rect(0, 0, 256, 256)
    ctx.clip()
    rect(paint[k] || '#282d2b', 0, 0, 256, 256)
    if (k === COPPER) rect('#955439', 0, 0, 256, 256)
    if (k < 6 || k === COPPER) {
      rect(gradient(['#10080055', '#dddbcf11', '#10080022', '#11090088'], 0, 0, 0, 256), 0, 0, 256, 256)
      for (let j = 0; j < 90; j++) {
        const x = random() * 256,
          y = random() * 256
        line(
          random() < 0.6 ? '#06050342' : '#fffde342',
          random() * 0.8,
          x,
          y,
          x + random() * 14 - 7,
          y + random() * 32 - 16,
        )
      }
      for (let j = 0; j < 70; j++) {
        const x = random() < 0.4 ? (random() < 0.5 ? 4 : 252) : random() * 256
        const y = x === 4 || x === 252 ? random() * 256 : random() < 0.5 ? 4 : 252
        for (let a = 0; a < 7; a++)
          rect(
            a % 2 ? '#3418089d' : '#705238ae',
            x + random() * 8 - 4,
            y + random() * 8 - 4,
            1 + random() * 4,
            1 + random() * 2,
          )
      }
      if (k === STEEL) for (let j = 0; j < 220; j++) rect('#dafaff22', 0, random() * 256, 256, random())
    }
    if (k === MESH) {
      for (let i = 0; i < 256; i += 9) {
        rect('#050909', 6, i + 2, 244, 5)
        rect('#767f75', 6, i + 7, 244, 1)
        for (let j = 10; j < 250; j += 14) rect('#303731', j, i + 1, 3, 5)
      }
    }
    if (k === STRIPE) {
      rect('#ce8627', 0, 0, 256, 256)
      for (let j = -48; j <= 284; j += 42) line('#191f20', 20, j, 0, j + 38, 256)
    }
    if (k === FORM) {
      rect('#c3bba2', 0, 0, 256, 256)
      label('#323c39', 'SUBJECT HISTORY', 14, 27, 18)
      rect('#343d39', 14, 34, 229, 2)
      for (let j = 47; j < 245; j += 10) {
        if (j % 50 === 37) continue
        rect('#6a6c65', 14, j, 5, 3)
        for (let x = 25; x < 120 + 100 * random(); x += 15) rect('#585952', x, j, 4 + 10 * random(), 3)
      }
      rect('#c4bca7', 160, 39, 88, 74)
      for (let j = 0; j < 11; j++)
        rect('#763b30', 163 + random() * 55, 49 + random() * 51, 5 + random() * 28, 2)
      ctx.translate(75, 198)
      ctx.rotate(-0.28)
      ctx.strokeStyle = '#853324'
      ctx.lineWidth = 3
      ctx.strokeRect(0, -21, 161, 26)
      label('#853324', 'RESTRICTED', 8, 0, 22)
    }
    if (k === WARNING) {
      rect('#dfd8bd', 0, 0, 256, 256)
      rect('#ba4e21', 5, 6, 246, 91)
      label('#191a16', 'CAUTION', 13, 79, 54)
      label('#1b241e', 'AUTHORIZED PERSONNEL', 12, 130, 21)
      label('#1b241e', 'SERVICE ACCESS ONLY', 12, 157, 21)
      for (let i = 0; i < 4; i++) rect('#36362f', 12, 172 + i * 14, 180 + random() * 60, 5)
    }
    if (k === TAG) {
      rect('#cec6aa', 0, 0, 256, 256)
      label('#17211e', 'ASSET   /   CONTROL', 12, 50, 32, 'monospace')
      for (let x = 12; x < 242; x += 3 + random() * 3) rect('#142421', x, 68, 1 + 3 * random(), 118)
      label('#1e2725', 'INTERNAL USE', 12, 232, 35, 'monospace')
    }
    if (k === SCOPE) {
      rect(gradient(['#05100e', '#123d33', '#091a1c'], 0, 0, 0, 256), 0, 0, 256, 256)
      for (let x = 8; x < 256; x += 16) {
        rect('#38716077', x, 38, 1, 187)
        if (x > 40 && x < 228) rect('#38716077', 8, x, 240, 1)
      }
      label('#56a890', 'CARRIER   /   LINE IN', 11, 24, 15, 'monospace')
      label('#68ad8f', 'LOSS OF SYNC', 11, 243, 14, 'monospace')
      ctx.shadowColor = '#54f4da'
      ctx.shadowBlur = 5
      ctx.beginPath()
      ctx.moveTo(6, 126)
      for (let x = 8; x < 248; x += 2) {
        const value =
          125 + Math.sin(x * 0.42) * (2 + Math.pow(Math.sin(x * 0.03), 10) * 47) + random() * 7
        ctx.lineTo(x, value)
      }
      ctx.strokeStyle = '#82d8b9'
      ctx.lineWidth = 1.8
      ctx.stroke()
      ctx.shadowBlur = 0
      for (let y = 0; y < 256; y += 3) rect('#030c10a0', 0, y, 256, 1)
    }
    if (k === METER) {
      rect('#c8b98e', 0, 0, 256, 256)
      for (let j = 0; j < 32; j++) {
        const a = 3.86 + (1.66 * j) / 31
        line(
          j > 26 ? '#a83119' : '#2f3025',
          3,
          128 + Math.cos(a) * 149,
          208 + Math.sin(a) * 149,
          128 + Math.cos(a) * 131,
          208 + Math.sin(a) * 131,
        )
      }
      line('#702111', 4, 128, 208, 189, 69)
      label('#252d27', 'V', 116, 167, 34)
      rect('#3f4034', 0, 209, 256, 47)
    }
    if (k === KEYS) {
      rect('#383931', 0, 0, 256, 256)
      for (let j = 0; j < 6; j++)
        for (let i = 0; i < 15; i++) {
          rect(i === 14 && j === 2 ? '#aa4127' : '#a39d85', 6 + 16.5 * i, 8 + j * 41, 13, 34)
          rect('#252721', 8 + 16.5 * i, 11 + j * 41, 4, 7)
        }
      rect('#999179', 65, 213, 102, 34)
    }
    if (k === GLASS) {
      // Opaque frost, backlit through cloudy immersion fluid.
      rect(gradient(['#020a0c', '#215456', '#246562', '#154543', '#071418']), 0, 0, 256, 256)
      ctx.save()
      ctx.shadowColor = '#051418'
      ctx.shadowBlur = 19
      ctx.fillStyle = '#081a1bce'
      for (const [x, y, rx, ry] of [
        [113, 65, 20, 20],
        [120, 132, 31, 52],
        [98, 206, 11, 56],
        [135, 211, 10, 65],
      ]) {
        ctx.beginPath()
        ctx.ellipse(x, y, rx, ry, 0.21, 0, PI * 2)
        ctx.fill()
      }
      ctx.restore()
      rect(gradient(['#6dffde55', '#598a8830', '#13262b55', '#010709d9'], 0, 0, 0, 256), 0, 0, 256, 256)
      for (let j = 0; j < 180; j++) {
        const x = random() * 256,
          y = random() * 256
        rect('#b1efd122', x, y, 0.5 + random() * 1.5, 1 + random() * 56)
      }
      rect('#bffff82c', 49, 0, 7, 256)
      rect('#bffff82c', 60, 0, 2, 256)
    }
    ctx.restore()
  }
  const atlas = ctx.getImageData(0, 0, 1024, 1024)
  for (let y = 0; y < 1024; y++)
    for (let x = 0; x < 1024; x++) {
      const k = (y >> 8) * 4 + (x >> 8)
      const i = (x + y * 1024) * 4
      const n = noise[((x + y * 256 + 761 * k) & 65535) * 4]
      const strength = k === SCOPE ? 0.14 : k === GLASS ? 0.56 : 0.37
      for (let c = 0; c < 3; c++) atlas.data[i + c] *= 1 + strength * ((n - 140) / 92)
    }
  ctx.putImageData(atlas, 0, 0)
  const map = texture(ctx)
  const cloth = canvas(512),
    sheet = cloth.createImageData(512, 512)
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++) {
      const i = (x + y * 512) * 4
      const n = noise[((x >> 1) + (y >> 1) * 256) * 4] / 255
      const v = noise[((x & 255) + (y & 255) * 256) * 4] / 255
      const dark = Math.min(
        1,
        Math.max(
          0,
          Math.max(
            1.26 - Math.hypot((x - 111) / 114, (y - 178) / 126),
            1.15 - Math.hypot((x - 409) / 98, (y - 295) / 64),
            0.9 - Math.hypot((x - 260) / 132, (y - 435) / 53),
          ) +
            0.78 * (n + v - 1),
        ),
      )
      const shade = 0.72 + 0.3 * n + 0.18 * v + 0.06 * random()
      sheet.data[i] = (194 - 94 * dark) * shade
      sheet.data[i + 1] = (190 - 151 * dark) * shade
      sheet.data[i + 2] = (165 - 131 * dark) * shade
      sheet.data[i + 3] = 255
    }
  cloth.putImageData(sheet, 0, 0)
  const enamel = new T.MeshStandardMaterial({ map, roughness: 0.61, metalness: 0.26 })
  const steel = new T.MeshStandardMaterial({ map, roughness: 0.39, metalness: 0.67 })
  const dull = new T.MeshStandardMaterial({ map, roughness: 0.87 })
  const screen = new T.MeshBasicMaterial({ map })
  const mats = Array(16).fill(enamel)
  for (const k of [STEEL, IRON, COPPER]) mats[k] = steel
  for (const k of [BLACK, FORM, TAG, WARNING]) mats[k] = dull
  mats[SCOPE] = screen
  mats[GLASS] = new T.MeshStandardMaterial({
    map,
    emissiveMap: map,
    emissive: 0xffffff,
    emissiveIntensity: 0.47,
    roughness: 0.22,
    metalness: 0.28,
  })
  mats[LIME] = emitter('lens', 0x76ebcb, 2.2)
  mats[AMBER] = emitter('lens', 0xff8e34, 2.4)
  screen.color.multiplyScalar(1.35)
  mats[LINEN] = new T.MeshStandardMaterial({ map: texture(cloth), roughness: 0.95, side: T.DoubleSide })
  return mats
}

export function makeProps() {
  let state = 1834
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const mats = finishes(random)
  const cache = new Map()
  function geometry(key, k, build) {
    key = key + '/' + k
    if (cache.has(key)) return cache.get(key)
    const geo = build()
    if (k < 16) {
      const uv = geo.attributes.uv
      for (let i = 0; i < uv.count; i++) {
        const u = (uv.getX(i) * 0.97 + 0.015 + (k % 4)) / 4
        const v = (uv.getY(i) * 0.97 + 0.015 + 3 - (k >> 2)) / 4
        uv.setXY(i, u, v)
      }
    }
    cache.set(key, geo)
    return geo
  }
  function group(parent, x = 0, y = 0, z = 0) {
    const g = new T.Group()
    g.position.set(x, y, z)
    if (parent) parent.add(g)
    return g
  }
  function part(g, geo, k, x, y, z) {
    const m = new T.Mesh(geo, mats[k])
    m.position.set(x, y, z)
    m.receiveShadow = m.castShadow = true
    g.add(m)
    return m
  }
  function box(g, k, x, y, z, w, h, d, r = 0) {
    const geo = r
      ? geometry(['b', w, h, d, r], k, () => new RoundedBoxGeometry(w, h, d, 1, r))
      : geometry('box', k, () => new T.BoxGeometry())
    const obj = part(g, geo, k, x, y, z)
    if (!r) obj.scale.set(w, h, d)
    return obj
  }
  function plate(g, k, x, y, z, w, h, pitch = 0, yaw = 0) {
    const o = part(
      g,
      geometry('plate', k, () => new T.PlaneGeometry()),
      k,
      x,
      y,
      z,
    )
    o.scale.set(w, h, 1)
    o.rotation.set(pitch, yaw, 0, 'YXZ')
    o.castShadow = false
    return o
  }
  function cyl(g, k, x, y, z, r, h, axis = 'y', s = 12) {
    const obj = part(
      g,
      geometry('c' + s, k, () => new T.CylinderGeometry(1, 1, 1, s)),
      k,
      x,
      y,
      z,
    )
    obj.scale.set(r, h, r)
    if (axis === 'x') obj.rotation.z = -HALF
    if (axis === 'z') obj.rotation.x = HALF
    return obj
  }
  function rod(g, k, r, a, b) {
    const A = vec(...a),
      B = vec(...b),
      center = A.clone().lerp(B, 0.5)
    const o = cyl(g, k, center.x, center.y, center.z, r, A.distanceTo(B), 'y', 8)
    o.quaternion.setFromUnitVectors(vec(0, 1, 0), B.sub(A).normalize())
    return o
  }
  function pipe(g, k, r, ...coords) {
    const geo = geometry(
      ['p', r, ...coords],
      k,
      () =>
        new T.TubeGeometry(
          new T.CatmullRomCurve3(coords.map((p) => vec(...p))),
          3 * (coords.length - 1),
          r,
          6,
          false,
        ),
    )
    return part(g, geo, k, 0, 0, 0)
  }
  const sides = [-1, 1]
  function wheels(g, x, z, r) {
    for (const a of sides)
      for (const b of sides) {
        const hub = group(g, a * x, 0, b * z)
        hub.rotation.y = a * b < 0 ? 0.22 : -0.45
        cyl(hub, BLACK, 0, r, 0, r, 0.046, 'x')
        cyl(hub, STEEL, 0, r, 0, r * 0.63, 0.053, 'x', 10)
        cyl(hub, IRON, 0, r, 0, r * 0.2, 0.075, 'x', 8)
        box(hub, IRON, a * 0.032, r * 1.6, 0, 0.011, r * 1.3, r)
        box(hub, STEEL, 0, r * 2.26, 0, 0.076, 0.021, r)
      }
  }
  function page(g, x, y, z, angle) {
    const p = plate(g, FORM, x, y, z, 0.21, 0.294, -HALF)
    p.rotation.z = angle
  }

  function gurney() {
    const g = group()
    wheels(g, 0.314, 0.746, 0.081)
    box(g, IRON, 0, 0.218, 0, 0.69, 0.048, 1.63, 0.017)
    box(g, BLACK, 0, 0.245, 0, 0.58, 0.016, 1.49)
    for (const s of sides) {
      rod(g, STEEL, 0.034, [0.284 * s, 0.23, -0.68], [0.284 * s, 0.725, 0.68])
      rod(g, STEEL, 0.034, [0.225 * s, 0.23, 0.68], [0.225 * s, 0.725, -0.68])
      cyl(g, IRON, 0.26 * s, 0.477, 0, 0.051, 0.132, 'x', 10)
      cyl(g, STEEL, 0, 0.73, 0.722 * s, 0.028, 0.72, 'x')
      pipe(
        g,
        STEEL,
        0.02,
        [-0.343, 0.72, s * 0.998],
        [-0.343, 0.979, s * 0.998],
        [-0.302, 1.027, s * 0.998],
        [0, 1.031, s * 0.998],
        [0.302, 1.027, s * 0.998],
        [0.343, 0.979, s * 0.998],
        [0.343, 0.72, s * 0.998],
      )
    }
    rod(g, IRON, 0.042, [0, 0.23, -0.51], [0, 0.53, 0.206])
    box(g, STEEL, 0, 0.755, 0, 0.715, 0.067, 1.879, 0.024)
    box(g, GREEN, 0, 0.833, 0, 0.712, 0.107, 1.859, 0.048)
    box(g, BONE, 0, 0.889, -0.715, 0.47, 0.061, 0.375, 0.03)
    for (const s of sides) rod(g, STEEL, 0.02, [s * 0.343, 0.72, -1.004], [s * 0.343, 0.72, 1.004])
    // A crumpled hanging edge with converging folds at the corners.
    const sheet = geometry('sheet', LINEN, () => {
      const surface = new T.PlaneGeometry(1, 1, 28, 38)
      const pos = surface.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const a = pos.getX(i) * 1.32,
          b = -pos.getY(i) * 2.22 + 0.198
        const side = Math.max(0, Math.abs(a) - 0.357),
          foot = Math.max(0, b - 0.932)
        const hem = Math.min(1, (side + foot) * 4)
        const folds = Math.sin(28 * b + Math.sin(7 * b) + a * 3) * 0.019 + Math.sin(51 * b) * 0.009
        const x = Math.sign(a) * (Math.min(Math.abs(a), 0.357) + Math.min(side, 0.04) + hem * folds)
        const z = Math.min(0.959, b) + foot * Math.sin(22 * a) * 0.042
        const pillow = Math.exp(-((b + 0.71) ** 2) * 39 - a * a * 13) * 0.086
        const lump = Math.exp(-a * a * 27 - b * b * 3) * 0.122
        const wrinkles =
          0.012 * Math.sin(20 * a + 9 * b) +
          0.007 * Math.sin(33 * a - 17 * b) +
          0.009 * Math.sin(9 * a - 26 * b)
        const y =
          0.921 +
          pillow +
          lump +
          wrinkles -
          Math.hypot(side, foot) * (0.97 + 0.23 * Math.sin(8 * b) + 0.13 * Math.sin(14 * a))
        pos.setXYZ(i, x, y, z)
      }
      surface.computeVertexNormals()
      return surface
    })
    part(g, sheet, LINEN, 0, 0, 0)
    return g
  }

  function chair() {
    const g = group()
    cyl(g, BLACK, 0, 0.185, 0, 0.059, 0.21)
    cyl(g, STEEL, 0, 0.335, 0, 0.035, 0.132)
    for (let i = 0; i < 5; i++) {
      const spoke = group(g)
      spoke.rotation.y = i * PI * 0.4
      box(spoke, IRON, 0, 0.107, 0.145, 0.052, 0.037, 0.29).rotation.x = 0.149
      cyl(spoke, BLACK, 0, 0.042, 0.27, 0.042, 0.055, 'x', 8)
    }
    box(g, IRON, 0, 0.402, 0, 0.409, 0.05, 0.39)
    box(g, GREEN, 0, 0.472, 0, 0.52, 0.119, 0.515, 0.054)
    box(g, BLACK, 0, 0.477, 0, 0.519, 0.009, 0.517)
    box(g, IRON, 0, 0.686, -0.26, 0.093, 0.585, 0.043).rotation.x = -0.087
    box(g, GREEN, 0, 0.819, -0.257, 0.478, 0.406, 0.114, 0.049).rotation.x = -0.099
    box(g, BLACK, 0, 0.803, -0.311, 0.388, 0.337, 0.028, 0.014).rotation.x = -0.098
    for (const s of sides) {
      pipe(
        g,
        STEEL,
        0.017,
        [s * 0.149, 0.403, -0.114],
        [s * 0.286, 0.41, -0.114],
        [s * 0.289, 0.655, -0.12],
        [s * 0.289, 0.68, -0.057],
        [s * 0.289, 0.68, 0.173],
      )
      box(g, BLACK, s * 0.29, 0.697, 0.037, 0.069, 0.044, 0.32, 0.02)
    }
    return g
  }

  function desk() {
    const g = group()
    for (const s of sides) {
      box(g, IRON, 0.7 * s, 0.055, 0, 0.39, 0.11, 0.661)
      box(g, GREEN, 0.7 * s, 0.409, 0, 0.421, 0.648, 0.701, 0.016)
      for (let i = 0; i < 3; i++) {
        const y = 0.202 + i * 0.211
        const z = i === 1 && s > 0 ? 0.414 : 0.353
        box(g, IRON, 0.7 * s, y, z - 0.047, 0.357, 0.18, 0.106)
        box(g, GREEN, 0.7 * s, y, z, 0.39, 0.195, 0.027)
        box(g, STEEL, 0.7 * s, y + 0.033, z + 0.026, 0.157, 0.026, 0.039)
        if (i === 2) plate(g, TAG, 0.7 * s, y - 0.029, z + 0.015, 0.081, 0.033)
      }
    }
    box(g, IRON, 0, 0.46, -0.309, 1.63, 0.418, 0.061)
    box(g, IRON, 0, 0.739, 0, 1.9, 0.067, 0.8, 0.018)
    box(g, BONE, 0, 0.778, 0, 1.889, 0.023, 0.79)
    const crt = group(g, -0.244, 0.798, -0.118)
    crt.rotation.y = 0.137
    box(crt, IRON, 0, 0.042, 0, 0.418, 0.11, 0.32, 0.023)
    box(crt, BONE, 0, 0.283, -0.055, 0.423, 0.362, 0.335, 0.035)
    box(crt, BONE, 0, 0.281, 0.107, 0.53, 0.441, 0.187, 0.023)
    box(crt, IRON, -0.017, 0.295, 0.198, 0.447, 0.337, 0.028, 0.012)
    box(crt, BLACK, -0.017, 0.295, 0.211, 0.436, 0.324, 0.019, 0.01)
    plate(crt, SCOPE, -0.017, 0.295, 0.222, 0.398, 0.296)
    box(crt, LIME, 0.168, 0.094, 0.204, 0.033, 0.008, 0.01)
    for (let i = 0; i < 2; i++) cyl(crt, BLACK, 0.232, 0.157 + 0.053 * i, 0.204, 0.017, 0.024, 'z', 8)
    for (const s of sides) plate(crt, MESH, 0.213 * s, 0.297, -0.063, 0.217, 0.185, 0, s * HALF)
    const key = group(g, -0.248, 0.817, 0.258)
    key.rotation.y = 0.026
    key.rotation.x = 0.098
    box(key, BONE, 0, 0, 0, 0.506, 0.042, 0.177, 0.012)
    plate(key, KEYS, 0, 0.022, 0, 0.488, 0.156, -HALF)
    pipe(
      g,
      BLACK,
      0.006,
      [-0.483, 0.815, 0.226],
      [-0.645, 0.801, 0.092],
      [-0.619, 0.81, -0.227],
      [-0.456, 0.914, -0.303],
    )
    box(g, RUST, 0.478, 0.807, -0.166, 0.265, 0.033, 0.321)
    for (let i = 0; i < 4; i++)
      page(
        g,
        0.508 + random() * 0.055,
        0.825 + i * 0.002,
        -0.183 + random() * 0.05,
        random() * 0.32 - 0.16,
      )
    page(g, 0.393, 0.793, 0.197, 0.32)
    page(g, 0.235, 0.796, 0.151, -0.244)
    cyl(g, BONE, 0.737, 0.863, 0.128, 0.057, 0.143)
    cyl(g, BLACK, 0.737, 0.935, 0.128, 0.049, 0.003)
    pipe(
      g,
      BONE,
      0.012,
      [0.789, 0.906, 0.128],
      [0.851, 0.897, 0.128],
      [0.848, 0.845, 0.128],
      [0.789, 0.83, 0.128],
    )
    return g
  }

  function locker() {
    const g = group()
    box(g, IRON, 0, 0.062, 0, 1.505, 0.122, 0.523)
    box(g, GREEN, 0, 1.086, -0.027, 1.545, 1.967, 0.52, 0.02)
    box(g, BLACK, 0, 1.081, 0.232, 1.501, 1.918, 0.023)
    box(g, GREEN, 0, 2.096, 0, 1.55, 0.071, 0.591, 0.016)
    for (let i = -1; i <= 1; i++) {
      const door = group(g, 0.502 * i - 0.24, 1.08, 0.255)
      if (i === 0) door.rotation.y = -0.276
      box(door, GREEN, 0.239, 0, 0, 0.482, 1.901, 0.053, 0.008)
      for (const s of sides) {
        for (let j = 0; j < 5; j++) {
          const y = s * 0.702 + j * 0.031
          box(door, BLACK, 0.239, y, 0.025, 0.292, 0.015, 0.01)
          box(door, GREEN, 0.239, y + 0.011, 0.032, 0.297, 0.013, 0.014).rotation.x = -0.28
        }
        box(door, IRON, 0, s * 0.612, 0.013, 0.019, 0.109, 0.039)
      }
      box(door, IRON, 0.394, 0.014, 0.026, 0.101, 0.232, 0.019)
      box(door, BLACK, 0.395, 0.028, 0.035, 0.061, 0.165, 0.012)
      box(door, STEEL, 0.398, 0.034, 0.054, 0.019, 0.133, 0.034)
      cyl(door, STEEL, 0.396, -0.077, 0.041, 0.016, 0.019, 'z', 8)
      box(door, IRON, 0.239, 0.518, 0.032, 0.162, 0.085, 0.016)
      plate(door, TAG, 0.239, 0.518, 0.041, 0.148, 0.067)
      if (i === -1) plate(door, WARNING, 0.233, 0.193, 0.029, 0.267, 0.153).rotation.z = 0.074
    }
    return g
  }

  function rack() {
    const g = group()
    box(g, IRON, 0, 1.112, -0.058, 1.029, 2.21, 0.727, 0.017)
    box(g, BLACK, 0, 1.125, 0.302, 0.946, 2.033, 0.031)
    for (const s of sides) {
      box(g, STEEL, s * 0.484, 1.151, 0.34, 0.05, 2.145, 0.078)
      plate(g, MESH, s * 0.516, 1.484, -0.046, 0.566, 0.948, 0, s * HALF)
      box(g, IRON, 0, 1.138 + s * 1.061, 0, 1.047, 0.143, 0.823, 0.018)
    }
    for (let i = 0; i < 8; i++) {
      const y = 0.271 + 0.241 * i
      box(g, i === 6 ? GREEN : IRON, 0, y, 0.343, 0.881, 0.218, 0.091)
      for (const s of sides) box(g, STEEL, s * 0.408, y, 0.398, 0.023, 0.145, 0.046)
      if (i === 6 || i === 3) {
        plate(g, METER, -0.249, y, 0.39, 0.166, 0.137)
        plate(g, METER, -0.057, y, 0.39, 0.166, 0.137)
        for (let n = 0; n < 4; n++) cyl(g, BLACK, 0.09 + 0.078 * n, y, 0.403, 0.027, 0.044, 'z', 8)
      } else {
        plate(g, MESH, -0.106, y, 0.39, 0.541, 0.155)
        box(g, BLACK, 0.285, y, 0.389, 0.197, 0.123, 0.023)
        for (let n = 0; n < 5; n++)
          box(
            g,
            random() < 0.45 ? LIME : n === 0 ? AMBER : GREEN,
            0.221 + 0.032 * n,
            y + 0.021,
            0.403,
            0.017,
            0.013,
            0.01,
          )
        for (let n = 0; n < 4; n++) box(g, IRON, 0.231 + 0.039 * n, y - 0.022, 0.408, 0.028, 0.019, 0.02)
      }
    }
    for (let i = 0; i < 3; i++) {
      const y = 1.37 - i * 0.24,
        x = -0.31 + 0.083 * i
      pipe(
        g,
        i === 1 ? RUST : BLACK,
        0.009,
        [x, y, 0.38],
        [x, y, 0.443],
        [x + 0.03, y - 0.292, 0.451],
        [0.067, y - 0.35 - i * 0.04, 0.442],
        [0.122, y - 0.242, 0.378],
      )
    }
    plate(g, TAG, 0, 2.199, 0.414, 0.241, 0.077)
    return g
  }

  function crate() {
    const g = group()
    box(g, GREEN, 0, 0.394, 0, 0.773, 0.719, 0.763, 0.044)
    box(g, BLACK, 0, 0.626, 0, 0.791, 0.029, 0.781)
    box(g, GREEN, 0, 0.711, 0, 0.797, 0.145, 0.789, 0.033)
    for (const s of sides) {
      for (const r of sides) {
        box(g, IRON, s * 0.344, 0.411, r * 0.341, 0.111, 0.806, 0.114, 0.013)
        box(g, STEEL, s * 0.344, 0.067, r * 0.341, 0.135, 0.108, 0.132)
        box(g, STEEL, s * 0.344, 0.754, r * 0.341, 0.135, 0.124, 0.132)
        box(g, IRON, 0.228 * s, 0.411, 0.386 * r, 0.055, 0.774, 0.023)
        box(g, STEEL, 0.228 * s, 0.617, 0.395 * r, 0.083, 0.153, 0.047)
        box(g, IRON, 0.228 * s, 0.611, 0.417 * r, 0.047, 0.091, 0.012)
      }
      box(g, BLACK, 0.383 * s, 0.491, 0, 0.025, 0.176, 0.347)
      box(g, STEEL, 0.402 * s, 0.489, 0, 0.028, 0.039, 0.291)
      plate(g, TAG, 0, 0.242, 0.383 * s, 0.281, 0.109, 0, s < 0 ? PI : 0)
      plate(g, STRIPE, 0, 0.695, 0.396 * s, 0.348, 0.055, 0, s < 0 ? PI : 0)
      box(g, IRON, s * 0.229, 0.79, 0, 0.062, 0.029, 0.766)
    }
    plate(g, WARNING, 0, 0.786, 0, 0.287, 0.154, -HALF).rotation.z = 0.14
    return g
  }

  function generator() {
    const g = group()
    box(g, IRON, 0, 0.128, 0, 2.784, 0.251, 1.433, 0.039)
    for (const s of sides) {
      plate(g, STRIPE, 0, 0.167, 0.718 * s, 2.614, 0.101, 0, s < 0 ? PI : 0)
      box(g, GREEN, 0.82 * s, 0.366, 0, 0.997, 0.231, 1.28)
      box(g, STEEL, 0.82 * s, 0.475, 0, 1.016, 0.076, 1.32)
    }
    cyl(g, IRON, -0.212, 0.968, 0, 0.505, 2.183, 'x', 24)
    for (let i = 0; i < 11; i++)
      cyl(g, i % 2 === 0 ? GREEN : IRON, -0.963 + i * 0.129, 0.966, 0, 0.557, 0.061, 'x', 20)
    for (const side of sides) {
      const x = side < 0 ? -1.13 : 0.46
      cyl(g, RUST, x, 0.966, 0, 0.627, 0.233, 'x', 24)
      for (const s of sides) cyl(g, STEEL, x + 0.109 * s, 0.966, 0, 0.641, 0.033, 'x', 24)
      for (let i = 0; i < 12; i++) {
        const a = (i * PI) / 6
        cyl(g, IRON, x, 0.966 + 0.575 * Math.cos(a), 0.575 * Math.sin(a), 0.034, 0.315, 'x', 6)
      }
    }
    cyl(g, BLACK, -1.256, 0.966, 0, 0.464, 0.1, 'x', 24)
    cyl(g, IRON, -1.318, 0.966, 0, 0.272, 0.089, 'x', 16)
    cyl(g, GREEN, -1.367, 0.966, 0, 0.206, 0.035, 'x', 16)
    for (let i = 0; i < 6; i++) {
      const a = (PI * i) / 3
      cyl(g, STEEL, -1.382, 0.966 + 0.168 * Math.cos(a), 0.168 * Math.sin(a), 0.017, 0.027, 'x', 6)
    }
    cyl(g, IRON, -1.382, 0.966, 0, 0.071, 0.033, 'x', 10)
    box(g, GREEN, 0.972, 1.058, 0, 0.772, 1.286, 1.183, 0.067)
    box(g, IRON, 0.972, 1.704, 0, 0.802, 0.092, 1.211, 0.025)
    plate(g, MESH, 1.361, 1.101, 0, 0.897, 0.815, 0, HALF)
    box(g, IRON, 0.979, 1.216, 0.599, 0.643, 0.683, 0.109, 0.019)
    plate(g, METER, 0.843, 1.392, 0.658, 0.252, 0.18)
    plate(g, METER, 1.121, 1.392, 0.658, 0.252, 0.18)
    plate(g, WARNING, 0.99, 0.709, 0.597, 0.376, 0.21)
    for (let i = 0; i < 5; i++) {
      cyl(g, BLACK, 0.767 + i * 0.103, 1.154, 0.67, 0.036, 0.058, 'z', 8)
      box(g, i === 0 ? AMBER : GREEN, 0.767 + i * 0.103, 1.015, 0.664, 0.039, 0.026, 0.02)
    }
    for (let j = 0; j < 3; j++) {
      const z = 0.254 - j * 0.29
      pipe(
        g,
        j === 0 ? COPPER : IRON,
        0.053,
        [-0.74, 1.277, z],
        [-0.74, 1.709, z],
        [-0.614, 1.808, z],
        [0.173, 1.808, z],
        [0.353, 1.673, z],
        [0.353, 1.314, z],
      )
      for (const x of [-0.474, 0.069]) cyl(g, STEEL, x, 1.808, z, 0.068, 0.057, 'x')
    }
    box(g, GREEN, -0.373, 1.895, -0.039, 1.27, 0.168, 0.819, 0.032)
    plate(g, TAG, -0.379, 1.892, 0.374, 0.264, 0.099)
    plate(g, MESH, -0.379, 1.981, -0.039, 1.066, 0.629, -HALF)
    for (const s of sides) box(g, STEEL, -0.379 + s * 0.346, 1.986, -0.039, 0.041, 0.019, 0.652)
    for (let i = 0; i < 3; i++) {
      const x = -0.934 + 0.111 * i
      pipe(
        g,
        i === 1 ? COPPER : BLACK,
        0.027,
        [x, 0.519, 0.21],
        [x, 0.681 - i * 0.051, 0.611],
        [x + 0.215, 0.865 - i * 0.083, 0.652],
        [0.463, 0.908 - i * 0.061, 0.656],
        [0.652, 0.865 - i * 0.066, 0.527],
      )
    }
    for (const x of [-0.269, 0.254]) box(g, STEEL, x, 0.817, 0.653, 0.038, 0.249, 0.094)
    return g
  }

  function tank() {
    const g = group()
    cyl(g, IRON, 0, 1.39, 0, 0.551, 2.634, 'y', 24)
    for (const s of sides) {
      cyl(g, GREEN, 0, 1.46 + s * 1.14, 0, 0.674, 0.392, 'y', 24)
      cyl(g, IRON, 0, 1.46 + s * 1.374, 0, 0.716, 0.169, 'y', 24)
      cyl(g, STEEL, 0, 1.46 + s * 0.947, 0, 0.651, 0.081, 'y', 24)
      cyl(g, RUST, 0, 1.46 + s * 1.027, 0, 0.69, 0.084, 'y', 24)
      for (let i = 0; i < 12; i++) {
        const clamp = group(g)
        clamp.rotation.y = (PI * (i + 0.5)) / 6
        box(clamp, IRON, 0, 1.46 + 1.235 * s, 0.666, 0.077, 0.272, 0.062)
        cyl(clamp, STEEL, 0, 1.46 + 1.192 * s, 0.693, 0.021, 0.037, 'z', 6)
      }
      const mount = group(g)
      mount.rotation.y = 1.106 * s
      box(mount, IRON, 0, 1.458, 0.565, 0.114, 1.941, 0.139, 0.024)
      box(mount, STEEL, 0, 1.458, 0.64, 0.043, 1.899, 0.024)
      cyl(g, COPPER, s * 0.624, 1.457, -0.17, 0.058, 2.1)
      cyl(g, BLACK, s * 0.505, 1.457, -0.386, 0.08, 2.1)
      for (let i = 0; i < 3; i++) cyl(g, STEEL, s * 0.624, 0.639 + i * 0.79, -0.17, 0.077, 0.092)
    }
    const frost = geometry(
      'frost',
      GLASS,
      () => new T.CylinderGeometry(0.594, 0.594, 1.88, 18, 1, true, -1.103, 2.206),
    )
    part(g, frost, GLASS, 0, 1.46, 0)
    for (const y of [0.584, 2.336]) {
      box(g, IRON, 0, y, 0.597, 0.371, 0.061, 0.057)
      box(g, LIME, 0, y, 0.626, 0.307, 0.017, 0.012)
    }
    const panel = group(g)
    panel.rotation.y = -1.05
    box(panel, IRON, 0, 1.301, 0.63, 0.246, 0.543, 0.139, 0.018)
    plate(panel, SCOPE, 0, 1.432, 0.701, 0.204, 0.158)
    plate(panel, WARNING, 0, 1.133, 0.701, 0.182, 0.121)
    for (let i = 0; i < 4; i++)
      box(panel, i < 2 ? AMBER : GREEN, -0.064 + 0.041 * i, 1.267, 0.707, 0.027, 0.026, 0.021)
    pipe(
      g,
      BLACK,
      0.027,
      [-0.626, 1.173, 0.301],
      [-0.673, 0.99, 0.175],
      [-0.656, 0.647, 0.068],
      [-0.453, 0.484, 0.119],
    )
    return g
  }

  function reel() {
    const g = group()
    box(g, IRON, 0, 0.064, 0, 0.818, 0.122, 0.577, 0.022)
    box(g, GREEN, 0, 0.426, -0.029, 0.756, 0.706, 0.474, 0.014)
    plate(g, MESH, 0, 0.416, 0.209, 0.613, 0.413)
    box(g, STEEL, 0, 0.765, 0, 0.834, 0.048, 0.554)
    box(g, IRON, 0, 1.238, -0.042, 0.84, 0.916, 0.49, 0.027)
    box(g, BONE, 0, 1.253, 0.182, 0.789, 0.826, 0.08, 0.017)
    for (const s of sides) {
      const hub = group(g, 0.193 * s, 1.444, 0.222)
      hub.rotation.z = s * 0.456 + 0.22
      cyl(hub, IRON, 0, 0, 0.012, 0.171, 0.022, 'z', 24)
      cyl(hub, BLACK, 0, 0, 0.033, s > 0 ? 0.123 : 0.147, 0.029, 'z', 24)
      const rim = geometry('spool', STEEL, () => new T.RingGeometry(0.146, 0.171, 24))
      part(hub, rim, STEEL, 0, 0, 0.053)
      for (let i = 0; i < 3; i++) {
        const a = (PI * i * 2) / 3
        box(hub, STEEL, 0.091 * Math.cos(a), 0.091 * Math.sin(a), 0.052, 0.153, 0.045, 0.009).rotation.z =
          a
      }
      cyl(hub, STEEL, 0, 0, 0.054, 0.065, 0.019, 'z', 16)
      cyl(hub, IRON, 0, 0, 0.064, 0.024, 0.019, 'z', 8)
      cyl(g, IRON, 0.197 * s, 1.194, 0.242, 0.034, 0.044, 'z')
      rod(g, BLACK, 0.006, [0.32 * s, 1.417, 0.249], [0.214 * s, 1.166, 0.249])
      box(g, IRON, 0.176 * s, 0.986, 0.226, 0.301, 0.176, 0.034)
      plate(g, METER, 0.176 * s, 0.989, 0.245, 0.276, 0.126)
      cyl(g, BLACK, 0.32 * s, 1.152, 0.236, 0.044, 0.043, 'z', 12)
      cyl(g, STEEL, 0.32 * s, 1.152, 0.261, 0.025, 0.012, 'z', 12)
    }
    box(g, BLACK, 0, 1.163, 0.244, 0.431, 0.014, 0.013)
    box(g, IRON, 0, 1.197, 0.241, 0.218, 0.11, 0.053, 0.011)
    box(g, BLACK, 0, 1.103, 0.227, 0.383, 0.07, 0.021)
    for (let i = 0; i < 6; i++)
      box(g, i === 0 ? RUST : i === 4 ? AMBER : BONE, -0.153 + 0.061 * i, 1.104, 0.25, 0.05, 0.041, 0.039)
    return g
  }

  function cart() {
    const g = group()
    wheels(g, 0.375, 0.189, 0.054)
    for (const s of sides)
      pipe(
        g,
        STEEL,
        0.019,
        [s * 0.375, 0.122, -0.189],
        [s * 0.375, 0.858, -0.189],
        [s * 0.375, 0.991, -0.16],
        [s * 0.375, 0.998, 0],
        [s * 0.375, 0.991, 0.16],
        [s * 0.375, 0.858, 0.189],
        [s * 0.375, 0.122, 0.189],
      )
    for (let i = 0; i < 3; i++) {
      const y = 0.179 + i * 0.326
      box(g, STEEL, 0, y, 0, 0.804, 0.044, 0.448, 0.012)
      box(g, GREEN, 0, y + 0.025, 0, 0.763, 0.012, 0.407)
      for (const s of sides) box(g, STEEL, 0, y + 0.048, s * 0.215, 0.791, 0.057, 0.015)
    }
    box(g, BONE, -0.121, 0.276, 0, 0.436, 0.132, 0.272, 0.022)
    plate(g, TAG, -0.121, 0.281, 0.138, 0.218, 0.074)
    for (let i = 0; i < 2; i++) {
      cyl(g, IRON, -0.167 + i * 0.31, 0.621, 0, 0.106, 0.177)
      cyl(g, STEEL, -0.167 + i * 0.31, 0.715, 0, 0.113, 0.028)
    }
    for (let i = 0; i < 5; i++) {
      const x = 0.156 + (i % 2) * 0.096,
        z = -0.111 + Math.floor(i / 2) * 0.101
      cyl(g, i < 3 ? COPPER : GREEN, x, 0.911, z, 0.044, 0.096, 'y', 10)
      cyl(g, BONE, x, 0.912, z, 0.045, 0.049, 'y', 10)
      cyl(g, BLACK, x, 0.975, z, 0.026, 0.034, 'y', 10)
    }
    box(g, IRON, -0.147, 0.872, -0.008, 0.26, 0.015, 0.323)
    page(g, -0.148, 0.882, -0.009, 0.036)
    return g
  }

  function scatter() {
    const g = group()
    for (let i = 0; i < 6; i++)
      page(g, 0.8 * (random() - 0.5), 0.004 + 0.002 * i, 0.413 * (random() - 0.5), random() * 6)
    for (let i = 0; i < 6; i++)
      box(
        g,
        i % 2 ? IRON : BLACK,
        random() - 0.5,
        0.017,
        0.689 * (random() - 0.5),
        0.026 + random() * 0.062,
        0.024,
        0.022,
      ).rotation.y = PI * random()
    return g
  }
  function lift() {
    const g = group()
    box(g, BLACK, 0, 1.65, -0.145, 3.442, 3.298, 0.21)
    box(g, IRON, 0, 0.039, 0.077, 3.493, 0.078, 0.332)
    box(g, STEEL, 0, 0.082, 0.086, 2.531, 0.019, 0.322)
    for (let i = 0; i < 3; i++) box(g, BLACK, 0, 0.091, 0.088 + 0.041 * i, 2.412, 0.006, 0.016)
    plate(g, STRIPE, 0, 0.096, 0.218, 2.405, 0.052, -HALF)
    for (const s of sides) {
      const leaf = group(g, s * 0.624, 0, 0)
      box(leaf, IRON, 0, 1.406, -0.018, 1.222, 2.638, 0.076, 0.018)
      box(leaf, BONE, 0, 1.414, 0.017, 1.136, 2.573, 0.043, 0.018)
      box(leaf, STEEL, -s * 0.589, 1.406, 0.032, 0.039, 2.631, 0.044)
      box(leaf, RUST, -s * 0.519, 1.406, 0.041, 0.067, 2.585, 0.013)
      box(leaf, GREEN, s * 0.039, 0.946, 0.041, 1.053, 0.322, 0.012)
      box(leaf, GREEN, s * 0.039, 1.207, 0.041, 1.053, 0.055, 0.012)
      box(leaf, IRON, s * 0.039, 0.314, 0.046, 1.045, 0.338, 0.037, 0.013)
      plate(leaf, MESH, s * 0.039, 0.314, 0.066, 0.963, 0.267)
      box(leaf, IRON, -s * 0.115, 1.884, 0.055, 0.566, 0.764, 0.038, 0.015)
      box(leaf, STEEL, -s * 0.115, 1.884, 0.077, 0.506, 0.704, 0.028, 0.013)
      box(leaf, BLACK, -s * 0.115, 1.884, 0.091, 0.438, 0.633, 0.012)
      for (let i = 0; i < 8; i++)
        box(leaf, IRON, -s * 0.115, 1.612 + i * 0.078, 0.104, 0.443, 0.022, 0.025).rotation.x = -0.316
      for (let i = 0; i < 3; i++)
        box(leaf, STEEL, s * (0.258 + 0.097 * i), 1.955, 0.045, 0.039, 0.964, 0.021)
      for (let x of [-0.41, 0.479])
        for (let y of [0.594, 2.553]) cyl(leaf, IRON, s * x, y, 0.046, 0.019, 0.017, 'z', 6)
      if (s < 0) plate(leaf, WARNING, 0.06, 1.355, 0.041, 0.329, 0.164)
      if (s > 0) plate(leaf, TAG, -0.162, 1.361, 0.041, 0.231, 0.085)

      // Recessed track, brushed inner seal, painted external uprights.
      box(g, IRON, s * 1.493, 1.389, -0.018, 0.464, 2.767, 0.452, 0.031)
      box(g, STEEL, s * 1.273, 1.398, 0.113, 0.079, 2.704, 0.229)
      box(g, RUST, s * 1.347, 1.398, 0.174, 0.064, 2.705, 0.096)
      box(g, GREEN, s * 1.557, 1.396, 0.134, 0.344, 2.727, 0.187, 0.022)
      box(g, BLACK, s * 1.576, 1.413, 0.228, 0.051, 2.274, 0.014)
      for (let i = 0; i < 4; i++) box(g, STEEL, s * 1.551, 0.288 + i * 0.751, 0.232, 0.327, 0.065, 0.031)
      box(g, IRON, s * 1.548, 1.369, 0.227, 0.217, 0.49, 0.043, 0.02)
      for (let i = 0; i < 3; i++)
        box(g, i === 0 ? AMBER : BLACK, s * 1.547, 1.264 + i * 0.101, 0.248, 0.124, 0.042, 0.004)
    }
    box(g, IRON, 0, 3.018, -0.008, 3.496, 0.599, 0.474, 0.042)
    box(g, GREEN, 0, 3.035, 0.192, 3.304, 0.436, 0.091, 0.032)
    box(g, STEEL, 0, 2.779, 0.214, 3.451, 0.054, 0.064)
    box(g, BLACK, 0, 3.039, 0.233, 0.716, 0.349, 0.021)
    box(g, AMBER, 0, 3.019, 0.245, 0.047, 0.229, 0.008)
    for (const s of sides) {
      box(g, AMBER, s * 0.048, 3.072, 0.245, 0.049, 0.167, 0.008).rotation.z = s * 0.788
      plate(g, MESH, s * 1.096, 3.037, 0.239, 0.895, 0.232)
      for (let i = 0; i < 3; i++) box(g, IRON, s * (0.904 + 0.18 * i), 3.037, 0.241, 0.032, 0.276, 0.014)
      cyl(g, STEEL, s * 0.523, 3.037, 0.238, 0.066, 0.014, 'z')
      cyl(g, AMBER, s * 0.523, 3.037, 0.245, 0.043, 0.008, 'z')
    }
    return g
  }
  function speaker() {
    const g = group()
    box(g, IRON, 0, 0.4, 0.024, 0.56, 0.8, 0.048, 0.018)
    box(g, GREEN, 0, 0.4, 0.065, 0.522, 0.766, 0.094, 0.024)
    box(g, BLACK, 0, 0.4, 0.109, 0.504, 0.744, 0.017, 0.008)
    box(g, BONE, 0, 0.4, 0.117, 0.492, 0.728, 0.017, 0.008)
    for (const s of sides) {
      for (const y of [0.064, 0.736]) {
        cyl(g, IRON, s * 0.214, y, 0.128, 0.012, 0.009, 'z', 8)
        box(g, BLACK, s * 0.214, y, 0.133, 0.016, 0.003, 0.002).rotation.z = s * 0.38
      }
      for (let i = 0; i < 6; i++) box(g, IRON, s * 0.262, 0.271 + i * 0.046, 0.073, 0.006, 0.023, 0.046)
    }
    // Recessed woven mesh behind a bolted guard.
    cyl(g, IRON, 0, 0.514, 0.134, 0.209, 0.023, 'z', 32)
    cyl(g, STEEL, 0, 0.514, 0.147, 0.193, 0.014, 'z', 32)
    cyl(g, BLACK, 0, 0.514, 0.155, 0.178, 0.012, 'z', 32)
    const grille = geometry('grille', MESH, () => new T.CircleGeometry(0.16, 32))
    part(g, grille, MESH, 0, 0.514, 0.162)
    for (let i = 0; i < 8; i++) {
      const a = (PI * (i + 0.5)) / 4
      cyl(g, IRON, 0.185 * Math.cos(a), 0.514 + 0.185 * Math.sin(a), 0.156, 0.008, 0.007, 'z', 6)
    }
    for (let i = -4; i <= 4; i++) {
      const dy = i * 0.034
      box(g, IRON, 0, 0.514 + dy, 0.165, 2 * Math.sqrt(0.165 ** 2 - dy ** 2), 0.013, 0.014).rotation.x =
        -0.23
    }
    box(g, IRON, 0, 0.173, 0.131, 0.44, 0.208, 0.014, 0.007)
    plate(g, STRIPE, 0, 0.248, 0.14, 0.416, 0.033)
    box(g, BLACK, -0.092, 0.153, 0.14, 0.197, 0.134, 0.023, 0.008)
    plate(g, METER, -0.092, 0.155, 0.153, 0.178, 0.112)
    box(g, STEEL, 0.075, 0.154, 0.139, 0.089, 0.122, 0.018)
    box(g, BLACK, 0.075, 0.154, 0.149, 0.078, 0.108, 0.019)
    const rocker = group(g, 0.075, 0.153, 0.164)
    rocker.rotation.x = -0.25
    box(rocker, RUST, 0, 0, 0, 0.062, 0.092, 0.025, 0.009)
    box(rocker, AMBER, 0, 0.022, 0.013, 0.042, 0.014, 0.002)
    cyl(g, BLACK, 0.165, 0.169, 0.146, 0.035, 0.025, 'z', 16)
    cyl(g, STEEL, 0.165, 0.169, 0.161, 0.029, 0.013, 'z', 16)
    cyl(g, AMBER, 0.165, 0.169, 0.169, 0.02, 0.009, 'z', 16)
    return g
  }
  return { gurney, chair, desk, locker, rack, crate, generator, tank, reel, cart, scatter, lift, speaker }
}
