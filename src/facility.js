import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { surfaces, sign, seed, texture, canvas } from './surfaces.js'
import { makeProps } from './props.js'
const PI = Math.PI,
  H = PI / 2,
  ceiling = 3.85
const V = (...a) => new T.Vector3(...a)
export const rooms = [
  ['Ward', 0, 5, 14, 10, 'Recovery ward', '00'],
  ['Spine', 0, -33, 5, 66, 'Transit spine', '06'],
  ['Plant', -9.5, -10, 14, 10, 'Power plant', '01'],
  ['Stores', 9.5, -10, 14, 10, 'Stores', '02'],
  ['Relay', -9.5, -28, 14, 10, 'Radio relay', '03'],
  ['Records', 9.5, -28, 14, 10, 'Records', '04'],
  ['Lab', -9.5, -46, 14, 10, 'Acoustics lab', '05'],
  ['Isolation', 9.5, -46, 14, 10, 'Isolation', '06'],
  ['Receiver', 0, -72, 18, 12, 'Deep receiver', '07'],
  ...[-1, 1].flatMap((s) =>
    [-19, -37].map((z) => ['Service', s * 11.5, z, 3.5, 8, 'Service tunnel', 'B6']),
  ),
].map(([id, x, z, w, d, name, no]) => ({ id, x, z, w, d, name, no }))
export const roomAt = (x, z) =>
  rooms.find((b) => Math.abs(x - b.x) <= b.w * 0.5 + 0.001 && Math.abs(z - b.z) <= b.d * 0.5 + 0.001) ||
  rooms[1]
