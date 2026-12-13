import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { InstancePool } from 'web-fps-engine'
import { boxPoints, cylPoints } from 'web-fps-engine/physics'
import { canvas, texture, seed } from './surfaces.js'
// Loose clutter and furniture with moving parts. None of it is needed to
// finish the game; it is there to be pushed, opened, picked up and dropped.
const PI = Math.PI
function paper(rand) {
  const g = canvas(256)
  g.fillStyle = '#b89a6a'
  g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 1800; i++) {
    g.fillStyle = rand() < 0.5 ? '#a0835544' : '#d1b78a33'
    g.fillRect(rand() * 256, rand() * 256, 1 + rand() * 3, 1)
  }
  // Packing tape across the middle and a stencilled stock mark.
  g.fillStyle = '#c9b48ccc'
  g.fillRect(0, 112, 256, 32)
  g.fillStyle = '#3b2a1acc'
  g.font = 'bold 30px Barlow, sans-serif'
  g.fillText('ORPHEUS  B6', 22, 64)
  g.font = '22px Plex, monospace'
  g.fillText('▲ THIS SIDE UP', 26, 206)
  return texture(g)
}
function label(rand, base, ink, text) {
  const g = canvas(256, 128)
  g.fillStyle = base
  g.fillRect(0, 0, 256, 128)
  g.fillStyle = ink
  g.fillRect(0, 34, 256, 54)
  g.fillStyle = base
  g.font = 'bold 34px Barlow, sans-serif'
  g.fillText(text, 18, 74)
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rand() < 0.6 ? '#00000022' : '#5a2a1022'
    g.fillRect(rand() * 256, rand() * 128, 1 + rand() * 4, 1 + rand() * 2)
  }
  return texture(g)
}
export function furnish(k) {
  const { scene, phys, M, r, block, free, fixtures, posts, doors, things, density, pools } = k
  const rand = seed(4410)
  const std = (o) => new T.MeshStandardMaterial(o)
  const mat = {
    card: std({ map: paper(rand), roughness: 0.92 }),
    tin: std({ map: label(rand, '#c9c3ad', '#8f2a1c', 'BEANS  /  B6'), roughness: 0.42, metalness: 0.55 }),
    paint: std({ map: label(rand, '#3d5a54', '#d9cfb0', 'FLOOR ENAMEL'), roughness: 0.5, metalness: 0.45 }),
    glassG: std({ color: 0x2f5a3a, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.78 }),
    glassB: std({ color: 0x5a3315, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.8 }),
    cap: std({ color: 0xb9b3a2, roughness: 0.35, metalness: 0.8 }),
    jar: std({ color: 0xe08a2c, roughness: 0.3, transparent: true, opacity: 0.88 }),
    white: std({ color: 0xe4dfd2, roughness: 0.45 }),
    binders: [0x1d2b44, 0x6a1f1a, 0x1c1f1e, 0x2f4a33].map((color) => std({ color, roughness: 0.62 })),
    pages: std({ color: 0xd8d2bf, roughness: 0.9 }),
    zinc: std({ color: 0x9aa3a0, roughness: 0.32, metalness: 0.85 }),
    red: std({ color: 0x8e1d14, roughness: 0.35, metalness: 0.3 }),
    blue: std({ color: 0x1e3c5c, roughness: 0.4, metalness: 0.5 }),
    black: std({ color: 0x151717, roughness: 0.6 }),
    glass: std({ color: 0x9fc6c0, roughness: 0.04, metalness: 0.6, transparent: true, opacity: 0.22, depthWrite: false }),
    enamel: M.white,
    cab: (() => {
      const m = M.green.clone()
      m.color.set(0x5f6a64)
      return m
    })(),
  }
  // ---- Loose objects ----
  const geo = {}
  const cyl = (rad, h, seg = 14) => new T.CylinderGeometry(rad, rad, h, seg)
  function shape(kind) {
    if (geo[kind]) return geo[kind]
    let g
    if (kind === 'bottle') {
      const body = cyl(0.036, 0.19),
        shoulder = new T.CylinderGeometry(0.014, 0.036, 0.05, 14),
        neck = cyl(0.013, 0.05, 10)
      shoulder.translate(0, 0.12, 0)
      neck.translate(0, 0.17, 0)
      body.translate(0, 0, 0)
      g = mergeGeometries([body, shoulder, neck])
      g.translate(0, -0.03, 0)
    } else if (kind === 'mug') {
      const body = cyl(0.042, 0.095),
        handle = new T.TorusGeometry(0.026, 0.008, 6, 12, PI)
      handle.rotateZ(-PI / 2)
      handle.translate(0.042, 0, 0)
      g = mergeGeometries([body.toNonIndexed(), handle.toNonIndexed()])
    } else if (kind === 'bucket') {
      g = new T.CylinderGeometry(0.15, 0.115, 0.27, 16, 1, true)
      const bottom = new T.CircleGeometry(0.115, 16)
      bottom.rotateX(PI / 2)
      bottom.translate(0, -0.135, 0)
      g = mergeGeometries([g.toNonIndexed(), bottom.toNonIndexed()])
    } else if (kind === 'extinguisher') {
      const body = cyl(0.075, 0.42),
        top = new T.SphereGeometry(0.075, 14, 7, 0, PI * 2, 0, PI / 2),
        valve = cyl(0.02, 0.07, 8)
      top.translate(0, 0.21, 0)
      valve.translate(0, 0.28, 0)
      g = mergeGeometries([body.toNonIndexed(), top.toNonIndexed(), valve.toNonIndexed()])
      g.translate(0, -0.03, 0)
    } else if (kind === 'toolbox') {
      const body = new T.BoxGeometry(0.44, 0.17, 0.2),
        handle = new T.BoxGeometry(0.22, 0.02, 0.025)
      handle.translate(0, 0.11, 0)
      g = mergeGeometries([body, handle])
    }
    return (geo[kind] = g)
  }
  // kind: [size w,h,d], mass, sound, material(s), points, breakable
  const KINDS = {
    box: () => {
      const s = 0.32 + rand() * 0.22
      return { size: [s * 1.25, s * 0.85, s], mass: 1.2 + s * 4, sound: 'card', mat: mat.card, label: 'Cardboard box' }
    },
    can: () => ({ size: [0.13, 0.15, 0.13], cyl: 0.065, mass: 0.45, sound: 'tin', mat: mat.tin, label: 'Tin can' }),
    paint: () => ({ size: [0.17, 0.2, 0.17], cyl: 0.085, mass: 1.6, sound: 'tin', mat: mat.paint, label: 'Paint tin' }),
    bottle: () => ({
      size: [0.072, 0.29, 0.072],
      cyl: 0.036,
      mass: 0.5,
      sound: 'glass',
      geo: shape('bottle'),
      mat: rand() < 0.5 ? mat.glassG : mat.glassB,
      breakable: true,
      label: 'Bottle',
    }),
    jar: () => ({ size: [0.05, 0.08, 0.05], cyl: 0.025, mass: 0.12, sound: 'plastic', mat: mat.jar, label: 'Pill bottle' }),
    binder: () => ({
      size: [0.06, 0.31, 0.27],
      mass: 0.9,
      sound: 'card',
      mat: mat.binders[Math.floor(rand() * 4)],
      label: 'Binder',
    }),
    bucket: () => ({ size: [0.3, 0.27, 0.3], cyl: 0.15, mass: 0.9, sound: 'tin', geo: shape('bucket'), mat: mat.zinc, label: 'Bucket', side: true }),
    extinguisher: () => ({
      size: [0.15, 0.5, 0.15],
      cyl: 0.075,
      mass: 5.5,
      sound: 'heavy',
      geo: shape('extinguisher'),
      mat: mat.red,
      label: 'Fire extinguisher',
    }),
    toolbox: () => ({ size: [0.44, 0.19, 0.2], mass: 3.6, sound: 'heavy', geo: shape('toolbox'), mat: rand() < 0.5 ? mat.red : mat.blue, label: 'Toolbox' }),
    mug: () => ({ size: [0.09, 0.095, 0.09], cyl: 0.042, mass: 0.3, sound: 'glass', geo: shape('mug'), mat: mat.white, breakable: true, label: 'Mug' }),
    tray: () => ({ size: [0.34, 0.03, 0.24], mass: 0.5, sound: 'tin', mat: mat.zinc, label: 'Steel tray' }),
    ream: () => ({ size: [0.3, 0.06, 0.22], mass: 1.2, sound: 'card', mat: mat.pages, label: 'Paper' }),
  }
  const boxGeos = new Map()
  const poolMap = new Map()
  const unitBox = new T.BoxGeometry(1, 1, 1)
  const tmpPos = new T.Vector3()
  const tmpQuat = new T.Quaternion()
  const tmpEuler = new T.Euler()
  const tmpScale = new T.Vector3()
  const tmpMat = new T.Matrix4()
  function poolFor(geo, m) {
    const key = geo.uuid + ':' + m.uuid
    let pool = poolMap.get(key)
    if (!pool) {
      if (!geo.boundingSphere) geo.computeBoundingSphere()
      const bigEnough = (geo.boundingSphere?.radius ?? 0) >= 0.14
      pool = new InstancePool(geo, m, {
        capacity: 16,
        dynamic: true,
        castShadow: !m.transparent && bigEnough,
        receiveShadow: !m.transparent,
      })
      poolMap.set(key, pool)
      pools.push(pool)
      scene.add(pool.mesh)
    }
    return pool
  }
  function spawn(kind, x, y, z, yaw = 0, shelf = null) {
    const o = KINDS[kind]()
    const [w, h, d] = o.size
    let g = o.geo
    let sx = 1,
      sy = 1,
      sz = 1
    if (!g) {
      if (o.cyl) {
        const id = kind + ':' + o.cyl + ':' + h
        if (!boxGeos.has(id)) boxGeos.set(id, cyl(o.cyl, h))
        g = boxGeos.get(id)
      } else {
        // Share a single unit BoxGeometry across all box-shaped clutter (cardboard boxes, binders, trays, reams).
        g = unitBox
        sx = w
        sy = h
        sz = d
      }
    }
    tmpPos.set(x, y + h / 2 + 0.004, z)
    tmpEuler.set(0, yaw, 0, 'YXZ')
    if ((o.side && rand() < 0.3) || (kind === 'bottle' && !shelf && rand() < 0.35)) {
      tmpEuler.set(PI / 2, yaw, 0, 'YXZ')
      tmpPos.y = y + w / 2 + 0.004
    }
    tmpQuat.setFromEuler(tmpEuler)
    tmpScale.set(sx, sy, sz)
    tmpMat.compose(tmpPos, tmpQuat, tmpScale)
    const pool = poolFor(g, o.mat)
    const handle = pool.add(tmpMat, true)
    return phys.add(
      { position: tmpPos, quaternion: tmpQuat },
      {
        size: o.size,
        mass: o.mass,
        kind: o.sound,
        points: o.cyl ? cylPoints(o.cyl, h, kind === 'bottle' || kind === 'mug' || kind === 'jar' ? 8 : 10) : boxPoints(w, h, d),
        breakable: o.breakable,
        label: o.label,
        shelf,
        bounce: o.sound === 'tin' ? 0.3 : o.sound === 'card' ? 0.08 : 0.2,
        friction: o.cyl ? 0.4 : 0.6,
        pool,
        handle,
        scale: tmpScale,
      },
    )
  }
  // ---- Fixtures: furniture with parts that move ----
  const part = (parent, m, x, y, z, w, h, d) => {
    const o = new T.Mesh(boxUnit, m)
    o.position.set(x, y, z)
    o.scale.set(w, h, d)
    o.castShadow = o.receiveShadow = true
    parent.add(o)
    return o
  }
  const boxUnit = new T.BoxGeometry()
  function mergeDirect(parent) {
    const byMat = new Map()
    const remove = []
    for (let i = 0; i < parent.children.length; i++) {
      const ch = parent.children[i]
      if (!ch.isMesh) continue
      const k = ch.material.uuid + ':' + (ch.castShadow ? 1 : 0)
      let bucket = byMat.get(k)
      if (!bucket) byMat.set(k, (bucket = [ch.material, ch.castShadow, ch.receiveShadow, []]))
      ch.updateMatrix()
      const g = ch.geometry.clone()
      g.applyMatrix4(ch.matrix)
      bucket[3].push(g)
      remove.push(ch)
    }
    for (let i = 0; i < remove.length; i++) parent.remove(remove[i])
    for (const [m, cast, recv, gs] of byMat.values()) {
      const merged = gs.length === 1 ? gs[0] : mergeGeometries(gs)
      if (gs.length > 1) for (let i = 0; i < gs.length; i++) gs[i].dispose()
      const o = new T.Mesh(merged, m)
      o.castShadow = cast
      o.receiveShadow = recv
      parent.add(o)
    }
  }
  // A local box of a fixture as a world physics solid (fixtures turn in 90° steps).
  function solidOf(G, x, y, z, w, h, d) {
    const c = Math.abs(Math.round(Math.cos(G.rotation.y))),
      s = Math.abs(Math.round(Math.sin(G.rotation.y)))
    const p = new T.Vector3(x, y, z).applyEuler(G.rotation).add(G.position)
    const hw = (w * c + d * s) / 2,
      hd = (w * s + d * c) / 2
    phys.solid(p.x - hw, p.y - h / 2, p.z - hd, p.x + hw, p.y + h / 2, p.z + hd)
  }
  const worldAt = (G, x, y, z) => new T.Vector3(x, y, z).applyEuler(G.rotation).add(G.position)
  function filing(s) {
    const G = new T.Group()
    G.position.set(s.x, 0, s.z)
    G.rotation.y = s.a
    const W = 0.48,
      D = 0.62,
      H = 1.33
    part(G, mat.cab, -W / 2 + 0.01, H / 2, 0, 0.02, H, D)
    part(G, mat.cab, W / 2 - 0.01, H / 2, 0, 0.02, H, D)
    part(G, mat.cab, 0, H - 0.01, 0, W, 0.02, D)
    part(G, mat.cab, 0, 0.03, 0, W, 0.06, D)
    part(G, mat.cab, 0, H / 2, -D / 2 + 0.01, W, H, 0.02)
    block(s.x, s.z, s.a % PI ? D : W, s.a % PI ? W : D, 0, H, false)
    solidOf(G, 0, H / 2, 0, W, H, D)
    const F = { kind: 'drawers', group: G, parts: [] }
    for (let i = 0; i < 4; i++) {
      const y = 0.2 + i * 0.31
      const dr = new T.Group()
      dr.position.set(0, y, 0)
      G.add(dr)
      part(dr, mat.cab, 0, 0, D / 2 - 0.01, W - 0.03, 0.29, 0.02)
      part(dr, M.steel, 0, 0.07, D / 2 + 0.012, 0.15, 0.022, 0.028)
      part(dr, mat.white, 0, -0.04, D / 2 + 0.002, 0.1, 0.05, 0.004)
      part(dr, M.dark, 0, -0.12, -0.02, W - 0.07, 0.012, D - 0.08)
      for (const sx of [-1, 1]) part(dr, M.dark, sx * (W / 2 - 0.045), -0.04, -0.02, 0.008, 0.16, D - 0.08)
      part(dr, M.dark, 0, -0.04, -D / 2 + 0.06, W - 0.07, 0.16, 0.008)
      // Hanging folders, a few pulled up at odd angles.
      for (let j = 0; j < 6; j++) {
        const f = part(dr, j % 3 ? mat.card : mat.pages, (rand() - 0.5) * 0.04, -0.03, -0.2 + j * 0.065, W - 0.12, 0.17, 0.008)
        f.rotation.x = (rand() - 0.5) * 0.3
        f.castShadow = false
      }
      mergeDirect(dr)
      const handle = { x: 0, y, z: D / 2 + 0.03 }
      F.parts.push({ g: dr, f: 0, open: 0, handle, base: D / 2 })
    }
    mergeDirect(G)
    F.update = (dt) => {
      for (const d of F.parts) {
        d.f += (d.open - d.f) * Math.min(1, dt * 7)
        d.g.position.z = d.f * 0.42
      }
    }
    F.targets = F.parts.map((d) => ({
      fixture: F,
      d,
      get at() {
        return worldAt(G, d.handle.x, d.handle.y, d.handle.z + d.f * 0.42)
      },
      label: () => (d.open ? 'Close drawer' : 'Open drawer'),
      use: () => {
        d.open = d.open ? 0 : 1
        return 'drawer'
      },
      rad: 0.15,
    }))
    scene.add(G)
    fixtures.push(F)
    return F
  }
  function swingUpdate(F) {
    F.update = (dt) => {
      F.f += (F.open - F.f) * Math.min(1, dt * (F.open ? 5 : 7))
      for (const l of F.leaves) l.hinge.rotation.y = l.side * F.f * 1.9
    }
  }
  // A white enamel medicine cabinet on the wall, glass doors, bottles inside.
  function medicine(s) {
    const G = new T.Group()
    G.position.set(s.x, 0, s.z)
    G.rotation.y = s.a
    const W = 0.78,
      D = 0.26,
      H = 0.76,
      Y = 1.22
    const F = { kind: 'cabinet', group: G, leaves: [], f: 0, open: 0 }
    part(G, mat.enamel, -W / 2 + 0.01, Y + H / 2, 0, 0.02, H, D)
    part(G, mat.enamel, W / 2 - 0.01, Y + H / 2, 0, 0.02, H, D)
    part(G, mat.enamel, 0, Y + H - 0.01, 0, W, 0.02, D)
    part(G, mat.enamel, 0, Y + 0.01, 0, W, 0.02, D)
    part(G, mat.enamel, 0, Y + H / 2, -D / 2 + 0.01, W, H, 0.02)
    for (const sx of [-1, 1]) solidOf(G, sx * (W / 2 - 0.01), Y + H / 2, 0, 0.02, H, D)
    solidOf(G, 0, Y + H / 2, -D / 2 + 0.01, W, H, 0.02)
    for (const yy of [Y + 0.01, Y + 0.27, Y + 0.52]) {
      part(G, mat.enamel, 0, yy, 0, W - 0.03, 0.014, D - 0.03)
      solidOf(G, 0, yy, 0, W - 0.03, 0.02, D - 0.03)
    }
    // A red cross on the top rail.
    part(G, mat.red, 0, Y + H + 0.06, 0.06, 0.1, 0.03, 0.01)
    part(G, mat.red, 0, Y + H + 0.06, 0.06, 0.03, 0.1, 0.01)
    part(G, mat.enamel, 0, Y + H + 0.06, 0.04, 0.2, 0.14, 0.04)
    for (const side of [-1, 1]) {
      const hinge = new T.Group()
      hinge.position.set(side * (W / 2), Y + H / 2, D / 2 + 0.012)
      G.add(hinge)
      const leaf = new T.Group()
      leaf.position.x = -side * W * 0.25
      hinge.add(leaf)
      part(leaf, mat.enamel, 0, H / 2 - 0.02, 0, W / 2 - 0.01, 0.04, 0.02)
      part(leaf, mat.enamel, 0, -H / 2 + 0.02, 0, W / 2 - 0.01, 0.04, 0.02)
      part(leaf, mat.enamel, side * (W / 4 - 0.025), 0, 0, 0.04, H, 0.02)
      part(leaf, mat.enamel, -side * (W / 4 - 0.025), 0, 0, 0.04, H, 0.02)
      const pane = part(leaf, mat.glass, 0, 0, 0, W / 2 - 0.08, H - 0.08, 0.006)
      pane.castShadow = false
      part(leaf, M.steel, -side * (W / 4 - 0.06), 0, 0.02, 0.015, 0.09, 0.02)
      mergeDirect(leaf)
      F.leaves.push({ hinge, side })
    }
    mergeDirect(G)
    swingUpdate(F)
    F.targets = [
      {
        fixture: F,
        at: worldAt(G, 0, Y + H / 2, D / 2 + 0.04),
        label: () => (F.open ? 'Close cabinet' : 'Open cabinet'),
        use: () => {
          F.open = F.open ? 0 : 1
          return 'cabinet'
        },
        rad: 0.4,
      },
    ]
    scene.add(G)
    fixtures.push(F)
    G.updateMatrixWorld(true)
    for (const yy of [Y + 0.02, Y + 0.28, Y + 0.53]) {
      if (rand() < 0.35) continue
      let u = -W / 2 + 0.08
      while (u < W / 2 - 0.08) {
        if (rand() < 0.45) {
          const kind = rand() < 0.55 ? 'jar' : 'bottle'
          const p = worldAt(G, u, yy + 0.007, -0.02 + (rand() - 0.5) * 0.06)
          spawn(kind, p.x, p.y, p.z, rand() * PI, F)
        }
        u += 0.09 + rand() * 0.05
      }
    }
    return F
  }
  // A tall steel supply cabinet: louvred doors, three shelves of stock.
  function supply(s, stock) {
    const G = new T.Group()
    G.position.set(s.x, 0, s.z)
    G.rotation.y = s.a
    const W = 0.92,
      D = 0.46,
      H = 1.9
    const F = { kind: 'cabinet', group: G, leaves: [], f: 0, open: 0 }
    const sides = [
      [-W / 2 + 0.01, H / 2, 0, 0.02, H, D],
      [W / 2 - 0.01, H / 2, 0, 0.02, H, D],
      [0, H - 0.01, 0, W, 0.02, D],
      [0, H / 2, -D / 2 + 0.01, W, H, 0.02],
      [0, 0.05, 0, W, 0.1, D],
    ]
    for (const b of sides) {
      part(G, mat.cab, ...b)
      solidOf(G, ...b)
    }
    const shelves = [0.1, 0.58, 1.06, 1.46]
    for (const yy of shelves.slice(1)) {
      part(G, M.steel, 0, yy, 0, W - 0.03, 0.02, D - 0.03)
      solidOf(G, 0, yy, 0, W - 0.03, 0.024, D - 0.03)
    }
    block(s.x, s.z, s.a % PI ? D : W, s.a % PI ? W : D, 0, H, false)
    for (const side of [-1, 1]) {
      const hinge = new T.Group()
      hinge.position.set(side * (W / 2), H / 2 + 0.03, D / 2 + 0.012)
      G.add(hinge)
      const leaf = new T.Group()
      leaf.position.x = -side * W * 0.25
      hinge.add(leaf)
      part(leaf, mat.cab, 0, 0, 0, W / 2 - 0.008, H - 0.1, 0.022)
      for (let i = 0; i < 6; i++) part(leaf, M.dark, 0, 0.55 + i * 0.045, 0.013, W / 2 - 0.14, 0.012, 0.01)
      part(leaf, M.steel, -side * (W / 4 - 0.05), 0.02, 0.025, 0.02, 0.16, 0.025)
      mergeDirect(leaf)
      F.leaves.push({ hinge, side })
    }
    mergeDirect(G)
    swingUpdate(F)
    F.targets = [
      {
        fixture: F,
        at: worldAt(G, 0, 1.05, D / 2 + 0.04),
        label: () => (F.open ? 'Close cabinet' : 'Open cabinet'),
        use: () => {
          F.open = F.open ? 0 : 1
          return 'cabinet'
        },
        rad: 0.55,
      },
    ]
    scene.add(G)
    fixtures.push(F)
    for (const yy of shelves) {
      let u = -W / 2 + 0.12
      while (u < W / 2 - 0.12) {
        const kind = stock[Math.floor(rand() * stock.length)]
        const p = worldAt(G, u, yy + (yy === 0.1 ? 0.0 : 0.012), -0.04 + (rand() - 0.5) * 0.08)
        if (yy === 0.1) p.y = 0.1
        if (rand() < 0.5) spawn(kind, p.x, p.y, p.z, s.a + (rand() - 0.5) * 0.3, F)
        u += kind === 'box' ? 0.36 : 0.2
      }
    }
    return F
  }
  // ---- Placement ----
  // Wall spots that are clear of doors, items, wall posts and furniture.
  const placed = []
  function clearSpot(s, w, d, floor = true) {
    for (const p of posts) if (Math.hypot(p.x - s.x, p.z - s.z) < p.r + w / 2 + 0.12) return false
    for (const dd of doors) if (Math.hypot(dd.x - s.x, dd.z - s.z) < 1.9) return false
    for (const t of things) if (Math.hypot(t.x - s.x, t.z - s.z) < 1.45) return false
    for (const p of placed) if (Math.hypot(p.x - s.x, p.z - s.z) < 1.2) return false
    // Footprint must not overlap any blocking rectangle except the wall behind it.
    const across = Math.abs(Math.sin(s.a)) > 0.5
    const hw = (across ? d : w) / 2 - 0.03,
      hd = (across ? w : d) / 2 - 0.03
    for (const b of k.walls) if (s.x + hw > b.l && s.x - hw < b.r && s.z + hd > b.t && s.z - hd < b.b) return false
    if (!floor) return true
    return free(s.x + Math.sin(s.a) * (d / 2 + 0.55), s.z + Math.cos(s.a) * (d / 2 + 0.55), 0.36)
  }
  const plan = {
    Ward: [['medicine', 2], ['supply', 1, ['jar', 'bottle', 'box', 'tray']]],
    Plant: [['supply', 2, ['paint', 'toolbox', 'can', 'box']]],
    Stores: [['supply', 2, ['box', 'can', 'paint', 'toolbox']], ['filing', 1]],
    Canteen: [['supply', 1, ['can', 'mug', 'box', 'tray']]],
    Hub: [['filing', 1], ['supply', 1, ['box', 'paint', 'can']]],
    Dorm: [['filing', 1], ['medicine', 1]],
    Relay: [['filing', 2]],
    Records: [['filing', 3]],
    Office: [['filing', 2]],
    Lab: [['medicine', 2], ['filing', 1]],
    Isolation: [['medicine', 2]],
    Morgue: [['medicine', 1], ['filing', 1]],
    Pump: [['supply', 1, ['paint', 'toolbox', 'bucket']]],
    Receiver: [['filing', 1]],
  }
  const size = { filing: [0.48, 0.62], medicine: [0.78, 0.26], supply: [0.92, 0.46] }
  for (const [id, list] of Object.entries(plan)) {
    const cands = k.wallSpots(id)
    for (let i = cands.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[cands[i], cands[j]] = [cands[j], cands[i]]
    }
    for (const [type, count, stock] of list) {
      let made = 0
      for (const c of cands) {
        if (made >= count) break
        const [w, d] = size[type]
        const s = c(d / 2)
        if (!clearSpot(s, w, d, type !== 'medicine')) continue
        placed.push(s)
        posts.push({ x: s.x, z: s.z, r: w / 2 })
        if (type === 'filing') filing(s)
        else if (type === 'medicine') medicine(s)
        else supply(s, stock)
        made++
      }
    }
  }
  // Loose things on the floor along the walls, and on desks and crates.
  const loose = {
    clinic: ['bottle', 'jar', 'tray', 'box', 'binder', 'bucket'],
    plant: ['paint', 'toolbox', 'can', 'bucket', 'paint', 'box'],
    archive: ['binder', 'box', 'ream', 'mug', 'binder'],
    deep: ['box', 'can', 'bottle', 'bucket'],
    cold: ['tray', 'bottle', 'jar', 'bucket', 'box'],
    canteen: ['mug', 'can', 'bottle', 'tray', 'box'],
    service: ['box', 'can', 'bottle', 'bucket', 'box', 'paint'],
    tunnel: [],
  }
  for (const room of k.rooms) {
    const pool = loose[room.theme]
    if (!pool?.length) continue
    const n = Math.round(((room.w * room.d) / (room.corridor ? 70 : 24)) * density)
    let tries = 0,
      made = 0
    while (made < n && tries++ < n * 12) {
      const cands = k.wallSpots(room.id)
      if (!cands.length) break
      const kind = pool[Math.floor(rand() * pool.length)]
      const s = cands[Math.floor(rand() * cands.length)](0.18 + rand() * 0.45, (rand() - 0.5) * 2.4)
      if (Math.abs(s.x - room.x) > room.w / 2 - 0.2 || Math.abs(s.z - room.z) > room.d / 2 - 0.2) continue
      if (!free(s.x, s.z, 0.26)) continue
      if (doors.some((d) => Math.hypot(d.x - s.x, d.z - s.z) < 1.5)) continue
      if (things.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < 0.8)) continue
      spawn(kind, s.x, 0, s.z, rand() * PI * 2)
      made++
      // Sometimes a little pile.
      if (kind === 'box' && rand() < 0.35) spawn('box', s.x + (rand() - 0.5) * 0.1, 0.5, s.z + (rand() - 0.5) * 0.1, rand() * PI)
    }
  }
  for (const t of k.tops) {
    if (rand() > 0.75 * density + 0.15) continue
    const pool = loose[t.theme]?.filter((x) => !['extinguisher', 'bucket', 'box'].includes(x))
    if (!pool?.length) continue
    const count = 1 + Math.floor(rand() * 3)
    for (let i = 0; i < count; i++) {
      const u = (rand() - 0.5) * t.w * 0.6,
        v = (rand() - 0.5) * t.d * 0.5
      const x = t.x + Math.cos(t.a) * u + Math.sin(t.a) * v,
        z = t.z - Math.sin(t.a) * u + Math.cos(t.a) * v
      spawn(pool[Math.floor(rand() * pool.length)], x, t.h, z, rand() * PI * 2)
    }
  }
  return { spawn }
}
