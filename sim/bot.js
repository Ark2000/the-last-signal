// Scripted players for the headless harness. Injected into a TESTING build.
// They see what a player could reasonably know (the map, objectives, sounds and
// what is in front of them) and drive the real simulation through qa.press /
// qa.use, the same paths keyboard input takes.
;(() => {
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  // The same reach test the game uses: a clear line to just short of the object.
  const reach = (W, x, z, o) => {
    const d = Math.hypot(o.x - x, o.z - z),
      k = Math.max(0, 1 - (o.parts ? 0.44 : 0.79) / Math.max(d, 0.01))
    return W.clear(x, z, x + (o.x - x) * k, z + (o.z - z) * k)
  }

  // Where a player stands to use something: free floor within reach, in sight.
  function approach(q, o, from) {
    const W = q.world
    if (o.parts) {
      const nx = Math.sin(o.ry),
        nz = Math.cos(o.ry)
      const side = Math.sign((from.x - o.x) * nx + (from.z - o.z) * nz) || 1
      return { x: o.x + nx * side * 1.25, z: o.z + nz * side * 1.25 }
    }
    let best = null
    for (let r of [1.0, 1.3, 0.75, 1.6])
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2,
          x = o.x + Math.sin(a) * r,
          z = o.z + Math.cos(a) * r
        if (!W.free(x, z, 0.34, false) || !reach(W, x, z, o)) continue
        const s = dist({ x, z }, from) * 0.02 + Math.abs(r - 1.05)
        if (!best || s < best.s) best = { x, z, s }
      }
    return best || { x: o.x, z: o.z }
  }

  function makeNav(q) {
    const W = q.world
    const pass = (d) => !q.locked(d)
    return new q.Navigator(
      {
        nodes: W.nodes,
        free: (x, z, r) => W.free(x, z, r, false, pass),
        clear: (x, z, tx, tz) => W.clear(x, z, tx, tz, pass),
      },
      0.33,
    )
  }

  // A closed door that stands between the player and the next waypoint.
  function doorAhead(q, p, n) {
    for (const d of q.world.doors) {
      if (d.open || d.f > 0.5 || dist(p, d) > 2.3) continue
      const nx = Math.sin(d.ry),
        nz = Math.cos(d.ry)
      const a = (p.x - d.x) * nx + (p.z - d.z) * nz,
        b = (n.x - d.x) * nx + (n.z - d.z) * nz
      const along = Math.abs((p.x - d.x) * nz - (p.z - d.z) * nx)
      if (a * b <= 0 && along < 2) return d
    }
    return null
  }

  window.runBot = function (cfg) {
    const q = qa
    const dt = cfg.dt || 1 / 30
    const style = cfg.style
    const stats = {
      style,
      won: false,
      time: 0,
      deaths: 0,
      deathsAt: {},
      chases: 0,
      chaseTime: 0,
      repels: 0,
      sightings: 0,
      closest: Infinity,
      stuck: 0,
      progress: [],
    }
    q.events.length = 0
    q.start(cfg.saved || null)
    let nav = makeNav(q),
      path = [],
      goalKey = '',
      repathAt = 0,
      lastMode = 'dormant',
      wasVisible = false,
      stuckCheck = { t: 0, x: 0, z: 0 },
      jitter = 0,
      jitterDir = 0,
      wait = 0,
      busyUntil = 0,
      busyId = null,
      hide = null
    const limit = cfg.limit || 2400
    let total = 0
    const flagsDone = () => Object.keys(q.data.flags).filter((k) => q.data.flags[k]).length

    function died() {
      stats.deaths++
      const key = q.objective()?.o?.id || '?'
      stats.deathsAt[key] = (stats.deathsAt[key] || 0) + 1
      stats.repels += q.events.filter((e) => e[0] === 'repel').length
      q.events.length = 0
      q.start(q.checkpoint())
      nav = makeNav(q)
      path = []
      goalKey = ''
      busyUntil = 0
      hide = null
    }

    function handleModal(id) {
      for (let i = 0; i < 4 && q.mode === 'modal'; i++) {
        if (document.querySelector('#overlay [data-go=send]')) q.decide('send')
        else if (document.querySelector('#overlay .machine')) {
          if (q.liveTerminals && cfg.puzzleTime) {
            busyUntil = total + cfg.puzzleTime * (0.7 + Math.random() * 0.6)
            busyId = id
            return
          }
          q.solve(id)
        } else q.resume()
      }
    }

    while (total < limit) {
      const p = q.p,
        ai = q.ai
      // Busy at a terminal while the world keeps running.
      if (busyUntil) {
        if (total >= busyUntil) {
          busyUntil = 0
          q.solve(busyId)
          handleModal(busyId)
        } else {
          q.release()
          q.stepBusy(dt)
          total += dt
          if (ai.dead) died()
          continue
        }
      }
      const obj = q.objective()
      if (!obj) break
      const o = obj.o
      const mode = q.mode
      if (mode === 'closing' || mode === 'ending') {
        stats.won = true
        break
      }
      if (mode === 'dying' || mode === 'death' || ai.dead) {
        died()
        continue
      }
      if (mode !== 'play') {
        handleModal(o.id)
        if (q.mode !== 'play' && !busyUntil) q.resume()
        continue
      }
      // Telemetry about the creature.
      if (ai.mode === 'chase' && lastMode !== 'chase') stats.chases++
      if (ai.mode === 'chase') stats.chaseTime += dt
      lastMode = ai.mode
      if (ai.visible && !wasVisible) stats.sightings++
      wasVisible = ai.visible
      if (ai.actor.root.visible) stats.closest = Math.min(stats.closest, ai.distance)

      q.release()
      const key = o.id + ':' + o.x + ':' + o.z
      const spot = approach(q, o, p)
      const there = dist(p, spot) < 0.45 || (dist(p, o) < (o.parts ? 2.3 : 2.1) && reach(q.world, p.x, p.z, o))

      // The informed rusher does what the hint card says: hold the beam on its face.
      let acting = false
      if (style === 'beam' && ai.actor.root.visible && !ai.ghost && ai.mode !== 'retreat') {
        const d = ai.distance
        if (d < 12 && q.world.clear(p.x, p.z, ai.x, ai.z)) {
          p.flash = true
          p.yaw = Math.atan2(p.x - ai.x, p.z - ai.z)
          p.pitch = Math.atan2(0.39, d)
          acting = true
        }
      }
      if (q.botExtra) acting = q.botExtra(style, stats, dt, total) || acting

      if (!acting && there) {
        if (obj.dark && p.flash) p.flash = false
        if (!obj.dark && !p.flash && style !== 'careful') p.flash = true
        // Face it, then use it.
        p.yaw = Math.atan2(p.x - o.x, p.z - o.z)
        const before = flagsDone()
        q.use(o)
        if (q.mode === 'modal') handleModal(o.id)
        stats.progress.push([o.id, Math.round(total)])
        path = []
        q.step(dt, 1)
        total += dt
        if (flagsDone() === before && q.mode === 'play' && !busyUntil) {
          // Nothing happened (a door still opening, say). Give it a moment.
          q.step(dt, 6)
          total += dt * 6
        }
        continue
      }
      if (!acting) {
        if (key !== goalKey || total > repathAt || !path.length) {
          path = nav.route(p, spot, total).path
          goalKey = key
          repathAt = total + 0.6
        }
        while (path.length > 1 && dist(p, path[0]) < 0.4) path.shift()
        const n = path[0] || spot
        const door = doorAhead(q, p, n)
        if (door && !q.locked(door)) {
          if (wait <= 0) {
            p.yaw = Math.atan2(p.x - door.x, p.z - door.z)
            q.use(door)
            wait = 0.75
          }
        }
        if (wait > 0) wait -= dt
        else {
          p.yaw = Math.atan2(p.x - n.x, p.z - n.z)
          p.pitch = -0.05
          q.press('KeyW', true)
          const low = q.world.low.some((b) => p.x > b.l - 1.1 && p.x < b.r + 1.1 && p.z > b.t - 1.1 && p.z < b.b + 1.1)
          if (low) q.press('KeyC', true)
          else if (style !== 'careful' || cfg.sprint) q.press('ShiftLeft', true)
          if (jitter > 0) {
            jitter -= dt
            q.press(jitterDir > 0 ? 'KeyD' : 'KeyA', true)
          }
        }
        if (total - stuckCheck.t > 3) {
          if (Math.hypot(p.x - stuckCheck.x, p.z - stuckCheck.z) < 0.4 && wait <= 0) {
            stats.stuck++
            jitter = 0.5
            jitterDir = Math.random() - 0.5
            path = []
          }
          stuckCheck = { t: total, x: p.x, z: p.z }
        }
      }
      q.step(dt, 1)
      total += dt
    }
    q.release()
    stats.time = Math.round(total)
    stats.closest = Math.round(stats.closest * 10) / 10
    stats.chaseTime = Math.round(stats.chaseTime)
    stats.repels += q.events.filter((e) => e[0] === 'repel').length
    stats.flags = Object.keys(q.data.flags).filter((k) => q.data.flags[k])
    return stats
  }
})()