const dims = {
  desk: [1.9, 0.8],
  cart: [0.91, 0.55],
  rack: [1.05, 0.85],
  generator: [2.8, 1.45],
  tank: [1.46, 1.46],
  reel: [0.85, 0.6],
  gurney: [0.85, 2.05],
  crate: [0.85, 0.85],
  locker: [1.55, 0.55],
  chair: [0.55, 0.55],
}
function batch(src, to) {
  src.updateMatrixWorld(true)
  let buckets = new Map()
  src.traverse((m) => {
    if (!m.isMesh) return
    let k = m.material.id + ':' + (m.geometry.index ? 1 : 0),
      b = buckets.get(k)
    if (!b) buckets.set(k, (b = [m.material, []]))
    let geo = m.geometry.clone()
    for (let a of Object.keys(geo.attributes))
      if (!['position', 'normal', 'uv'].includes(a)) geo.deleteAttribute(a)
    geo.applyMatrix4(m.matrixWorld)
    b[1].push(geo)
  })
  for (let [m, gs] of buckets.values()) {
    let geo = mergeGeometries(gs)
    geo.computeBoundingSphere()
    let mesh = new T.Mesh(geo, m)
    mesh.castShadow = mesh.receiveShadow = !m.isMeshBasicMaterial
    mesh.matrixAutoUpdate = false
    to.add(mesh)
  }
}
export function facility(scene) {
  const M = surfaces(),
    r = seed(916),
    props = makeProps()
  const boxGeo = new T.BoxGeometry(),
    cylGeo = new T.CylinderGeometry(1, 1, 1, 12),
    quad = new T.PlaneGeometry()
  const doors = [],
    walls = [],
    things = [],
    lights = [],
    clusters = [],
    drift = [],
    low = [],
    nodes = []
  const basic = (color) => new T.MeshBasicMaterial({ color })
  const amber = basic(0xffb543)
  let current = new T.Group()
  function mesh(par, geo, m, x, y, z, w = 1, h = 1, d = 1, ry = 0) {
    let o = new T.Mesh(geo, m)
    o.position.set(x, y, z)
    o.scale.set(w, h, d)
    o.rotation.y = ry
    par.add(o)
    return o
  }
  const box = (m, ...a) => mesh(current, boxGeo, m, ...a)
  function xy(m, x, y, z, w, h, ry = 0, rx = 0) {
    let o = mesh(current, quad, m, x, y, z, w, h, 1, ry)
    o.rotation.x = rx
    return o
  }
  function group(x, y, z, ry = 0, parent = current) {
    let g = new T.Group()
    g.position.set(x, y, z)
    g.rotation.y = ry
    parent.add(g)
    return g
  }
  function block(x, z, w, d, ry = 0, ar = walls) {
    let c = Math.abs(Math.cos(ry)),
      s = Math.abs(Math.sin(ry)),
      a = (w * c + d * s) * 0.5,
      b = (w * s + d * c) * 0.5
    let rect = { l: x - a, r: x + a, t: z - b, b: z + b }
    ar.push(rect)
    return rect
  }
  function pipe(m, x, y, z, rad, length, axis = 'z') {
    let t = mesh(current, cylGeo, m, x, y, z, rad, length, rad)
    if (axis === 'z') t.rotation.x = H
    if (axis === 'x') t.rotation.z = H
    return t
  }
  function cable(points, rad = 0.027, m = M.wire) {
    let g = new T.TubeGeometry(
      new T.CatmullRomCurve3(points.map((p) => V(...p))),
      points.length * 6,
      rad,
      6,
      false,
    )
    mesh(current, g, m, 0, 0, 0)
  }
  function patch(m, x, y, z, w, d, u = 1, v = 1, ry = 0, rx = 0) {
    let geom = quad.clone(),
      uv = geom.attributes.uv
    for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v)
    let t = mesh(current, geom, m, x, y, z, w, d, 1, ry)
    t.rotation.x = rx
    return t
  }
  function commit(x, z, w, d) {
    let g = new T.Group()
    batch(current, g)
    scene.add(g)
    clusters.push({ g, x, z, w, d })
    current = new T.Group()
  }
  function wall(x, z, w, ry) {
    let parent = current
    current = group(x, 0, z, ry)
    block(x, z, w, 0.22, ry)
    box(M.dark, 0, ceiling * 0.5, -0.01, w, ceiling, 0.19)
    patch(M.wall, 0, ceiling * 0.5, 0.092, w, ceiling, w / 4, 1)
    box(M.dark, 0, 0.15, 0.15, w, 0.25, 0.13)
    box(M.steel, 0, 1.1, 0.133, w, 0.083, 0.1)
    box(M.dark, 0, 3.62, 0.15, w, 0.25, 0.19)
    const count = Math.max(1, Math.ceil(w / 4.2))
    for (let i = 0; i < count; i++) {
      let u = -w * 0.5 + (w * i) / count
      box(M.dark, u + 0.09, 1.91, 0.17, 0.14, 3.8, 0.17)
      box(M.steel, u + 0.09, 1.91, 0.266, 0.087, 3.74, 0.04)
      for (let y of [0.64, 1.14, 2.76, 3.36]) box(M.dark, u + 0.09, y, 0.29, 0.19, 0.086, 0.06)
    }
    if (w > 2.7) {
      for (let j = 0; j < 3; j++) {
        let y = 3.36 - j * 0.149
        pipe(j === 1 ? M.rust : M.dark, 0, y, 0.24, 0.063, w, 'x')
        for (let i = 0; i < count; i++)
          pipe(M.steel, -w / 2 + (w * (i + 0.36)) / count, y, 0.24, 0.077, 0.084, 'x')
      }
      if (w > 6.1) {
        let xx = -w * 0.31
        box(M.dark, xx, 1.87, 0.19, 0.43, 0.69, 0.21)
        box(M.steel, xx, 1.87, 0.31, 0.36, 0.61, 0.04)
        for (let i = 0; i < 5; i++) box(M.dark, xx, 2.06 - i * 0.04, 0.336, 0.25, 0.018, 0.012)
        for (let j = 0; j < 3; j++)
          pipe(j === 0 ? M.rust : M.dark, xx + j * 0.09 - 0.1, 2.84, 0.22, 0.029, 1.4, 'y')
        box(amber, xx - 0.08, 1.72, 0.34, 0.052, 0.025, 0.014)
      }
    }
    current = parent
  }
  function boundary(x, z, len, ry, gaps) {
    let edge = -len / 2
    for (let [offset, w] of [...gaps, [len / 2, 0]].sort((a, b) => a[0] - b[0])) {
      let end = offset - w / 2,
        u = (end + edge) * 0.5
      if (end - edge > 0.03) wall(x + Math.cos(ry) * u, z - Math.sin(ry) * u, end - edge, ry)
      edge = offset + w / 2
    }
  }
  function prop(name, x, z, angle = 0, move = false) {
    let o = props[name]()
    o.position.set(x, 0, z)
    o.rotation.y = angle
    if (move) {
      let g = new T.Group(),
        m = new T.Group()
      m.add(props[name]())
      batch(m, g)
      g.position.copy(o.position)
      g.rotation.y = angle
      scene.add(g)
      drift.push(g)
    } else current.add(o)
    if (dims[name]) {
      const [w, d] = dims[name]
      if (!move) block(x, z, w, d, angle)
      let sh = xy(M.shadow, x, 0.008, z, w * 1.95 + 0.35, d * 1.95 + 0.35, 0, -H)
      sh.rotation.z = angle
      if (move) {
        sh.position.set(0, 0.008, 0)
        sh.rotation.z = 0
        drift.at(-1).add(sh)
      }
    }
  }
  const bloom = new T.SpriteMaterial({
    map: M.glow,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  })
  function halo(x, y, z, col, size, strength) {
    let s = new T.Sprite(bloom.clone())
    s.position.set(x, y, z)
    s.scale.set(size, size, 1)
    s.material.color.set(col)
    s.material.opacity = strength
    scene.add(s)
    return s
  }
  function lamp(x, z, warm = false, amount = 1, y = 3.22) {
    let tint = warm ? 0xff5126 : 0x96ebec
    let lit = basic(warm ? 0xff8553 : 0xd2ffff)
    box(M.wire, x, y + 0.14, z, 0.5, 0.18, 1.61)
    box(M.steel, x, y + 0.05, z, 0.44, 0.06, 1.58)
    for (let i of [-1, 1]) {
      pipe(lit, x + i * 0.099, y, z, 0.044, 1.49)
      box(M.dark, x, y, z + i * 0.768, 0.48, 0.14, 0.044)
    }
    for (let i of [-1, 1]) pipe(M.dark, x, (ceiling + y) * 0.5, z + i * 0.59, 0.019, ceiling - y, 'y')
    let light = {
      x,
      z,
      y: y - 0.28,
      lit,
      col: new T.Color(tint),
      strength: amount,
      warm,
      glow: halo(x, y - 0.12, z, tint, warm ? 2.7 : 3.4, 0.29),
    }
    lights.push(light)
  }
  function doorway(x, z, ry, w, id, label, gate = false) {
    let parent = current
    current = group(x, 0, z, ry)
    const base = current,
      doorWidth = gate ? 2.58 : 2.16,
      side = (w - doorWidth) / 2
    const d = {
      x,
      z,
      ry,
      id,
      label,
      w: doorWidth,
      open: false,
      f: 0,
      gate,
      parts: [],
      bounds: [],
      led: basic(0xff4411),
    }
    doors.push(d)
    for (let s of [-1, 1]) {
      let u = s * (doorWidth + side) * 0.5
      box(M.dark, u, 1.9, 0, side, 3.84, 0.44)
      block(x + Math.cos(ry) * u, z - Math.sin(ry) * u, side, 0.44, ry)
      box(M.steel, s * (doorWidth * 0.5 + 0.065), 1.43, 0, 0.14, 2.88, 0.56)
      for (let face of [-1, 1]) {
        box(M.green, u, 1.59, face * 0.234, Math.max(0.04, side - 0.22), 2.97, 0.045)
        box(M.steel, u, 0.47, face * 0.277, side * 0.68, 0.04, 0.06)
        box(M.dark, s * (doorWidth * 0.5 + 0.24), 1.37, face * 0.32, 0.194, 0.51, 0.13)
        box(d.led, s * (doorWidth * 0.5 + 0.24), 1.47, face * 0.398, 0.119, 0.18, 0.029)
        if (side > 0.7)
          for (let j = 0; j < 8; j++) box(M.dark, u, 2.16 + j * 0.068, face * 0.277, 0.5, 0.033, 0.042)
      }
      let leaf = group(0, 0, 0, 0, scene)
      d.parts.push(leaf)
      current = new T.Group()
      const dw = doorWidth / 2
      box(M.steel, 0, 1.38, 0, dw, 2.76, 0.13)
      for (let face of [-1, 1]) {
        box(M.dark, 0, 1.38, face * 0.07, dw - 0.102, 2.57, 0.028)
        box(M.white, 0, 1.38, face * 0.1, dw - 0.162, 2.47, 0.05)
        box(M.green, 0, 1.08, face * 0.134, dw - 0.161, 0.26, 0.016)
        box(M.rust, -s * (dw / 2 - 0.12), 1.36, face * 0.142, 0.074, 2.49, 0.025)
        box(M.wire, 0, 1.78, face * 0.139, dw * 0.48, 0.36, 0.038)
        box(M.green, 0, 1.78, face * 0.16, dw * 0.42, 0.28, 0.025)
        for (let j = 0; j < 4; j++) box(M.dark, 0, 0.34 + j * 0.099, face * 0.14, dw * 0.54, 0.047, 0.03)
        for (let i of [-1, 1])
          box(M.steel, s * (dw / 2 - 0.12), 1.42 + i * 0.83, face * 0.148, 0.22, 0.103, 0.042)
      }
      batch(current, leaf)
      current = base
    }
    box(M.dark, 0, 3.31, 0, w, 1.12, 0.54)
    for (let face of [-1, 1]) {
      let backup = current
      current = group(0, 0, 0, face < 0 ? PI : 0)
      box(M.steel, 0, 2.81, 0.28, w, 0.13, 0.095)
      xy(
        sign(face === 1 ? label : gate ? '↓   RETURN   /   00' : 'TRANSIT   /   06', {
          lit: true,
          wear: 0.016,
        }),
        0,
        3.21,
        0.281,
        2.04,
        0.412,
      )
      box(d.led, 0, 2.886, 0.338, 0.76, 0.036, 0.058)
      current = backup
    }
    patch(M.stripe, 0, 0.012, 0, doorWidth, 0.22, doorWidth * 2, 1, 0, -H)
    d.bounds = block(x, z, doorWidth, 0.34, ry, [])
    current = parent
    return d
  }
  function doorPose(d) {
    let a = d.f * d.f * (3 - 2 * d.f)
    for (let i = 0; i < 2; i++) {
      let u = (i * 2 - 1) * d.w * (0.25 + 0.5 * a),
        o = d.parts[i]
      o.position.set(d.x + Math.cos(d.ry) * u, 0, d.z - Math.sin(d.ry) * u)
      o.rotation.y = d.ry
    }
  }
  function floorRoom(x, z, w, d) {
    patch(M.floor, x, 0, z, w, d, w / 4, d / 4, 0, -H)
    patch(M.dark, x, ceiling, z, w, d, w / 3, d / 3, 0, H)
    for (let xx = -w / 2 + 0.7; xx < w / 2; xx += 1.4)
      box(M.wire, x + xx, ceiling - 0.01, z, 0.038, 0.036, d)
    for (let zz = -d / 2 + 0.07; zz < d / 2; zz += 3) {
      box(M.dark, x, ceiling - 0.11, z + zz, w, 0.18, 0.14)
      box(M.steel, x, ceiling - 0.216, z + zz, w, 0.043, 0.21)
    }
    for (let i = 0; i < Math.ceil((w * d) / 25); i++)
      prop('scatter', x + (r() - 0.5) * (w - 1), z + (r() - 0.5) * (d - 1), r() * PI)
  }
  function marker(x, y, z) {
    let g = canvas(96)
    g.translate(48, 48)
    g.rotate(PI / 4)
    g.strokeStyle = '#fff0c9'
    g.lineWidth = 5
    g.strokeRect(-26, -26, 52, 52)
    g.fillStyle = '#ffae30'
    g.fillRect(-11, -11, 22, 22)
    let m = new T.Sprite(new T.SpriteMaterial({ map: texture(g), transparent: true, depthWrite: false }))
    m.position.set(x, y, z)
    m.scale.setScalar(0.166)
    scene.add(m)
    return m
  }
  function item(id, label, x, z, a = 0, type = 'panel') {
    let o = { id, label, x, z, a, type },
      parent = current
    things.push(o)
    let dir = Math.sin(a),
      f = Math.cos(a),
      height = 1.44
    if (type === 'speaker') {
      prop('speaker', x, z, a)
      const speaker = current.children.at(-1)
      speaker.position.y = 1.16
      height = 1.6
    } else if (type === 'panel') {
      current = group(x, 0, z, a)
      block(x, z, 0.96, 0.56, a)
      box(M.dark, 0, 1.04, 0, 0.92, 2.07, 0.5)
      box(M.white, 0, 1.11, 0.255, 0.85, 1.77, 0.09)
      box(M.wire, 0, 1.48, 0.305, 0.748, 0.57, 0.034)
      xy(
        sign(label.toUpperCase(), { w: 480, lit: true, ink: '#9affe1', wear: 0.02 }),
        0,
        1.5,
        0.33,
        0.64,
        0.18,
      )
      for (let j = 0; j < 5; j++)
        box(j === 0 ? amber : M.steel, -0.27 + j * 0.13, 1.04, 0.346, 0.085, 0.091, 0.097)
      for (let j = 0; j < 6; j++) box(M.dark, 0, 0.46 + j * 0.059, 0.315, 0.6, 0.026, 0.015)
      for (let j of [-1, 1]) pipe(M.dark, j * 0.33, 2.94, 0, 0.047, 1.78, 'y')
      box(amber, 0, 1.92, 0.307, 0.45, 0.05, 0.035)
      current = parent
    } else if (type === 'reel') {
      prop('reel', x, z, a)
    } else {
      current = group(x, 0, z, a)
      block(x, z, 1.2, 0.7, a)
      box(M.dark, 0, 0.5, 0, 1.1, 0.93, 0.59)
      box(M.white, 0, 0.974, 0, 1.21, 0.084, 0.7)
      for (let j = 0; j < 3; j++) {
        box(M.green, 0, 0.21 + 0.29 * j, 0.3, 1.04, 0.25, 0.03)
        box(M.steel, 0, 0.28 + 0.29 * j, 0.326, 0.34, 0.047, 0.028)
      }
      let item = group(0, 0, 0, 0, scene)
      item.position.set(x, 0, z)
      item.rotation.y = a
      current = new T.Group()
      if (type === 'note' || type === 'card') {
        let f = type === 'note'
        box(f ? M.white : M.rust, 0, 1.039, 0, 0.43, 0.024, 0.29)
        box(f ? M.dark : amber, 0, 1.055, 0, 0.36, 0.005, 0.052)
        for (let j = 0; j < 3; j++) box(M.dark, -0.04, 1.056, 0.066 + j * 0.018, 0.28, 0.003, 0.009)
      } else if (type === 'fuse') {
        pipe(M.white, 0, 1.104, 0, 0.071, 0.37, 'x')
        for (let s of [-1, 1]) pipe(amber, s * 0.18, 1.104, 0, 0.081, 0.076, 'x')
      } else {
        box(M.dark, 0, 1.067, 0, 0.43, 0.092, 0.275)
        for (let s of [-1, 1]) pipe(M.white, s * 0.108, 1.118, 0, 0.078, 0.01, 'y')
        box(amber, 0, 1.117, 0.104, 0.38, 0.008, 0.037)
      }
      batch(current, item)
      o.model = item
      current = parent
      height = 1.14
    }
    o.y = height
    o.mark = marker(x + dir * 0.41, height + 0.22, z + f * 0.41)
    o.glow = halo(x + dir * 0.38, height + 0.08, z + f * 0.38, 0xffae50, 0.9, 0.36)
    return o
  }

  const stencil = (str, color = '#fbf1cd') =>
    sign(str, {
      w: 384,
      h: 320,
      face: 'Anton',
      size: 1,
      border: false,
      ink: color,
      bg: null,
      wear: 0.115,
    })
  const bulk = (x, z, w, d) => {
    for (let s of [-1, 1]) {
      pipe(M.dark, x + s * (w * 0.5 - 0.66), 3.45, z, 0.18, d)
      pipe(M.rust, x + s * (w * 0.5 - 1.05), 3.48, z, 0.1, d)
      for (let i = -d * 0.5 + 0.55; i < d * 0.5; i += 2.6) {
        pipe(M.steel, x + s * (w * 0.5 - 0.66), 3.45, z + i, 0.205, 0.127)
        pipe(M.dark, x + s * (w * 0.5 - 1.05), 3.48, z + i, 0.125, 0.104)
      }
    }
  }
  const dangler = (x, z, w) => {
    for (let i = 0; i < 3; i++) {
      let y = r() * 0.55 + 2.29
      cable(
        [
          [x - w * 0.46, 3.62, z + i * 0.09],
          [x - w * 0.22, 2.95, z + 0.4],
          [x - 0.54, y, z + 0.57],
          [x + w * 0.24, y + 0.42, z + 0.55 + i * 0.16],
          [x + w * 0.38, 3.62, z + 0.1],
        ],
        r() * 0.023 + 0.017,
      )
    }
  }
  const lead = (x, z, l) => {
    for (let j = 0; j < 2; j++) {
      let a = []
      for (let i = 0; i < 9; i++)
        a.push([x + Math.sin(i * 0.97 + j * 0.32) * 1.45, 0.037 + j * 0.007, z - (i * l) / 8])
      cable(a, 0.026 + j * 0.011, j ? M.wire : M.rust)
    }
  }
  // The central spine is built in short sections for distance culling.
  for (let [z, d] of [
    [-9.5, 19],
    [-28, 18],
    [-46, 18],
    [-60.5, 11],
  ]) {
    floorRoom(0, z, 5, d)
    bulk(0, z, 5, d)
    dangler(0, z - 3, 5)
    lead(0.4, z + 3, 7)
    for (let s of [-1, 1]) {
      let gap = z === -60.5 ? [] : [[s * 0.5 * (z === -9.5 ? -1 : 0), 3.5]]
      boundary(s * 2.5, z, d, -s * H, gap)
      for (let a of [1.72, 1.85]) patch(M.line, s * a, 0.009, z, 0.07, d, 1, d, 0, -H)
      for (let i of [-1, 1]) {
        let zz = z + i * d * 0.34
        box(M.steel, 0, 3.29, zz, 4.84, 0.21, 0.34)
        box(M.dark, s * 2.05, 1.68, zz, 0.24, 3.37, 0.34)
        box(M.rust, s * 2.05, 1.16, zz, 0.245, 0.24, 0.344)
        block(s * 2.05, zz, 0.28, 0.36)
      }
    }
    let warm = z === -28 || z === -60.5
    lamp(0, z + 3, warm, 1.16)
    lamp(0, z - 4, !warm, 0.92)
    if (z !== -60.5) {
      prop('crate', -1.46, z - 3.8, 0.24)
      prop('chair', 1.38, z + 4, -0.8, true)
    }
    commit(0, z, 5, d)
  }
  for (let [z, id, text] of [
    [0, 'ward', '06   /   TRANSIT'],
    [-19, 'bus', '03 – 04    /    RELAY'],
    [-37, 'gate', '05 – 06   /   LABS'],
    [-55, 'vault', '07    /    RECEIVER'],
    [-66, 'inner', 'DEEP  RECEIVER'],
  ]) {
    doorway(0, z, 0, 5, id, text, true)
    commit(0, z, 5, 1)
  }
  for (let b of rooms.slice(2, 8)) {
    let { x, z, w, d, id, name, no } = b,
      s = Math.sign(x)
    floorRoom(x, z, w, d)
    bulk(x, z, w, d)
    let u = s * 11.5 - x
    boundary(x, z - 5, w, 0, z > -46 ? [[u, 3.5]] : [])
    boundary(x, z + 5, w, PI, z < -10 ? [[-u, 3.5]] : [])
    boundary(s * 16.5, z, 10, -s * H, [])
    doorway(2.5 * s, z, -s * H, 3.5, id, no + '   /   ' + name.toUpperCase())
    xy(stencil(no), s * 2.19, 2.11, z + 3.24, 1.58, 1.28, -s * H)
    xy(
      sign(name.toUpperCase(), { lit: true, ink: '#fbd6a2', bg: '#22160d', wear: 0.035 }),
      s * 2.19,
      1.43,
      z + 3.24,
      1.65,
      0.35,
      -s * H,
    )
    xy(stencil(no), x - s * 2.9, 2.09, z - 4.69, 2.7, 1.97)
    xy(sign(name.toUpperCase(), { lit: true }), s * 16.13, 2.68, z, 2.49, 0.5, -s * H)
    for (let j = 0; j < 4; j++) {
      let xx = x - 5.9 + j * 3.65
      pipe(M.steel, xx, 3.61, z, 0.17, 9.89)
    }
    dangler(x, z + 2.44, 10)
    lead(x, z + 3.5, 7.7)
    let reverse = id === 'Plant' || id === 'Isolation' || id === 'Records'
    lamp(s * 6.45, z - 0.75, reverse, 1.27)
    lamp(s * 13.35, z + 1, !reverse, 1.44)
    prop('cart', s * 4.04, z - 3.43, 0.3)
    if (id === 'Stores') {
      item('memo', 'Maintenance slip', 5, -6, PI, 'note')
      item('fuse', 'Ceramic link', 14.63, -12.84, -H, 'fuse')
      prop('locker', 7.01, -14.2)
      prop('locker', 5.38, -14.2)
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) prop('crate', 12.78 + i * 1.01, -6 - j * 0.97, r() * 0.1)
      for (let j = 0; j < 4; j++) prop('rack', 15.72, -10.7 + j * 1.16, -H)
      // A buckled shutter with a low crawl opening.
      for (let s of [-1, 1]) {
        box(M.green, 9, 1.8, -10 + s * 3.24, 0.19, 3.6, 3.48)
        block(9, -10 + s * 3.24, 0.19, 3.48)
        box(M.steel, 9, 1.81, -10 + s * 1.55, 0.35, 3.64, 0.16)
      }
      box(M.dark, 9, 2.54, -10, 0.18, 2.46, 3)
      for (let j = 0; j < 16; j++) box(M.steel, 9, 1.46 + j * 0.14, -10, 0.226, 0.044, 3)
      box(M.rust, 9, 1.32, -10, 0.28, 0.15, 3)
      xy(
        sign('LOW CLEARANCE', { ink: '#23190f', bg: '#ffb044', lit: true }),
        8.84,
        1.89,
        -10,
        1.75,
        0.34,
        -H,
      )
      block(9, -10, 0.25, 3, 0, low)
    }
    if (id === 'Plant') {
      for (let i = 0; i < 3; i++) prop('generator', -5.61 - i * 3.84, -6.37, PI)
      prop('tank', -14.9, -6.58)
      prop('tank', -14.9, -13.5)
      for (let i = 0; i < 2; i++) prop('rack', -8 + i * 1.24, -14.1)
      item('power', 'Bus control', -15.72, -10, H)
    }
    if (id === 'Records') {
      for (let s of [-1, 1])
        for (let i = 0; i < 4; i++) prop('locker', 5 + i * 1.57, z + s * 4.19, s > 0 ? PI : 0)
      prop('desk', 15.51, z, -H)
      prop('chair', 14.32, z, -1.23, true)
      prop('desk', 8.3, -28.84, H)
      prop('chair', 9.35, -28.74, -1.01)
      item('tape', 'Patient tape', 14.78, -31.72, 0, 'tape')
      item('record', 'Listening log', 6, -25.5, PI, 'note')
    }
    if (id === 'Relay') {
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 4; i++) prop('rack', -6 - i * 1.2, z + [-4.1, 2.1, 3.16][j], j ? PI : 0)
      prop('desk', -15.14, z - 3.32)
      prop('chair', -14.64, z - 2.2, 1.2, true)
      prop('reel', -15.2, z + 2, H)
      prop('reel', -15.2, z + 3, H)
      item('radio', 'Tune receiver', -15.2, z, H, 'reel')
    }
    if (id === 'Lab') {
      for (let i = 0; i < 3; i++) {
        prop('tank', -14.91 + i * 2.4, z - 3.7)
        prop('desk', i === 2 ? -8.12 : -14.91 + i * 2.4, z + 3.77, PI)
      }
      prop('chair', -13.18, z + 2.64, -2.21, true)
      prop('gurney', -8.2, z - 1.6, 0.39)
      item('lab', 'Echo test', -15.67, z, H)
      item('labnote', 'Trial report', -5.42, z + 3.87, PI, 'note')
    }
    if (id === 'Isolation') {
      for (let j = 0; j < 4; j++)
        for (let s of [-1, 1]) prop('gurney', 6 + j * 2.41, z + s * 3.13, s < 0 ? 0.18 : PI)
      prop('tank', 15.05, z + 3.28)
      prop('tank', 15.05, z - 3.28)
      item('isolation', 'Null array', 15.65, z, -H)
      item('letter', 'Folded letter', 8.3, z - 1.61, 0, 'note')
    }
    commit(x, z, w, d)
  }
  for (let b of rooms.slice(9)) {
    let { x, z, w, d } = b
    floorRoom(x, z, w, d)
    bulk(x, z, w, d)
    wall(x - w / 2, z, d, H)
    wall(x + w / 2, z, d, -H)
    lamp(x, z + 2.5, true, 0.69)
    doorway(
      x,
      z,
      0,
      w,
      z === -19 ? 'bus' : 'bypass',
      z === -19 ? 'RELAY   /   ACCESS' : 'LABS   /   ACCESS',
    )
    commit(x, z, w, d)
  }
  for (let { x, z, w, d, id } of [rooms[0], rooms[8]]) {
    let ward = id === 'Ward'
    floorRoom(x, z, w, d)
    bulk(x, z, w, d)
    boundary(x, z - d / 2, w, 0, ward ? [[0, 5]] : [])
    boundary(x, z + d / 2, w, PI, ward ? [] : [[0, 5]])
    wall(-w / 2, z, d, H)
    wall(w / 2, z, d, -H)
    dangler(-3, z - 2.7, 6)
    lead(-1.45, z + d / 2 - 0.5, d - 1)
    if (ward) {
      lamp(-1, 2.6, false, 1.36)
      lamp(4.94, 2.85, true, 1.05)
      lamp(-4.89, 7.13, false, 0.74)
      xy(stencil('06'), 4.5, 2.15, 0.34, 2.64, 1.87)
      xy(sign('WARD  /  00', { lit: true, wear: 0.02 }), -4.52, 2.66, 0.34, 2.27, 0.47)
      prop('gurney', -2.51, 4.5, 0.29)
      prop('gurney', -5.58, 2.05, -0.28)
      prop('cart', -4.37, 3.08)
      prop('chair', 3.14, 4.53, -0.56, true)
      prop('desk', 6.0, 2.21, -H)
      prop('locker', 6.18, 7.9, -H)
      prop('locker', 6.18, 6.27, -H)
      prop('tank', -5.64, 8.47)
      prop('rack', -3.91, 9.03, PI)
      for (let s of [-1, 1]) patch(M.line, s * 1.31, 0.012, 5, 0.085, 9, 1, 8, 0, -H)
      if (props.lift) {
        prop('lift', 0, 9.54, PI)
        block(0, 9.54, 3.5, 0.52)
      }
      xy(sign('↑  SURFACE LIFT', { lit: true, ink: '#ffd094' }), 0, 3.29, 9.17, 2.42, 0.47, PI)
      item('card', 'Staff badge', 1.93, 2.85, -0.28, 'card')
      item('wardnote', 'Intake sheet', -6.2, 5.22, H, 'note')
      item('lift', 'Surface lift', -2.51, 9.16, PI)
    } else {
      lamp(0, z + 2.51, false, 1.62)
      lamp(0, z - 3.65, true, 1.33)
      for (let s of [-1, 1]) {
        for (let j = 0; j < 4; j++) {
          prop('tank', s * 7.55, z - 4 + j * 2.55)
          prop('rack', s * 5.13, z - 4 + j * 1.38, s > 0 ? -H : H)
        }
        prop('generator', s * 4.56, z + 3.77, PI)
        for (let i = 0; i < 6; i++)
          cable(
            [
              [s * (4 + i * 0.14), 3.64, z + 3],
              [s * 3, 2.75, z],
              [s * (1.61 + i * 0.18), 2.64, z - 2.2],
              [s * (1.1 + i * 0.26), 3.72, z - 4],
            ],
            0.066,
          )
      }
      xy(stencil('07'), 0, 2.22, -77.55, 4.91, 3.22)
      item('receiver', 'Carrier link', 0, -74.7)
    }
    commit(x, z, w, d)
  }
  // Three dormant emergency stations, only audible through the recovered filter.
  item('west', 'Loop A', -12.86, -34.82, H, 'speaker')
  item('east', 'Loop B', 12.86, -16.94, -H, 'speaker')
  item('bed', 'Loop C', -3.68, 0.39, 0, 'speaker')
  commit(0, -18, 30, 40)
  // Impossible second ward above the first, visible only when returning after the tests.
  const inverted = new T.Group()
  for (let s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      let o = props.gurney()
      o.position.set(s * (1.27 + i * 1.68), 3.65, 5.01)
      o.rotation.z = Math.PI
      o.rotation.y = s * (i - 1) * 0.12
      current.add(o)
    }
  }
  batch(current, inverted)
  current = new T.Group()
  scene.add(inverted)
  // AABB test shared by actors. Low lintels block standing players.
  function free(x, z, r = 0.31, standing = false, pass) {
    let intersect = (b) => x + r > b.l && x - r < b.r && z + r > b.t && z - r < b.b
    if (walls.some(intersect) || (standing && low.some(intersect))) return false
    for (let chair of drift)
      if ((x - chair.position.x) ** 2 + (z - chair.position.z) ** 2 < (r + 0.24) ** 2) return false
    for (let d of doors) if (d.f < 0.82 && intersect(d.bounds) && !pass?.(d)) return false
    return rooms.some((b) => Math.abs(b.x - x) < b.w / 2 + 0.01 && Math.abs(b.z - z) < b.d / 2 + 0.01)
  }
  function clear(x, z, tx, tz, pass) {
    let ix = 1 / (tx - x || 1e-8),
      iz = 1 / (tz - z || 1e-8)
    function hit(b) {
      let l = (b.l - x) * ix,
        r = (b.r - x) * ix,
        t = (b.t - z) * iz,
        h = (b.b - z) * iz
      return Math.max(0, Math.min(l, r), Math.min(t, h)) < Math.min(1, Math.max(l, r), Math.max(t, h))
    }
    for (let b of walls) if (hit(b)) return false
    for (let d of doors) if (d.f < 0.7 && hit(d.bounds) && !pass?.(d)) return false
    return true
  }
  for (let d of doors) {
    d.f = 1
    doorPose(d)
  }
  for (let b of rooms) {
    let nearZ = Math.floor((b.d / 2 - 0.53) / 2),
      nearX = Math.floor((b.w / 2 - 0.53) / 2)
    for (let i = -nearX; i <= nearX; i++)
      for (let j = -nearZ; j <= nearZ; j++) {
        let x = b.x + i * 2,
          z = b.z + j * 2
        if (free(x, z, 0.36)) nodes.push({ x, z, zone: b.id })
      }
  }
  for (let d of doors) {
    nodes.push({ x: d.x, z: d.z, zone: 'Spine' })
    d.f = 0
    doorPose(d)
  }
  function shift(p) {
    let list = drift.filter((o) => {
      let dx = o.position.x - p.x,
        dz = o.position.z - p.z,
        D = Math.hypot(dx, dz)
      return D < 20 && -dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw) < D * 0.17
    })
    let o = list[Math.floor(Math.random() * list.length)]
    if (o) {
      let x = o.position.x,
        z = o.position.z
      for (let i = 0; i < 12; i++) {
        let nx = x + (Math.random() - 0.5) * 3,
          nz = z + (Math.random() - 0.5) * 3
        if (
          Math.abs(nx) > 1.21 &&
          free(nx, nz, 0.5) &&
          roomAt(nx, nz) === roomAt(x, z) &&
          Math.hypot(nx - p.x, nz - p.z) > 2.6
        ) {
          o.position.set(nx, 0, nz)
          o.rotation.y = Math.atan2(p.x - nx, p.z - nz)
          break
        }
      }
      return o.position
    }
  }
  function tick(dt, p, clock, lock, hidden) {
    inverted.visible = p.stage === 5 && p.z > -13
    for (let d of doors) {
      let dist = Math.hypot(p.x - d.x, p.z - d.z)
      d.led.color.set(lock(d) ? 0xff3511 : 0x62ffbf)
      if (!d.open && d.f > 0.6 && dist < 0.94 && !lock(d)) d.open = true
      let f = Math.max(0, Math.min(1, d.f + (d.open ? 1 : -1) * dt * 1.43))
      if (f !== d.f || dt === 0 || d.rattle > 0) {
        d.f = f
        doorPose(d)
      }
      // Something on the other side is hitting it. The leaves jump in their tracks.
      if (d.rattle > 0) {
        d.rattle = Math.max(0, d.rattle - dt)
        const j = Math.sin(clock * 83) * 0.03 * Math.min(1, d.rattle / 0.25)
        for (let g of d.parts) {
          g.position.x += Math.sin(d.ry) * j
          g.position.z += Math.cos(d.ry) * j
        }
      }
      for (let g of d.parts) g.visible = dist < 26
    }
    for (let o of things) {
      let dist = Math.hypot(p.x - o.x, p.z - o.z),
        taken = hidden(o)
      o.mark.visible = o.glow.visible = dist < 12 && !taken
      if (o.model) o.model.visible = !taken && dist < 22
      if (o.mark.visible) {
        o.mark.scale.setScalar(Math.max(0.147, 0.043 * dist) * (1 + 0.07 * Math.sin(clock * 4)))
        o.glow.material.opacity = 0.31 + 0.13 * Math.sin(clock * 4)
      }
    }
    for (let { x, z, w, d, g } of clusters)
      g.visible = Math.abs(p.x - x) < 21 + w / 2 && Math.abs(p.z - z) < 22 + d / 2
    for (let o of drift) o.visible = o.position.distanceToSquared(V(p.x, 0, p.z)) < 400
  }
  return { lights, doors, things, nodes, low, free, clear, shift, tick, roomAt, glow: M.glow }
}
