import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { surfaces, sign, seed, texture, canvas, emitter, spillMaterial } from './surfaces.js'
import { makeProps } from './props.js'
import { PhysicsWorld } from 'web-fps-engine/physics'
import { furnish } from './clutter.js'
import { rooms, roomAt, regions, regionAt, edge, owner, CELL, cx, cz } from './layout.js'
export { rooms, roomAt }
const PI = Math.PI,
  H = PI / 2,
  ceiling = 3.85,
  half = CELL / 2
const V = (...a) => new T.Vector3(...a)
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
// Collision heights, and which tops loose things can rest on.
const heights = { desk: 0.79, cart: 1.0, rack: 2.2, generator: 1.7, tank: 2.3, reel: 1.35, gurney: 0.82, crate: 0.87, locker: 2.0, chair: 0.9 }
const tables = { desk: 0.79, crate: 0.87 }
// Wall and floor tint per theme. Each part of the level reads differently.
const themes = {
  clinic: [0xc4d3c8, 0xaab3ac],
  plant: [0xa0886a, 0x8e8676],
  archive: [0xbcab8a, 0x9d927d],
  deep: [0x6f7f8c, 0x6c767b],
  cold: [0xa9c3d1, 0x97a7ad],
  canteen: [0xc2ad7c, 0x9c8b6c],
  service: [0x98a095, 0x8d8b83],
  tunnel: [0x5e584e, 0x5a554c],
}
const dirs = {
  N: { dc: 0, dr: -1, a: 0 },
  S: { dc: 0, dr: 1, a: PI },
  W: { dc: -1, dr: 0, a: H },
  E: { dc: 1, dr: 0, a: -H },
}
// Against the dir wall of cell (c, r), facing into the cell. along slides it
// along the wall; depth is the object's half depth.
export function spot(c, r, dir, along = 0, depth = 0.35) {
  const { dc, dr, a } = dirs[dir],
    reach = half - 0.11 - depth
  return { x: cx(c) + dc * reach + (dr ? along : 0), z: cz(r) + dr * reach + (dc ? along : 0), a }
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
    for (let i = 0; i < gs.length; i++) gs[i].dispose()
    geo.computeBoundingSphere()
    let mesh = new T.Mesh(geo, m)
    mesh.castShadow = mesh.receiveShadow = !m.isMeshBasicMaterial && !m.transparent
    mesh.matrixAutoUpdate = false
    to.add(mesh)
  }
}
export function facility(scene, density = 1, baked = null) {
  const phys = new PhysicsWorld(),
    posts = [],
    tops = [],
    fixtures = [],
    pools = []
  const M = surfaces(baked),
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
    nodes = [],
    hatches = [],
    lockers = []
  const basic = (color) => new T.MeshBasicMaterial({ color })
  const themeAt = (x, z) => regions[roomAt(x, z)?.id]?.theme || 'service'
  // Indicator lamps glow; amber paint on small items only catches the light.
  const amber = emitter('lens', 0xffb543, 2.4),
    paint = new T.MeshStandardMaterial({ color: 0xd98a2c, roughness: 0.45, metalness: 0.2, emissive: 0x1d0e00 })
  const flat = (m, x, y, z, w, h, ry = 0, rx = 0, parent = scene) => {
    const o = new T.Mesh(quad, m)
    o.position.set(x, y, z)
    o.scale.set(w, h, 1)
    o.rotation.set(rx, ry, 0, 'YXZ')
    o.renderOrder = 2
    parent.add(o)
    return o
  }
  const tinted = {}
  for (const [k, [wall, floor]] of Object.entries(themes)) {
    const w = M.wall.clone(),
      f = M.floor.clone()
    w.color.set(wall)
    f.color.set(floor)
    tinted[k] = { wall: w, floor: f }
  }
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
    // Lettering on a wall: keep furniture from covering it.
    if (!rx && w > 0.9 && current.parent === null && current.position.lengthSq() === 0) posts.push({ x, z, r: w / 2 })
    return o
  }
  function group(x, y, z, ry = 0, parent = current) {
    let g = new T.Group()
    g.position.set(x, y, z)
    g.rotation.y = ry
    parent.add(g)
    return g
  }
  function block(x, z, w, d, ry = 0, ar = walls, h = ceiling, solid = true) {
    let c = Math.abs(Math.cos(ry)),
      s = Math.abs(Math.sin(ry)),
      a = (w * c + d * s) * 0.5,
      b = (w * s + d * c) * 0.5
    let rect = { l: x - a, r: x + a, t: z - b, b: z + b }
    ar.push(rect)
    if (ar === walls && solid) phys.solid(rect.l, -1, rect.t, rect.r, h, rect.b)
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
  // skin: only the room-side face, for the far side of a shared partition.
  function wall(x, z, w, ry, mat = M.wall, skin = false) {
    let parent = current
    current = group(x, 0, z, ry)
    if (!skin) {
      block(x, z, w, 0.22, ry)
      box(M.dark, 0, ceiling * 0.5, -0.01, w, ceiling, 0.19)
    }
    patch(mat, 0, ceiling * 0.5, 0.112, w, ceiling, w / 4, 1)
    box(M.dark, 0, 0.15, 0.17, w, 0.25, 0.13)
    box(M.steel, 0, 1.1, 0.153, w, 0.083, 0.1)
    box(M.dark, 0, 3.62, 0.17, w, 0.25, 0.19)
    const count = Math.max(1, Math.ceil(w / 4.2))
    const post = (u, rad) => posts.push({ x: x + Math.cos(ry) * u, z: z - Math.sin(ry) * u, r: rad })
    post(w * 0.5, 0.2)
    if (w > 6.1) post(-w * 0.31, 0.3)
    for (let i = 0; i < count; i++) {
      let u = -w * 0.5 + (w * i) / count
      post(u + 0.09, 0.2)
      box(M.dark, u + 0.09, 1.91, 0.19, 0.14, 3.8, 0.17)
      box(M.steel, u + 0.09, 1.91, 0.286, 0.087, 3.74, 0.04)
      for (let y of [0.64, 1.14, 2.76, 3.36]) box(M.dark, u + 0.09, y, 0.31, 0.19, 0.086, 0.06)
    }
    if (w > 2.7) {
      for (let j = 0; j < 3; j++) {
        let y = 3.36 - j * 0.149
        pipe(j === 1 ? M.rust : M.dark, 0, y, 0.26, 0.063, w, 'x')
        for (let i = 0; i < count; i++)
          pipe(M.steel, -w / 2 + (w * (i + 0.36)) / count, y, 0.26, 0.077, 0.084, 'x')
      }
      if (w > 6.1) {
        let xx = -w * 0.31
        box(M.dark, xx, 1.87, 0.21, 0.43, 0.69, 0.21)
        box(M.steel, xx, 1.87, 0.33, 0.36, 0.61, 0.04)
        for (let i = 0; i < 5; i++) box(M.dark, xx, 2.06 - i * 0.04, 0.356, 0.25, 0.018, 0.012)
        for (let j = 0; j < 3; j++)
          pipe(j === 0 ? M.rust : M.dark, xx + j * 0.09 - 0.1, 2.84, 0.24, 0.029, 1.4, 'y')
        box(amber, xx - 0.08, 1.72, 0.36, 0.052, 0.025, 0.014)
      }
    }
    current = parent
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
      if (!move) block(x, z, w, d, angle, walls, heights[name] ?? ceiling)
      if (!move && tables[name]) tops.push({ x, z, w, d, a: angle, h: tables[name], theme: themeAt(x, z) })
      let sh = xy(M.shadow, x, 0.008, z, w * 1.95 + 0.35, d * 1.95 + 0.35, 0, -H)
      sh.rotation.z = angle
      if (move) {
        sh.position.set(0, 0.008, 0)
        sh.rotation.z = 0
        drift.at(-1).add(sh)
      }
    }
    return o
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
  // kind: 'mains' runs off the bus, 'dead' never lights, 'emergency' is a red
  // battery lamp that is always on and lights almost nothing.
  function lamp(x, z, kind = 'mains', warm = false, amount = 1, along = 'z', y = 3.22) {
    let tint = warm ? 0xff5126 : 0x96ebec
    let lit = emitter('tube', warm ? 0xff8553 : 0xd2ffff, 4)
    let parent = current
    current = group(x, 0, z, along === 'x' ? H : 0)
    box(M.wire, 0, y + 0.14, 0, 0.5, 0.18, 1.61)
    box(M.steel, 0, y + 0.05, 0, 0.44, 0.06, 1.58)
    for (let i of [-1, 1]) {
      pipe(lit, i * 0.099, y, 0, 0.044, 1.49)
      box(M.dark, 0, y, i * 0.768, 0.48, 0.14, 0.044)
    }
    for (let i of [-1, 1]) pipe(M.dark, 0, (ceiling + y) * 0.5, i * 0.59, 0.019, ceiling - y, 'y')
    current = parent
    let light = {
      x,
      z,
      y: y - 0.28,
      lit,
      kind,
      col: new T.Color(tint),
      strength: amount,
      warm,
      glow: halo(x, y - 0.12, z, tint, warm ? 2.2 : 2.6, 0.12),
    }
    // A soft wash on the ceiling around the fitting, and a pool on the floor
    // that stands in for the lamp when it is too far to get a real light.
    const across = along === 'x'
    light.spill = flat(spillMaterial(tint, 0), x, ceiling - 0.012, z, across ? 3.4 : 1.6, across ? 1.6 : 3.4, 0, PI / 2)
    light.spill.userData.k = 0.32
    light.pool = flat(spillMaterial(tint, 0), x, 0.022, z, across ? 5.2 : 3.6, across ? 3.6 : 5.2, 0, -PI / 2)
    light.pool.userData.k = 0.2
    lights.push(light)
    return light
  }
  // A caged red battery lamp on a wall.
  function beacon(x, z, a, y = 2.55) {
    let parent = current
    current = group(x, 0, z, a)
    posts.push({ x, z, r: 0.3 })
    let lit = emitter('ribbed', 0xff3a1c, 3)
    box(M.dark, 0, y, 0.05, 0.26, 0.2, 0.1)
    box(lit, 0, y, 0.13, 0.16, 0.12, 0.08)
    for (let i of [-1, 0, 1]) box(M.wire, i * 0.07, y, 0.18, 0.012, 0.15, 0.012)
    current = parent
    let fx = x + Math.sin(a) * 0.25,
      fz = z + Math.cos(a) * 0.25
    const spill = flat(spillMaterial(0xff2a10, 0), x + Math.sin(a) * 0.004, y, z + Math.cos(a) * 0.004, 1.5, 1.3, a)
    spill.userData.k = 0.5
    lights.push({
      spill,
      x: fx,
      z: fz,
      y,
      lit,
      kind: 'emergency',
      col: new T.Color(0xff2a10),
      strength: 0.3,
      warm: true,
      glow: halo(fx, y, fz, 0xff3010, 1.2, 0.3),
    })
  }
  function doorway(x, z, ry, w, id, label, back, gate = false, lock) {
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
      lock,
      label,
      w: doorWidth,
      open: false,
      f: 0,
      gate,
      parts: [],
      bounds: [],
      led: emitter('lens', 0xff4411, 2.6),
      bar: emitter('bar', 0xff4411, 2.2),
      wash: spillMaterial(0xff4411, 0.42),
    }
    doors.push(d)
    for (let s of [-1, 1]) {
      let u = s * (doorWidth + side) * 0.5
      box(M.dark, u, 1.9, 0, side, 3.84, 0.44)
      block(x + Math.cos(ry) * u, z - Math.sin(ry) * u, side, 0.44, ry)
      box(M.steel, s * (doorWidth * 0.5 + 0.065), 1.43, 0, 0.14, 2.88, 0.56)
      for (let face of [-1, 1]) {
        box(M.green, u, 1.59, face * 0.234, Math.max(0.04, side - 0.22), 2.97, 0.045)
        box(M.dark, s * (doorWidth * 0.5 + 0.24), 1.37, face * 0.32, 0.194, 0.51, 0.13)
        box(d.led, s * (doorWidth * 0.5 + 0.24), 1.47, face * 0.398, 0.119, 0.18, 0.029)
        flat(d.wash, s * (doorWidth * 0.5 + 0.24), 1.47, face * 0.388, 0.34, 0.6, face < 0 ? PI : 0, 0, current)
        flat(d.wash, u, 1.47, face * 0.259, side * 1.1, 0.72, face < 0 ? PI : 0, 0, current)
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
      xy(sign(face === 1 ? label : back, { lit: true, wear: 0.016 }), 0, 3.21, 0.281, 2.04, 0.412)
      box(d.bar, 0, 2.886, 0.338, 0.76, 0.036, 0.058)
      flat(d.wash, 0, 2.97, 0.29, 1.9, 0.62, 0, 0, current)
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
  function floorRoom(x, z, w, d, set) {
    patch(set.floor, x, 0, z, w, d, w / 4, d / 4, 0, -H)
    patch(M.dark, x, ceiling, z, w, d, w / 3, d / 3, 0, H)
    const long = w >= d
    if (long) {
      for (let zz = -d / 2 + 0.7; zz < d / 2; zz += 1.4) box(M.wire, x, ceiling - 0.01, z + zz, w, 0.036, 0.038)
      for (let xx = -w / 2 + 0.07; xx < w / 2; xx += 3) {
        box(M.dark, x + xx, ceiling - 0.11, z, 0.14, 0.18, d)
        box(M.steel, x + xx, ceiling - 0.216, z, 0.21, 0.043, d)
      }
    } else {
      for (let xx = -w / 2 + 0.7; xx < w / 2; xx += 1.4) box(M.wire, x + xx, ceiling - 0.01, z, 0.038, 0.036, d)
      for (let zz = -d / 2 + 0.07; zz < d / 2; zz += 3) {
        box(M.dark, x, ceiling - 0.11, z + zz, w, 0.18, 0.14)
        box(M.steel, x, ceiling - 0.216, z + zz, w, 0.043, 0.21)
      }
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
  function item(id, label, x, z, a = 0, type = 'panel', extra = {}) {
    let o = { id, label, x, z, a, type, ...extra },
      parent = current
    things.push(o)
    let dir = Math.sin(a),
      f = Math.cos(a),
      height = 1.44
    if (type === 'speaker') {
      prop('speaker', x, z, a)
      const speaker = current.children.at(-1)
      speaker.position.y = extra.low ? 0.32 : 1.16
      height = extra.low ? 0.75 : 1.6
    } else if (type === 'panel') {
      current = group(x, 0, z, a)
      block(x, z, 0.96, 0.56, a, walls, 2.1)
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
    } else if (type === 'hide') {
      height = 1.2
    } else {
      current = group(x, 0, z, a)
      block(x, z, 1.2, 0.7, a, walls, 1.02)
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
        box(f ? M.dark : paint, 0, 1.055, 0, 0.36, 0.005, 0.052)
        for (let j = 0; j < 3; j++) box(M.dark, -0.04, 1.056, 0.066 + j * 0.018, 0.28, 0.003, 0.009)
      } else if (type === 'fuse') {
        pipe(M.white, 0, 1.104, 0, 0.071, 0.37, 'x')
        for (let s of [-1, 1]) pipe(paint, s * 0.18, 1.104, 0, 0.081, 0.076, 'x')
      } else if (type === 'battery') {
        for (let s of [-1, 1]) {
          pipe(M.green, s * 0.06, 1.1, 0, 0.042, 0.19, 'y')
          pipe(paint, s * 0.06, 1.2, 0, 0.02, 0.025, 'y')
        }
        box(M.dark, 0, 1.026, 0, 0.26, 0.02, 0.16)
      } else {
        box(M.dark, 0, 1.067, 0, 0.43, 0.092, 0.275)
        for (let s of [-1, 1]) pipe(M.white, s * 0.108, 1.118, 0, 0.078, 0.01, 'y')
        box(paint, 0, 1.117, 0.104, 0.38, 0.008, 0.037)
      }
      batch(current, item)
      o.model = item
      current = parent
      height = 1.14
    }
    o.y = height
    o.mark = marker(x + dir * 0.41, height + 0.22, z + f * 0.41)
    o.glow = halo(x + dir * 0.38, height + 0.08, z + f * 0.38, 0xffae50, 0.7, 0.2)
    return o
  }
  // A single steel locker the player can climb into. The door swings on a
  // hinge, so a search, or the player getting in, is visible from outside.
  function hideLocker(s) {
    let { x, z, a } = s,
      parent = current
    current = group(x, 0, z, a)
    block(x, z, 0.82, 0.62, a, walls, 2.1)
    box(M.green, 0, 1.03, -0.02, 0.82, 2.06, 0.58)
    box(M.dark, 0, 2.08, 0, 0.86, 0.06, 0.64)
    box(M.dark, 0, 0.04, 0, 0.84, 0.08, 0.62)
    box(M.wire, 0, 1.03, 0.255, 0.72, 1.92, 0.02)
    current = parent
    const fx = Math.sin(a),
      fz = Math.cos(a)
    // Hinge on the locker's left front edge, in its own frame.
    const hinge = new T.Group()
    hinge.position.set(x - Math.cos(a) * 0.37 + fx * 0.29, 0, z + Math.sin(a) * 0.37 + fz * 0.29)
    hinge.rotation.y = a
    const leaf = new T.Group()
    let backup = current
    current = leaf
    box(M.steel, 0.37, 1.03, 0, 0.74, 1.94, 0.03)
    for (let j = 0; j < 7; j++) box(M.dark, 0.37, 1.55 + j * 0.045, 0.018, 0.5, 0.014, 0.012)
    box(M.dark, 0.66, 1.05, 0.03, 0.04, 0.16, 0.03)
    current = backup
    hinge.add(leaf)
    scene.add(hinge)
    const L = { x, z, a, hinge, swing: 0, open: 0 }
    lockers.push(L)
    item('hide', 'Hide in locker', x + fx * 0.36, z + fz * 0.36, a, 'hide', { locker: L })
    return L
  }
  // A ceiling vent hatch. The grate drops on a hinge when something uses it.
  function hatch(x, z) {
    box(M.dark, x, ceiling - 0.02, z, 1.25, 0.06, 1.25)
    box(M.wire, x, ceiling - 0.005, z, 1.05, 0.02, 1.05)
    const hinge = new T.Group()
    hinge.position.set(x - 0.52, ceiling - 0.08, z)
    const grate = new T.Group()
    let backup = current
    current = grate
    box(M.steel, 0.52, 0, 0, 1.02, 0.03, 1.02)
    for (let i = 0; i < 7; i++) box(M.dark, 0.52, -0.02, -0.42 + i * 0.14, 0.96, 0.02, 0.05)
    current = backup
    hinge.add(grate)
    scene.add(hinge)
    hatches.push({ x, z, hinge, swing: 0, open: 0 })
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
  // Hand-painted warnings left by the staff, and what came after them.
  const scrawl = (str, ink = '#7d1a10') =>
    sign(str, { w: 768, h: 192, face: 'Anton', size: 0.7, border: false, ink, bg: null, wear: 0.24 })
  function writing(text, c, rr, dir, along = 0, y = 1.75, size = 2.6, ink) {
    const s = spot(c, rr, dir, along, -0.13)
    xy(scrawl(text, ink), s.x, y, s.z, size, size / 4, s.a)
  }
  const stainMat = (() => {
    let g = canvas(256),
      rr = seed(77)
    for (let i = 0; i < 26; i++) {
      let x = 128 + (rr() - 0.5) * 140,
        y = 128 + (rr() - 0.5) * 140,
        s = 10 + rr() * 50
      let grad = g.createRadialGradient(x, y, 0, x, y, s)
      grad.addColorStop(0, 'rgba(46,8,4,.75)')
      grad.addColorStop(1, 'rgba(46,8,4,0)')
      g.fillStyle = grad
      g.fillRect(0, 0, 256, 256)
    }
    for (let i = 0; i < 5; i++) {
      g.strokeStyle = 'rgba(40,6,3,.55)'
      g.lineWidth = 3 + rr() * 6
      g.beginPath()
      g.moveTo(128, 128)
      g.lineTo(128 + (rr() - 0.5) * 250, 128 + rr() * 128)
      g.stroke()
    }
    return new T.MeshStandardMaterial({ map: texture(g), transparent: true, depthWrite: false, roughness: 0.35 })
  })()
  function stain(x, z, s = 1.6, rot = 0) {
    const o = xy(stainMat, x, 0.014, z, s, s, 0, -H)
    o.rotation.z = rot
  }
  const water = new T.MeshStandardMaterial({
    color: 0x040606,
    roughness: 0.06,
    metalness: 0.7,
    transparent: true,
    opacity: 0.86,
  })
  function puddle(x, z, w, d) {
    xy(water, x, 0.016, z, w, d, 0, -H)
  }
  // Ceiling ducts run along the long axis of a space.
  const bulk = (x, z, w, d) => {
    const long = w > d
    for (let s of [-1, 1]) {
      if (long) {
        pipe(M.dark, x, 3.45, z + s * (d * 0.5 - 0.5), 0.15, w, 'x')
        for (let i = -w * 0.5 + 0.55; i < w * 0.5; i += 2.6)
          pipe(M.steel, x + i, 3.45, z + s * (d * 0.5 - 0.5), 0.17, 0.127, 'x')
      } else {
        pipe(M.dark, x + s * (w * 0.5 - 0.5), 3.45, z, 0.15, d)
        for (let i = -d * 0.5 + 0.55; i < d * 0.5; i += 2.6)
          pipe(M.steel, x + s * (w * 0.5 - 0.5), 3.45, z + i, 0.17, 0.127)
      }
    }
    if (long) pipe(M.rust, x, 3.5, z + (d * 0.5 - 0.85), 0.08, w, 'x')
    else pipe(M.rust, x + (w * 0.5 - 0.85), 3.5, z, 0.08, d)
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
        a.push([x + Math.sin(i * 0.97 + j * 0.32) * 0.9, 0.037 + j * 0.007, z - (i * l) / 8])
      cable(a, 0.026 + j * 0.011, j ? M.wire : M.rust)
    }
  }
  function pillar(x, z) {
    block(x, z, 0.8, 0.8)
    box(M.dark, x, ceiling / 2, z, 0.8, ceiling, 0.8)
    box(M.steel, x, 1.1, z, 0.86, 0.083, 0.86)
    box(M.rust, x, 0.2, z, 0.84, 0.4, 0.84)
  }

  // ---- Structure: floors, walls and doors from the cell map. ----
  const regionCells = {}
  for (const [k, id] of owner) (regionCells[id] ||= []).push(k.split(',').map(Number))
  const builtDoors = new Set()
  const bounds = (id) => {
    const cs = regionCells[id]
    const c0 = Math.min(...cs.map((c) => c[0])),
      c1 = Math.max(...cs.map((c) => c[0])),
      r0 = Math.min(...cs.map((c) => c[1])),
      r1 = Math.max(...cs.map((c) => c[1]))
    return {
      x: (cx(c0) + cx(c1)) / 2,
      z: (cz(r0) + cz(r1)) / 2,
      w: (c1 - c0 + 1) * CELL,
      d: (r1 - r0 + 1) * CELL,
    }
  }
  function structure(id) {
    const R = regions[id],
      set = tinted[R.theme]
    for (const b of rooms.filter((b) => b.id === id)) {
      floorRoom(b.x, b.z, b.w, b.d, set)
      bulk(b.x, b.z, b.w, b.d)
      if (R.low) {
        // A crawlway: a slab at waist height. Standing is impossible inside.
        box(M.dark, b.x, 1.62, b.z, b.w, 0.12, b.d)
        box(M.wire, b.x, 1.55, b.z, b.w - 0.2, 0.03, b.d - 0.2)
        block(b.x, b.z, b.w, b.d, 0, low)
      }
    }
    // Merge straight runs of wall that face the same way.
    const runs = new Map()
    for (const [c, rr] of regionCells[id]) {
      for (const dir of ['N', 'S', 'W', 'E']) {
        const e = edge(c, rr, dir)
        if (!e) continue
        if (e.kind === 'open') {
          // A crawlway mouth: a lintel above the low opening.
          const next = regions[regionAt(c + dirs[dir].dc, rr + dirs[dir].dr)]
          if (R.low && next && !next.low) {
            const s = spot(c, rr, dir, 0, -0.11),
              across = dir === 'N' || dir === 'S'
            box(M.dark, s.x, 2.73, s.z, across ? CELL : 0.3, 2.24, across ? 0.3 : CELL)
          }
          continue
        }
        if (e.kind === 'door') {
          const d = e.door,
            key = d.c + ',' + d.r + ',' + d.dir
          if (builtDoors.has(key)) continue
          builtDoors.add(key)
          const { dc, dr } = dirs[d.dir],
            x = cx(d.c) + dc * half,
            z = cz(d.r) + dr * half
          // The label faces the cell that names it; the way back faces the other.
          const ry = { N: 0, S: PI, W: H, E: -H }[d.dir]
          const home = regions[regionAt(d.c, d.r)]
          const back = home.corridor ? 'TRANSIT   /   ' + home.no : home.no + '   /   ' + home.name.toUpperCase()
          doorway(x, z, ry, CELL, d.id, d.label, back, !!d.gate, d.lock)
          continue
        }
        const skin = e.kind === 'partition' && e.other < id
        const vertical = dir === 'W' || dir === 'E'
        const line = vertical ? cx(c) + dirs[dir].dc * half : cz(rr) + dirs[dir].dr * half
        const at = vertical ? cz(rr) : cx(c)
        const key = dir + ':' + line + ':' + skin
        if (!runs.has(key)) runs.set(key, [])
        runs.get(key).push([at - half, at + half])
      }
    }
    for (const [key, segs] of runs) {
      const [dir, lineS, skinS] = key.split(':'),
        line = +lineS,
        skin = skinS === 'true'
      segs.sort((a, b) => a[0] - b[0])
      const merged = []
      for (const s of segs) {
        const last = merged.at(-1)
        if (last && Math.abs(last[1] - s[0]) < 0.01) last[1] = s[1]
        else merged.push([...s])
      }
      for (const [a, b] of merged) {
        const mid = (a + b) / 2,
          vertical = dir === 'W' || dir === 'E'
        wall(vertical ? line : mid, vertical ? mid : line, b - a, dirs[dir].a, set.wall, skin)
      }
    }
  }
  // Lamps along a corridor, every other cell. Most of them are dead.
  function corridorLamps(id, deadRate = 0.45, redRate = 0.3) {
    for (const b of rooms.filter((b) => b.id === id)) {
      const long = b.w >= b.d,
        n = Math.max(1, Math.round((long ? b.w : b.d) / 6))
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) / n - 0.5) * (long ? b.w : b.d)
        const x = long ? b.x + u : b.x,
          z = long ? b.z : b.z + u
        const roll = r()
        if (roll < redRate) {
          beacon(long ? x : b.x - b.w / 2 + 0.12, long ? b.z - b.d / 2 + 0.12 : z, long ? 0 : H)
          lamp(x, z, 'dead', false, 1, long ? 'x' : 'z')
        } else
          lamp(x, z, roll < redRate + deadRate ? 'dead' : 'mains', r() < 0.3, 0.75 + r() * 0.3, long ? 'x' : 'z')
      }
    }
  }

  const fuseSlots = [],
    batterySlots = []
  const fuse = (c, rr, dir) => {
    const s = spot(c, rr, dir)
    item('fuse', 'Ceramic link', s.x, s.z, s.a, 'fuse', { slot: fuseSlots.length })
    fuseSlots.push(fuseSlots.length)
  }
  const battery = (c, rr, dir) => {
    const s = spot(c, rr, dir)
    item('battery', 'Battery', s.x, s.z, s.a, 'battery', { slot: batterySlots.length })
    batterySlots.push(batterySlots.length)
  }
  const hide = (c, rr, dir, along = 0) => hideLocker(spot(c, rr, dir, along, 0.31))
  const note = (id, label, c, rr, dir) => {
    const s = spot(c, rr, dir)
    item(id, label, s.x, s.z, s.a, 'note')
  }
  const terminal = (id, label, c, rr, dir, type = 'panel') => {
    const s = spot(c, rr, dir, 0, type === 'reel' ? 0.3 : 0.28)
    item(id, label, s.x, s.z, s.a, type)
  }
  const vent = (c, rr, dx = 0.9, dz = 0) => hatch(cx(c) + dx, cz(rr) + dz)

  // ---- Rooms ----
  const dress = {
    Ward() {
      lamp(-1, 2.2, 'mains', false, 0.9)
      lamp(4.9, 2.6, 'dead', true)
      lamp(-4.9, 5.4, 'mains', false, 0.6)
      beacon(-7.38, 1.2, H)
      xy(stencil('06'), 4.5, 2.15, -1.36, 2.64, 1.87)
      xy(sign('WARD  /  00', { lit: true, wear: 0.02 }), -4.52, 2.66, -1.36, 2.27, 0.47)
      prop('gurney', -2.6, 2.4, 0.29)
      prop('gurney', -5.4, 1.2, -0.28)
      prop('cart', -4.4, 3.4)
      prop('chair', 3.1, 2.6, -0.56, true)
      prop('desk', 6.6, 0.4, -H)
      prop('locker', 7.05, 5.1, -H)
      prop('locker', 7.05, 6.66, -H)
      prop('tank', -6.6, 6.6)
      prop('rack', -4.2, 6.96, PI)
      for (let s of [-1, 1]) patch(M.line, s * 1.31, 0.012, 3, 0.085, 9, 1, 8, 0, -H)
      if (props.lift) {
        prop('lift', 0, 7.04, PI)
        block(0, 7.04, 3.5, 0.52)
      }
      xy(sign('↑  SURFACE LIFT', { lit: true, ink: '#ffd094' }), 0, 3.29, 6.67, 2.42, 0.47, PI)
      item('card', 'Staff badge', 1.93, 0.45, -0.28, 'card')
      item('wardnote', 'Intake sheet', -7.04, 3.6, H, 'note')
      item('lift', 'Surface lift', -2.51, 6.66, PI)
      item('bed', 'Loop C', -3.68, -1.2, 0, 'speaker')
      hide(14, 27, 'E')
      dangler(-3, 0.3, 6)
      lead(-1.45, 7, 8)
      stain(-2.2, 4.9, 1.4, 0.6)
    },
    Plant() {
      lamp(-30, -9, 'mains', true, 1.2)
      lamp(-24, -3, 'mains', false, 1.1)
      lamp(-24, -10, 'dead')
      beacon(-19.62, -6, -H)
      for (let i = 0; i < 3; i++) prop('generator', -31 + i * 3.5, 0.3, PI)
      prop('tank', -33.6, -2.4)
      prop('tank', -33.6, -10)
      prop('rack', -32.8, -12.96)
      prop('rack', -31.7, -12.96)
      terminal('power', 'Bus control', 1, 24, 'W')
      note('memo', 'Maintenance slip', 2, 22, 'N')
      hide(5, 22, 'N')
      battery(5, 26, 'S')
      vent(3, 24)
      xy(stencil('01'), -34.36, 2.1, -6, 2.4, 1.9, H)
      dangler(-27, -8, 10)
      lead(-26, -2, 9)
      puddle(-25.5, -7.5, 3, 2.2)
      writing('THE BUS WAKES IT', 2, 26, 'S', 0, 1.9)
    },
    Stores() {
      lamp(18, -8, 'mains', false, 1)
      lamp(25, -5, 'dead', true)
      lamp(25, -11, 'mains', true, 0.8)
      for (let i = 0; i < 3; i++) prop('rack', 14.04, -12.4 + i * 1.2, H)
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) prop('crate', 23.6 + i * 1.0, -6 - j * 0.97, r() * 0.2)
      prop('crate', 19.6, -10.4, 0.4)
      prop('crate', 20.4, -10.9, 0.1)
      prop('locker', 15.2, -1.89, PI)
      prop('locker', 23.8, -1.89, PI)
      prop('cart', 25.8, -10.5, 1.2)
      fuse(21, 23, 'E')
      fuse(18, 25, 'S')
      battery(17, 22, 'N')
      hide(21, 25, 'S')
      hide(17, 24, 'W')
      vent(19, 24)
      xy(stencil('02'), 28.36, 2.1, -6, 2.4, 1.9, -H)
      dangler(21, -6, 10)
    },
    Canteen() {
      lamp(-16, -20, 'dead')
      lamp(-12, -27, 'mains', true, 0.9)
      lamp(-8, -20, 'mains', false, 0.7)
      beacon(-19.38, -28, H)
      for (let j = 0; j < 3; j++) {
        prop('desk', -16.3, -20.5 - j * 4, 0)
        prop('chair', -17.1, -19.6 - j * 4, PI + r() * 0.6, j !== 1)
        prop('chair', -15.4, -21.5 - j * 4, r() * 0.5, true)
      }
      prop('chair', -11.5, -24.5, 1.9, true)
      for (let i = 0; i < 3; i++) prop('rack', -5.04, -26 + i * 1.2, -H)
      fuse(6, 18, 'W')
      battery(10, 20, 'S')
      hide(6, 16, 'N')
      vent(8, 18)
      stain(-12.5, -25.5, 2.2, 1.1)
      writing('SHE IS NOT YOUR SISTER', 10, 18, 'E', 0, 1.8, 3.2)
      lead(-9, -18, 10)
    },
    Hub() {
      for (let s of [-1, 1]) {
        pillar(s * 4.5, -35.5)
        pillar(s * 4.5, -42.5)
      }
      lamp(0, -39, 'mains', false, 1.3)
      lamp(-7.5, -35, 'dead')
      lamp(7.5, -43, 'dead', true)
      lamp(-7.5, -43, 'mains', true, 0.8)
      beacon(-2.2, -46.38, 0)
      beacon(10.38, -35, -H)
      prop('gurney', -7.2, -44, 1.2)
      prop('crate', 7.3, -35.4, 0.2)
      prop('crate', 8.2, -36.2, 0.7)
      prop('crate', 7.6, -36.4, 0.4)
      prop('cart', 6.4, -44.2, 0.9)
      prop('chair', -3, -37, 2.4, true)
      fuse(15, 11, 'N')
      battery(9, 15, 'W')
      hide(9, 11, 'N')
      hide(15, 15, 'S')
      vent(10, 12)
      vent(14, 14, 0, 0.9)
      writing('IT HEARS THE LIGHT', 11, 11, 'N', 0, 1.9, 3)
      stain(1.5, -40.5, 2.6, 0.2)
      stain(2.8, -42.2, 1.3, 2.1)
      dangler(0, -37, 12)
      lead(-2, -33, 12)
    },
    Dorm() {
      lamp(-16.5, -45, 'mains', true, 0.7)
      lamp(-12, -43, 'dead')
      prop('gurney', -18.3, -48.0, 0)
      prop('gurney', -15.8, -48.0, 0.06)
      prop('gurney', -13.2, -42.4, PI)
      prop('gurney', -15.4, -42.4, PI - 0.1)
      prop('locker', -22.02, -45.4, H)
      prop('chair', -20.4, -44, 0.8, true)
      fuse(8, 10, 'N')
      battery(5, 12, 'W')
      hide(5, 10, 'N')
      hide(8, 12, 'E')
      vent(6, 11)
      writing('IIII IIII IIII IIII II', 7, 10, 'N', 0, 1.4, 2.4, '#29231b')
      stain(-18.8, -45.5, 1.5, 0.4)
    },
    Relay() {
      lamp(-28.5, -36, 'mains', false, 1.1)
      lamp(-28.5, -43, 'dead', true)
      beacon(-34.38, -44, H)
      for (let i = 0; i < 3; i++) {
        prop('rack', -29.2 + i * 1.2, -44.6, 0)
        prop('rack', -29.2 + i * 1.2, -34.2, PI)
      }
      prop('desk', -33.6, -42.4, H)
      prop('chair', -32.6, -41.9, 1.2, true)
      prop('reel', -34.0, -36.4, H)
      prop('reel', -34.0, -35.4, H)
      terminal('radio', 'Tune receiver', 1, 13, 'W', 'reel')
      battery(4, 11, 'N')
      hide(4, 15, 'S')
      vent(2, 13)
      xy(stencil('03'), -22.64, 2.1, -43.5, 2.2, 1.8, -H)
      dangler(-28, -38, 10)
    },
    Records() {
      lamp(25.5, -36, 'mains', true, 1)
      lamp(25.5, -43, 'mains', false, 0.6)
      for (let i = 0; i < 3; i++) {
        prop('locker', 22.4 + i * 1.6, -43.8, 0)
        prop('locker', 22.4 + i * 1.6, -35.0, PI)
      }
      prop('desk', 29.6, -38.6, -H)
      prop('chair', 28.5, -38.4, -1.2, true)
      const t = spot(22, 12, 'E')
      item('tape', 'Patient tape', t.x, t.z, t.a, 'tape')
      note('record', 'Listening log', 19, 11, 'N')
      battery(22, 15, 'S')
      hide(19, 15, 'S')
      vent(20, 13)
      xy(stencil('04'), 19.64, 2.1, -43.5, 2.2, 1.8, H)
      dangler(25, -40, 10)
    },
    Office() {
      lamp(4.5, -52.5, 'dead')
      beacon(7.38, -53.5, -H)
      prop('desk', 5.4, -54.9, PI)
      prop('chair', 5.2, -54.0, 0.4, true)
      prop('rack', 6.96, -51.4, -H)
      battery(14, 9, 'E')
      hide(13, 9, 'S')
      vent(14, 8, 0, -0.6)
      writing('DO NOT ANSWER HER', 13, 8, 'N', 0.6, 1.9, 2.8)
    },
    Lab() {
      lamp(-27, -73.5, 'mains', false, 1.1)
      lamp(-18, -73.5, 'dead', true)
      beacon(-13.62, -76, -H)
      for (let i = 0; i < 3; i++) prop('tank', -29 + i * 2.5, -78.4)
      prop('desk', -29, -68.4, PI)
      prop('desk', -26.5, -68.4, PI)
      prop('gurney', -17, -74, 0.39)
      prop('chair', -25.4, -69.4, -2.2, true)
      terminal('lab', 'Echo test', 2, 2, 'W')
      note('labnote', 'Trial report', 6, 4, 'S')
      battery(7, 1, 'N')
      hide(7, 3, 'E')
      vent(4, 2)
      xy(stencil('05'), -31.36, 2.1, -76.5, 2.2, 1.8, H)
      stain(-17.5, -71.5, 1.8, 0.9)
    },
    Isolation() {
      lamp(19.5, -73.5, 'mains', false, 0.9)
      lamp(14, -73.5, 'dead')
      lamp(25, -73.5, 'dead')
      beacon(10.62, -68.5, H)
      for (let j = 0; j < 4; j++) prop('gurney', 13.2 + j * 2.4, -77.6, 0.05 * j)
      prop('gurney', 23.4, -70.4, PI + 0.3)
      prop('tank', 27.4, -78.4)
      prop('tank', 27.4, -68.6)
      terminal('isolation', 'Null array', 21, 2, 'E')
      note('letter', 'Folded letter', 17, 1, 'N')
      battery(16, 4, 'S')
      hide(16, 2, 'W')
      vent(19, 2)
      xy(stencil('06'), 28.36, 2.1, -76.5, 2.2, 1.8, -H)
      writing('SEVEN', 19, 4, 'S', 1.5, 2.2, 2.0)
    },
    Morgue() {
      lamp(-10.5, -57, 'mains', false, 0.6)
      beacon(-4.62, -54, -H)
      for (let j = 0; j < 2; j++) {
        prop('gurney', -12.6, -57.6 + j * 2.6, H)
        prop('gurney', -9.4, -58.6 + j * 3.1, H + 0.1)
      }
      for (let i = 0; i < 3; i++) prop('locker', -14.5 + i * 1.6, -52.89, PI)
      battery(10, 6, 'E')
      hide(7, 8, 'W')
      vent(8, 7)
      stain(-11.2, -60.1, 2, 0.3)
      writing('THEY ARE ALL JUNE', 9, 8, 'S', 0, 1.8, 2.6)
    },
    Pump() {
      lamp(15, -57, 'dead', true)
      lamp(20, -57, 'mains', true, 0.8)
      beacon(7.62, -59.5, H)
      prop('tank', 14.6, -54.2)
      prop('tank', 16.8, -54.2)
      prop('generator', 15.5, -59.6, 0)
      prop('generator', 20.6, -59.6, 0)
      battery(19, 8, 'S')
      hide(15, 8, 'W')
      vent(17, 7)
      puddle(13.5, -56.5, 5, 4)
      puddle(18.8, -57.6, 3, 1.4)
      dangler(15, -56, 12)
    },
    Receiver() {
      lamp(0, -70.5, 'mains', false, 1.5)
      lamp(0, -76.5, 'mains', true, 1.3)
      for (let s of [-1, 1]) {
        for (let j = 0; j < 4; j++) {
          prop('tank', s * 6.5, -78 + j * 2.55)
          prop('rack', s * 4.6, -77.8 + j * 1.38, s > 0 ? -H : H)
        }
        for (let i = 0; i < 6; i++)
          cable(
            [
              [s * (4 + i * 0.14), 3.64, -69.5],
              [s * 3, 2.75, -72.5],
              [s * (1.61 + i * 0.18), 2.64, -74.7],
              [s * (1.1 + i * 0.26), 3.72, -76.5],
            ],
            0.066,
          )
      }
      xy(stencil('07'), 0, 2.22, -79.34, 4.91, 3.22)
      item('receiver', 'Carrier link', 0, -76.2)
      vent(11, 1)
    },
    Vault() {
      lamp(0, -66, 'dead')
      beacon(1.38, -66, -H)
    },
    TunnelW() {
      const s = spot(1, 8, 'W', 0, 0.12)
      item('west', 'Loop A', s.x, s.z, s.a, 'speaker', { low: true })
      beacon(-33.38, -60, H, 1.25)
    },
    TunnelE() {
      const s = spot(22, 8, 'E', 0, 0.12)
      item('east', 'Loop B', s.x, s.z, s.a, 'speaker', { low: true })
      beacon(30.38, -57, -H, 1.25)
    },
    South() {
      corridorLamps('South', 0.3, 0.35)
      vent(12, 23, 0, 0.9)
      writing('STAY LOW', 12, 24, 'W', 0, 1.2, 2.2)
    },
    WestHall() {
      corridorLamps('WestHall')
      fuse(0, 21, 'W')
      hide(0, 21, 'S')
      vent(5, 21)
      prop('crate', -27.9, -16.0, 0.3)
      prop('crate', -18.2, -14.1, 0.9)
      prop('chair', -9.5, -15.9, 2.2, true)
      stain(-14, -15, 2.4, 1.6)
    },
    EastHall() {
      corridorLamps('EastHall')
      battery(22, 21, 'E')
      hide(22, 21, 'S')
      vent(16, 21)
      prop('crate', 10.4, -16.0, 0.2)
      prop('cart', 25.6, -14.0, 1.4)
      writing('LIGHTS OFF', 17, 21, 'N', 0, 1.9, 2.2)
    },
    Stair() {
      corridorLamps('Stair', 0.5, 0.4)
      prop('crate', 3.95, -19.6, 0.15)
    },
    WestWing() {
      corridorLamps('WestWing', 0.5, 0.3)
    },
    EastWing() {
      corridorLamps('EastWing', 0.5, 0.3)
    },
    WestLink() {
      corridorLamps('WestLink', 0.4, 0.4)
      vent(2, 18, 0, 0.9)
    },
    EastLink() {
      corridorLamps('EastLink', 0.4, 0.4)
      vent(21, 18, 0, 0.9)
    },
    Stub() {
      lamp(15, -48, 'dead')
      beacon(15, -52.38, 0, 2.2)
      fuse(17, 9, 'N')
      battery(17, 10, 'W')
      vent(17, 11, 0, 0.9)
      stain(15.2, -50, 1.7, 0.8)
      writing('WE SEALED IT IN HERE WITH US', 17, 12, 'E', 0, 1.8, 3.4)
    },
    Checkpoint() {
      corridorLamps('Checkpoint', 0.6, 0.4)
      hide(12, 7, 'W')
      vent(12, 9, 0, 0.9)
    },
    Deep() {
      corridorLamps('Deep', 0.55, 0.35)
      vent(6, 5)
      vent(19, 5)
      stain(-9.5, -63, 2.4, 0.4)
      puddle(6, -63.2, 4, 1.6)
    },
  }
  for (const id of Object.keys(regions)) {
    if (!regionCells[id]) continue
    structure(id)
    dress[id]?.()
    const b = bounds(id)
    commit(b.x, b.z, b.w, b.d)
  }

  // Furniture with moving parts and loose clutter, placed around everything above.
  for (const h of hatches) posts.push({ x: h.x, z: h.z, r: 0.2 })
  const wallSpots = (id) => {
    const out = []
    for (const [c, rr] of regionCells[id] || [])
      for (const dir of ['N', 'S', 'W', 'E']) {
        const e = edge(c, rr, dir)
        if (e && (e.kind === 'wall' || e.kind === 'partition')) out.push((depth, along = 0) => spot(c, rr, dir, along, depth))
      }
    return out
  }
  furnish({
    scene,
    phys,
    pools,
    M,
    r,
    walls,
    posts,
    doors,
    things,
    fixtures,
    tops,
    density,
    wallSpots,
    rooms: rooms.map((b) => ({ ...b, theme: regions[b.id]?.theme, corridor: !!regions[b.id]?.corridor })),
    block: (x, z, w, d, ry, h, solid) => block(x, z, w, d, ry, walls, h, solid),
    free: (x, z, rad) => free(x, z, rad),
  })

  // Impossible second ward above the first, visible only when returning after the tests.
  const inverted = new T.Group()
  for (let s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      let o = props.gurney()
      o.position.set(s * (1.27 + i * 1.68), 3.65, 2.5)
      o.rotation.z = Math.PI
      o.rotation.y = s * (i - 1) * 0.12
      current.add(o)
    }
  }
  batch(current, inverted)
  current = new T.Group()
  scene.add(inverted)
  // AABB test shared by actors. Low ceilings block standing players.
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
  // A walkable line: clear of walls and closed doors, and of loose chairs too.
  function path(x, z, tx, tz, pass) {
    if (!clear(x, z, tx, tz, pass)) return false
    const dx = tx - x,
      dz = tz - z,
      L = dx * dx + dz * dz || 1e-8
    for (const c of drift) {
      const px = c.position.x,
        pz = c.position.z,
        u = Math.max(0, Math.min(1, ((px - x) * dx + (pz - z) * dz) / L))
      if ((x + dx * u - px) ** 2 + (z + dz * u - pz) ** 2 < 0.27 ** 2) return false
    }
    return true
  }
  // One navigation node per cell, nudged off any furniture, plus every doorway.
  for (let d of doors) {
    d.f = 1
    doorPose(d)
  }
  const nudge = [
    [0, 0],
    [0.8, 0],
    [-0.8, 0],
    [0, 0.8],
    [0, -0.8],
    [0.8, 0.8],
    [-0.8, -0.8],
    [0.8, -0.8],
    [-0.8, 0.8],
  ]
  // Prefer a spot with room around it, so edges clear the furniture.
  for (const [k, id] of owner) {
    const [c, rr] = k.split(',').map(Number)
    const at = [0.75, 0.36]
      .flatMap((r) => nudge.map(([ox, oz]) => [cx(c) + ox, cz(rr) + oz, r]))
      .find(([x, z, r]) => free(x, z, r))
    if (at) nodes.push({ x: at[0], z: at[1], zone: id, low: !!regions[id].low })
  }
  // Cluttered cells get a denser grid, so routes thread between the props.
  for (const [k, id] of owner) {
    const [c, rr] = k.split(',').map(Number),
      x0 = cx(c),
      z0 = cz(rr)
    if (!walls.some((b) => b.r > x0 - 1.3 && b.l < x0 + 1.3 && b.b > z0 - 1.3 && b.t < z0 + 1.3)) continue
    for (const ox of [-0.85, 0, 0.85])
      for (const oz of [-0.85, 0, 0.85]) {
        const x = x0 + ox,
          z = z0 + oz
        if (free(x, z, 0.36) && !nodes.some((n) => Math.hypot(n.x - x, n.z - z) < 0.7))
          nodes.push({ x, z, zone: id, low: !!regions[id].low })
      }
  }
  // A node in front of everything usable, so every item and locker is on the graph.
  for (const o of things) {
    const x = o.x + Math.sin(o.a || 0) * 0.95,
      z = o.z + Math.cos(o.a || 0) * 0.95
    if (free(x, z, 0.36) && !nodes.some((n) => Math.hypot(n.x - x, n.z - z) < 0.9))
      nodes.push({ x, z, zone: roomAt(x, z).id, low: !!regions[roomAt(x, z).id]?.low })
  }
  for (let d of doors) {
    nodes.push({ x: d.x, z: d.z, zone: roomAt(d.x, d.z).id, door: d })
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
        if (free(nx, nz, 0.5) && roomAt(nx, nz) === roomAt(x, z) && Math.hypot(nx - p.x, nz - p.z) > 2.6) {
          o.position.set(nx, 0, nz)
          o.rotation.y = Math.atan2(p.x - nx, p.z - nz)
          break
        }
      }
      return o.position
    }
  }
  function tick(dt, p, clock, lock, hidden) {
    inverted.visible = p.stage === 5 && p.z > -2 && Math.abs(p.x) < 8
    for (let d of doors) {
      let dist = Math.hypot(p.x - d.x, p.z - d.z)
      const shut = lock(d)
      if (d.shut !== shut) {
        d.shut = shut
        const col = shut ? 0xff3511 : 0x45ffb0
        d.led.color.set(col).multiplyScalar(d.led.userData.strength)
        d.bar.color.set(col).multiplyScalar(d.bar.userData.strength)
        d.wash.color.set(col)
      }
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
      // Markers only show at arm's length. Everything else has to be found.
      o.mark.visible = o.glow.visible = dist < (o.type === 'hide' ? 2.2 : 4.2) && !taken
      if (o.model) o.model.visible = !taken && dist < 22
      if (o.mark.visible) {
        o.mark.scale.setScalar(Math.max(0.12, 0.04 * dist) * (1 + 0.07 * Math.sin(clock * 4)))
        o.glow.material.opacity = 0.16 + 0.08 * Math.sin(clock * 4)
      }
    }
    // Locker doors and vent grates swing toward where they are told to be.
    for (const L of lockers) {
      L.swing += (L.open - L.swing) * Math.min(1, dt * (L.open > L.swing ? 9 : 4))
      L.hinge.children[0].rotation.y = -L.swing * 1.75
      // From inside, the slatted door is drawn as an overlay instead.
      L.hinge.visible = Math.hypot(p.x - L.x, p.z - L.z) < 24 && p.hidden !== L
    }
    for (const h of hatches) {
      h.swing += (h.open - h.swing) * Math.min(1, dt * (h.open > h.swing ? 7 : 1.6))
      h.hinge.rotation.z = -h.swing * 1.45
      h.hinge.visible = Math.hypot(p.x - h.x, p.z - h.z) < 26
      if (h.open > 0) h.open = Math.max(0, h.open - dt * 0.12)
    }
    for (const F of fixtures) {
      F.update(dt)
      F.group.visible = Math.abs(p.x - F.group.position.x) < 17 && Math.abs(p.z - F.group.position.z) < 17
    }
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i]
      c.g.visible = Math.abs(p.x - c.x) < 18 + c.w / 2 && Math.abs(p.z - c.z) < 18 + c.d / 2
    }
    for (let i = 0; i < drift.length; i++) {
      const o = drift[i]
      const dx = o.position.x - p.x
      const dz = o.position.z - p.z
      o.visible = dx * dx + dz * dz < 400
    }
  }
  const fEye = new T.Frustum()
  const fShadow = new T.Frustum()
  const mProj = new T.Matrix4()
  const fPair = [fEye, fShadow]
  const fSingle = [fEye]
  function cullPools(eye, shadowCam, shadowActive) {
    mProj.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)
    fEye.setFromProjectionMatrix(mProj)
    let list = fSingle
    if (shadowActive && shadowCam) {
      mProj.multiplyMatrices(shadowCam.projectionMatrix, shadowCam.matrixWorldInverse)
      fShadow.setFromProjectionMatrix(mProj)
      list = fPair
    }
    for (let i = 0; i < pools.length; i++) pools[i].cull(list)
  }
  return {
    walls,
    drift,
    lights,
    doors,
    things,
    nodes,
    low,
    hatches,
    lockers,
    fuseSlots,
    batterySlots,
    free,
    clear,
    path,
    shift,
    tick,
    roomAt,
    glow: M.glow,
    phys,
    fixtures,
    pools,
    cullPools,
  }
}
