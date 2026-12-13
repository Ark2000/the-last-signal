import * as T from 'three'
// A small rigid-body simulation for loose props. Every collider in the station
// is an axis-aligned box or the floor, so a body only needs a handful of local
// contact points (box corners, cylinder rims) tested against those boxes.
// Sequential impulses with friction, positional correction and sleeping keep
// it stable enough to kick a bucket across a room or stack a can on a desk.
const V = T.Vector3
const G = 9.8
const CELL = 2
const key = (i, k) => i * 4096 + k
const tmp = new V(),
  r = new V(),
  n = new V(),
  vp = new V(),
  rn = new V(),
  J = new V(),
  m3 = new T.Matrix3(),
  rot = new T.Matrix3(),
  qd = new T.Quaternion()
export function boxPoints(w, h, d) {
  const out = []
  for (const x of [-w / 2, w / 2]) for (const y of [-h / 2, h / 2]) for (const z of [-d / 2, d / 2]) out.push(new V(x, y, z))
  return out
}
export function cylPoints(rad, h, k = 10) {
  const out = []
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2
    for (const y of [-h / 2, h / 2]) out.push(new V(Math.cos(a) * rad, y, Math.sin(a) * rad))
  }
  return out
}
export class Physics {
  constructor() {
    this.bodies = []
    this.grid = new Map()
    this.dynamic = []
    this.held = null
    this.time = 0
    this.onImpact = null
    this.onBreak = null
  }
  // A static box. y0..y1 is its height; walls run floor to ceiling.
  solid(x0, y0, z0, x1, y1, z1) {
    const s = { min: [x0, y0, z0], max: [x1, y1, z1] }
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let k = Math.floor(z0 / CELL); k <= Math.floor(z1 / CELL); k++) {
        const c = key(i + 2048, k + 2048)
        if (!this.grid.has(c)) this.grid.set(c, [])
        this.grid.get(c).push(s)
      }
    return s
  }
  add(mesh, o) {
    const [w, h, d] = o.size,
      mass = o.mass ?? 1
    const b = {
      mesh,
      points: o.points ?? boxPoints(w, h, d),
      pos: mesh.position.clone(),
      q: mesh.quaternion.clone(),
      v: new V(),
      w: new V(),
      invMass: 1 / mass,
      mass,
      // Solid box inertia, in the body frame.
      invI: new V(12 / (mass * (h * h + d * d)), 12 / (mass * (w * w + d * d)), 12 / (mass * (w * w + h * h))),
      radius: Math.hypot(w, h, d) / 2,
      flat: Math.max(w, d) / 2,
      half: h / 2,
      kind: o.kind ?? 'wood',
      label: o.label,
      breakable: !!o.breakable,
      carry: mass <= 9,
      sleeping: true,
      idle: 0,
      heard: 0,
      thrown: false,
      gone: false,
      shelf: o.shelf ?? null,
      e: o.bounce ?? 0.22,
      mu: o.friction ?? 0.55,
    }
    this.bodies.push(b)
    return b
  }
  wake(b) {
    if (b.gone) return
    if (b.shelf) {
      if (!b.shelf.open) return
      b.shelf = null
    }
    b.sleeping = false
    b.idle = 0
  }
  near(x, z, rad) {
    const out = new Set()
    for (let i = Math.floor((x - rad) / CELL); i <= Math.floor((x + rad) / CELL); i++)
      for (let k = Math.floor((z - rad) / CELL); k <= Math.floor((z + rad) / CELL); k++) {
        const list = this.grid.get(key(i + 2048, k + 2048))
        if (list) for (const s of list) out.add(s)
      }
    for (const s of this.dynamic) out.add(s)
    return out
  }
  // dt in seconds. actors: [{x, z, vx, vz, r, top}] push bodies aside.
  step(dt, actors = [], hold = null) {
    this.time += dt
    const steps = dt > 1 / 45 ? 3 : 2,
      h = dt / steps
    for (const b of this.bodies) {
      if (b.gone) continue
      for (const a of actors) this.shove(b, a, dt)
    }
    for (let s = 0; s < steps; s++) {
      for (const b of this.bodies) {
        if (b.gone || b.sleeping) continue
        this.integrate(b, h, b === this.held ? hold : null)
        this.collide(b, h)
      }
      this.pairs()
    }
    for (const b of this.bodies) {
      if (b.gone) continue
      if (!b.sleeping && b !== this.held) {
        const still = b.v.lengthSq() < 0.02 && b.w.lengthSq() < 0.2
        b.idle = still ? b.idle + dt : 0
        if (b.idle > 0.45 || b.pos.y < -2) {
          b.sleeping = true
          b.thrown = false
          b.v.set(0, 0, 0)
          b.w.set(0, 0, 0)
          if (b.pos.y < -2) b.gone = true
        }
      }
      b.mesh.position.copy(b.pos)
      b.mesh.quaternion.copy(b.q)
    }
  }
  integrate(b, h, hold) {
    if (hold) {
      // Carried: steer toward a point in front of the eye, like a hand would.
      tmp.copy(hold.target).sub(b.pos)
      const far = tmp.length()
      tmp.multiplyScalar(16)
      if (tmp.length() > 9) tmp.setLength(9)
      b.v.lerp(tmp, 1 - Math.exp(-h * 34))
      b.w.multiplyScalar(Math.exp(-h * 9))
      hold.strain = far
    } else {
      b.v.y -= G * h
      b.v.multiplyScalar(Math.exp(-h * 0.05))
      b.w.multiplyScalar(Math.exp(-h * 0.35))
    }
    b.pos.addScaledVector(b.v, h)
    qd.set(b.w.x * h * 0.5, b.w.y * h * 0.5, b.w.z * h * 0.5, 0).multiply(b.q)
    b.q.x += qd.x
    b.q.y += qd.y
    b.q.z += qd.z
    b.q.w += qd.w
    b.q.normalize()
  }
  // World inverse inertia applied to a vector: R diag(invI) R^T v.
  inertia(b, v, out) {
    out.copy(v).applyMatrix3(m3.copy(rot).transpose())
    out.set(out.x * b.invI.x, out.y * b.invI.y, out.z * b.invI.z)
    return out.applyMatrix3(rot)
  }
  impulse(b, rr, normal, depthSpeed) {
    // Velocity of the contact point along the normal.
    vp.copy(b.w).cross(rr).add(b.v)
    const vn = vp.dot(normal)
    if (vn >= 0) return 0
    rn.copy(rr).cross(normal)
    this.inertia(b, rn, tmp)
    const k = b.invMass + tmp.cross(rr).dot(normal)
    const e = -vn > 1.1 ? b.e : 0
    const j = (-(1 + e) * vn) / k
    J.copy(normal).multiplyScalar(j)
    b.v.addScaledVector(J, b.invMass)
    b.w.add(this.inertia(b, rn.copy(rr).cross(J), tmp))
    // Coulomb friction along the sliding direction.
    vp.copy(b.w).cross(rr).add(b.v)
    const vt = vp.addScaledVector(normal, -vp.dot(normal))
    const slide = vt.length()
    if (slide > 1e-4) {
      vt.multiplyScalar(1 / slide)
      rn.copy(rr).cross(vt)
      this.inertia(b, rn, tmp)
      const kt = b.invMass + tmp.cross(rr).dot(vt)
      const jt = Math.min(slide / kt, b.mu * j)
      J.copy(vt).multiplyScalar(-jt)
      b.v.addScaledVector(J, b.invMass)
      b.w.add(this.inertia(b, rn.copy(rr).cross(J), tmp))
    }
    return -vn
  }
  collide(b, h) {
    rot.setFromMatrix4(tmp4.makeRotationFromQuaternion(b.q))
    const solids = this.near(b.pos.x, b.pos.z, b.radius + 0.1)
    let hit = 0,
      touching = 0
    const push = [0, 0, 0, 0, 0, 0]
    for (let pass = 0; pass < 2; pass++) {
      for (const P of b.points) {
        r.copy(P).applyMatrix3(rot)
        const cx = b.pos.x + r.x,
          cy = b.pos.y + r.y,
          cz = b.pos.z + r.z
        if (cy < 0.002) {
          if (pass === 0) touching++
          if (cy >= 0) continue
          n.set(0, 1, 0)
          hit = Math.max(hit, this.impulse(b, r, n))
          if (pass === 0) push[2] = Math.max(push[2], -cy)
        }
        for (const s of solids) {
          const { min, max } = s
          if (cx <= min[0] || cx >= max[0] || cy <= min[1] || cy >= max[1] || cz <= min[2] || cz >= max[2]) continue
          // Leave through the nearest face.
          const d = [cx - min[0], max[0] - cx, cy - min[1], max[1] - cy, cz - min[2], max[2] - cz]
          let f = 0
          for (let i = 1; i < 6; i++) if (d[i] < d[f]) f = i
          const axis = f >> 1,
            sign = f & 1 ? 1 : -1
          if (pass === 0 && axis === 1 && sign > 0) touching++
          n.set(0, 0, 0).setComponent(axis, sign)
          hit = Math.max(hit, this.impulse(b, r, n))
          // push slots: +x,-x,+y,-y,+z,-z
          const slot = axis * 2 + (sign > 0 ? 0 : 1)
          if (pass === 0) push[slot === 2 ? 2 : slot] = Math.max(push[slot === 2 ? 2 : slot], d[f])
        }
      }
    }
    // Resting contact: rolling resistance, and a body standing on three or more
    // points settles instead of rocking between them.
    if (touching) {
      b.w.multiplyScalar(Math.exp(-h * 2.5))
      if (touching >= 3 && b.v.lengthSq() < 0.09) {
        b.w.multiplyScalar(Math.exp(-h * 14))
        b.v.multiplyScalar(Math.exp(-h * 8))
      }
    }
    b.pos.x += (push[0] - push[1]) * 0.8
    b.pos.y += (push[2] - push[3]) * 0.8
    b.pos.z += (push[4] - push[5]) * 0.8
    if (hit > 1.15 && this.time - b.heard > 0.09) {
      b.heard = this.time
      if (b.breakable && hit > 4.2) return this.shatter(b)
      this.onImpact?.(b, hit)
    }
  }
  shatter(b) {
    b.gone = true
    b.mesh.visible = false
    if (this.held === b) this.held = null
    this.onBreak?.(b)
  }
  // Bodies are spheres to each other: enough for clutter to jostle and pile.
  pairs() {
    const list = this.bodies
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      if (a.gone || a.sleeping) continue
      for (let j = 0; j < list.length; j++) {
        const b = list[j]
        if (i === j || b.gone || (j < i && !b.sleeping)) continue
        const ra = Math.min(a.flat, a.half * 1.4) + 0.01,
          rb = Math.min(b.flat, b.half * 1.4) + 0.01
        tmp.copy(a.pos).sub(b.pos)
        const d = tmp.length(),
          gap = ra + rb - d
        if (gap <= 0 || d < 1e-5) continue
        tmp.multiplyScalar(1 / d)
        const wa = a.invMass,
          wb = b.sleeping && b.shelf && !b.shelf.open ? 0 : b.invMass
        const total = wa + wb
        a.pos.addScaledVector(tmp, (gap * wa) / total)
        b.pos.addScaledVector(tmp, (-gap * wb) / total)
        const rel = vp.copy(a.v).sub(b.v).dot(tmp)
        if (rel < 0) {
          const jn = (-1.2 * rel) / total
          a.v.addScaledVector(tmp, jn * wa)
          b.v.addScaledVector(tmp, -jn * wb)
        }
        if (wb) this.wake(b)
      }
    }
  }
  // A walking body (the player, the creature) nudges whatever it walks into.
  shove(b, a, dt) {
    if (b === this.held) return
    const dx = b.pos.x - a.x,
      dz = b.pos.z - a.z,
      reach = a.r + b.flat * 0.85
    if (dx * dx + dz * dz > reach * reach || b.pos.y - b.half > a.top) return
    if (b.shelf && !b.shelf.open) return
    const d = Math.hypot(dx, dz) || 1e-4,
      nx = dx / d,
      nz = dz / d
    const closing = a.vx * nx + a.vz * nz
    b.pos.x += nx * (reach - d)
    b.pos.z += nz * (reach - d)
    // Only make up the speed the body lacks, so a kick is a kick, not a launch.
    const lack = Math.min(4.5, closing * 1.2) - (b.v.x * nx + b.v.z * nz)
    if (closing <= 0.05 || lack <= 0) return
    this.wake(b)
    // Hit low on the side facing the walker, so tall things tip over.
    r.set(-nx * b.flat * 0.8, b.half * 0.35, -nz * b.flat * 0.8)
    rot.setFromMatrix4(tmp4.makeRotationFromQuaternion(b.q))
    J.set(nx, 0.1, nz).multiplyScalar(b.mass * lack * (b.mass > 4 ? 0.35 : 1))
    b.v.addScaledVector(J, b.invMass)
    b.w.add(this.inertia(b, rn.copy(r).cross(J), tmp))
    if (closing > 1.2 && this.time - b.heard > 0.25) {
      b.heard = this.time
      this.onImpact?.(b, closing * 0.8, a)
    }
  }
  // The body nearest along a ray, if it is within reach.
  pick(origin, dir, reach = 2.3) {
    let best = null,
      bt = reach
    for (const b of this.bodies) {
      if (b.gone || (b.shelf && !b.shelf.open)) continue
      tmp.copy(b.pos).sub(origin)
      const t = tmp.dot(dir)
      if (t < 0.1 || t > bt) continue
      const miss = tmp.addScaledVector(dir, -t).length()
      const rad = Math.max(0.09, Math.min(b.radius, 0.3))
      if (miss < rad) {
        bt = t
        best = b
      }
    }
    return best
  }
  grab(b) {
    this.held = b
    b.sleeping = false
    b.idle = 0
    if (b.shelf) b.shelf = null
  }
  release(v) {
    const b = this.held
    if (!b) return
    this.held = null
    if (v) {
      b.v.copy(v)
      b.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(6)
      b.thrown = true
    } else if (b.v.length() > 3) b.v.setLength(3)
  }
}
const tmp4 = new T.Matrix4()
