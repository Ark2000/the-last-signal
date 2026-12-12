// Scripted players for the headless harness. Injected into a TESTING build.
// They drive the real simulation through qa.press / qa.use, the same paths
// keyboard input takes.
//   rush     sprints everywhere with the light on and ignores the creature.
//   beam     the same, but stares the creature down with the torch (the old
//            game's winning move; it should not work any more).
//   careful  plays the way the game asks: light off when it hears the creature,
//            crouches, breaks line of sight, hides in lockers, picks up cells.
//            It only reacts to what a player could perceive: the creature in
//            view, its footsteps within earshot, crawling overhead.
;(() => {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  // The same reach test the game uses: a clear line to just short of the object.
  const reach = (W, x, z, o) => {
    const d = Math.hypot(o.x - x, o.z - z),
      k = Math.max(0, 1 - (o.parts ? 0.44 : 0.79) / Math.max(d, 0.01))
    return W.clear(x, z, x + (o.x - x) * k, z + (o.z - z) * k)
  }

  // Where a player stands to use something: free floor within reach, in front.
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
        // Things are used from the front, where the player would stand.
        const s = dist({ x, z }, from) * 0.02 + Math.abs(r - 1.05) + (1 - Math.cos(a - (o.a || 0))) * 0.5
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
        path: (x, z, tx, tz) => W.path(x, z, tx, tz, pass),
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
  window.botTools = { approach, makeNav, reach, doorAhead }

  window.runBot = function (cfg) {
    const q = qa
    const dt = cfg.dt || 1 / 30
    const style = cfg.style
    if (cfg.tune) Object.assign(q.TUNE, cfg.tune)
    if (cfg.game) Object.assign(q.GAME, cfg.game)
    q.liveTerminals = !!cfg.puzzleTime
    const stats = {
      style,
      won: false,
      time: 0,
      deaths: 0,
      deathsAt: {},
      deathsIn: {},
      chases: 0,
      chaseTime: 0,
      sightings: 0,
      closest: Infinity,
      stuck: 0,
      hides: 0,
      hideTime: 0,
      lightTime: 0,
      darkBattery: 0,
      batteries: 0,
      progress: [],
      modeTime: {},
    }
    q.events.length = 0
    q.start(cfg.saved || null)
    let nav = makeNav(q),
      route = { key: '', path: [], at: 0 },
      lastMode = '',
      wasVisible = false,
      stuckCheck = { t: 0, x: 0, z: 0 },
      jitter = 0,
      jitterDir = 0,
      wait = 0,
      busyUntil = 0,
      busyId = null,
      calm = 0,
      fleeTo = null,
      fleeAt = 0,
      heardAt = -99,
      wasInView = false,
      lastState = '',
      frozen = 0,
      held = 0,
      detour = null
    const skip = new Set()
    const limit = cfg.limit || 2400
    let total = 0
    const flagsDone = () => Object.keys(q.data.flags).filter((k) => q.data.flags[k]).length

    function died() {
      stats.deaths++
      const key = q.objective()?.o?.id || '?'
      stats.deathsAt[key] = (stats.deathsAt[key] || 0) + 1
      const why = q.p.hidden ? 'locker' : lastMode || '?'
      stats.deathsIn[why] = (stats.deathsIn[why] || 0) + 1
      q.events.length = 0
      q.start(q.checkpoint())
      nav = makeNav(q)
      route = { key: '', path: [], at: 0 }
      busyUntil = 0
      fleeTo = null
      wasInView = false
    }

    function handleModal(id) {
      for (let i = 0; i < 4 && q.mode === 'modal'; i++) {
        if (document.querySelector('#overlay [data-go=send]')) q.decide('send')
        else if (document.querySelector('#overlay .machine')) {
          if (cfg.puzzleTime) {
            busyUntil = total + cfg.puzzleTime * (0.7 + Math.random() * 0.6)
            busyId = id
            return
          }
          q.solve(id)
        } else q.resume()
      }
    }

    // Walk the nav graph toward a point. Opens doors, crouches under low
    // ceilings, wriggles free when stuck.
    function moveTo(target, key, { sprint = false, crouch = false } = {}) {
      const p = q.p
      if (key !== route.key || total > route.at || !route.path.length) {
        route.path = nav.route(p, target, total).path
        route.key = key
        route.at = total + 0.6
      }
      while (route.path.length > 1 && dist(p, route.path[0]) < 0.4) route.path.shift()
      const n = route.path[0] || target
      const door = doorAhead(q, p, n)
      if (door && !q.locked(door) && wait <= 0) {
        p.yaw = Math.atan2(p.x - door.x, p.z - door.z)
        q.use(door)
        wait = 0.75
      }
      if (wait > 0) {
        wait -= dt
        return
      }
      p.yaw = Math.atan2(p.x - n.x, p.z - n.z)
      p.pitch = -0.05
      q.press('KeyW', true)
      const low = q.world.low.some((b) => p.x > b.l - 1.1 && p.x < b.r + 1.1 && p.z > b.t - 1.1 && p.z < b.b + 1.1)
      if (low || crouch) q.press('KeyC', true)
      else if (sprint) q.press('ShiftLeft', true)
      if (jitter > 0) {
        jitter -= dt
        q.press(jitterDir > 0 ? 'KeyD' : 'KeyA', true)
      }
      if (total - stuckCheck.t > 3) {
        if (Math.hypot(p.x - stuckCheck.x, p.z - stuckCheck.z) < 0.4) {
          stats.stuck++
          ;(stats.stuckAt ||= []).length < 6 && stats.stuckAt.push([key, +p.x.toFixed(1), +p.z.toFixed(1), q.ai.mode])
          jitter = 0.5
          jitterDir = Math.random() - 0.5
          route.path = []
        }
        stuckCheck = { t: total, x: p.x, z: p.z }
      }
    }

    // ---- What a careful player does about the creature ----
    const W = q.world
    function perceive() {
      const p = q.p,
        ai = q.ai
      if (ai.inVent) {
        // Crawling overhead is loud. You know roughly where it is.
        return { heard: ai.distance < 12, seen: false, near: false, chasing: false }
      }
      const los = W.clear(p.x, p.z, ai.x, ai.z)
      const seen = ai.visible || (los && ai.distance < 9 && !p.hidden)
      // Its footfalls carry through walls at a short range, further in the open.
      const heard = ai.distance < (los ? 18 : 9)
      if (heard || seen) heardAt = total
      return { heard, seen, los, near: ai.distance < 7, chasing: ai.chasing && (seen || heard) }
    }
    function nearestLocker(maxRoute, away) {
      const p = q.p,
        ai = q.ai
      let best = null
      for (const o of W.things) {
        if (o.type !== 'hide' || q.hidden(o) || o.locker.open > 0.2) continue
        const d = dist(p, o)
        if (d > maxRoute) continue
        if (away && dist(o, ai) < d + 1) continue
        if (!best || d < best.d) best = { o, d }
      }
      return best?.o
    }
    function fleeTarget() {
      const p = q.p,
        ai = q.ai
      let best = null
      for (const n of W.nodes) {
        const d = dist(n, p)
        if (d < 6 || d > 22) continue
        const s = dist(n, ai) - d * 0.35 - (W.clear(ai.x, ai.z, n.x, n.z) ? 6 : 0)
        if (!best || s > best.s) best = { n, s }
      }
      return best?.n
    }
    function useThing(o) {
      const p = q.p
      p.yaw = Math.atan2(p.x - o.x, p.z - o.z)
      q.use(o)
    }
    function careful() {
      const p = q.p,
        ai = q.ai,
        s = perceive()
      if (p.finale && !p.hidden) return false
      if (p.hidden) {
        stats.hideTime += dt
        // Wait until it has clearly gone.
        calm = s.heard || s.seen || ai.chasing ? 0 : calm + dt
        if (calm > (cfg.hideWait || 4)) {
          q.use()
          calm = 0
        }
        return true
      }
      const threat = s.seen || s.heard
      // Light only when nothing is close. A dead cell means walking blind.
      p.flash = !threat && q.data.battery > 0.06 && total - heardAt > 4 && cfg.light !== false
      if (s.chasing || (s.seen && ai.mode === 'chase')) {
        // Break line of sight first, then get into a locker it did not see.
        const L = nearestLocker(7, true)
        if (L && (!s.los || ai.distance > 9)) {
          const spot = approach(q, L, p)
          if (dist(p, L) < 1.6 && reach(W, p.x, p.z, L)) {
            useThing(L)
            if (p.hidden) stats.hides++
            return true
          }
          moveTo(spot, 'hide' + L.x, { sprint: true })
          return true
        }
        if (!fleeTo || total > fleeAt || dist(p, fleeTo) < 1) {
          fleeTo = fleeTarget()
          fleeAt = total + 1.5
        }
        if (fleeTo) moveTo(fleeTo, 'flee' + fleeTo.x + fleeTo.z, { sprint: true })
        return true
      }
      fleeTo = null
      if ((s.seen || s.heard) && !ai.inVent && ai.distance < 9 && ai.mode !== 'chase') {
        // Close. If it is looking this way, do not move a muscle. If it is
        // coming closer and not looking, slip into a locker or creep away.
        const closing = ai.distance < (perceive.last ?? 99) - 0.01
        perceive.last = ai.distance
        const bearing = Math.atan2(p.x - ai.x, p.z - ai.z)
        const watching = s.los && Math.cos(bearing - ai.yaw) > 0.3
        const L = nearestLocker(4, true)
        if (L && !watching) {
          if (dist(p, L) < 1.6 && reach(W, p.x, p.z, L)) {
            useThing(L)
            if (p.hidden) stats.hides++
            return true
          }
          moveTo(approach(q, L, p), 'hide' + L.x, { crouch: true })
          return true
        }
        if ((closing || ai.distance < 4) && !watching) {
          if (!fleeTo || total > fleeAt) {
            fleeTo = fleeTarget()
            fleeAt = total + 2
          }
          if (fleeTo) moveTo(fleeTo, 'creep' + fleeTo.x + fleeTo.z, { crouch: true })
          return true
        }
        // Freeze, but not forever: if it lingers, creep on.
        frozen += dt
        if (frozen < (cfg.freeze || 6)) {
          q.press('KeyC', true)
          return true
        }
        return 'sneak'
      }
      perceive.last = 99
      frozen = 0
      // It is about. Duck into a locker if one is at hand and it is not looking.
      if (threat && !ai.inVent && ai.distance < 10 && cfg.hideEarly !== false) {
        const L = nearestLocker(5, true)
        const bearing = Math.atan2(p.x - ai.x, p.z - ai.z)
        const watching = s.los && Math.cos(bearing - ai.yaw) > 0.3
        if (L && !watching) {
          if (dist(p, L) < 1.6 && reach(W, p.x, p.z, L)) {
            useThing(L)
            if (p.hidden) stats.hides++
            return true
          }
          moveTo(approach(q, L, p), 'hide' + L.x, { crouch: true })
          return true
        }
        // Do not walk toward it. Hold still in the dark until it moves off.
        const n = route.path[0]
        if (n && dist(n, ai) < ai.distance - 0.3 && held < (cfg.hold || 12)) {
          held += dt
          q.press('KeyC', true)
          return true
        }
      } else held = 0
      // Keep going, crouched and dark.
      if (threat) return 'sneak'
      return false
    }

    while (total < limit) {
      const p = q.p,
        ai = q.ai
      // Busy at a terminal while the world keeps running.
      if (busyUntil) {
        if (ai.dead || q.mode === 'dying' || q.mode === 'death') {
          busyUntil = 0
          died()
          continue
        }
        if (total >= busyUntil) {
          busyUntil = 0
          if (busyId) q.solve(busyId)
          handleModal(busyId)
          if (q.mode === 'modal' && !busyUntil) q.resume()
        } else {
          q.release()
          q.stepBusy(dt)
          total += dt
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
      if (ai.mode === 'chase' && lastMode !== 'chase') {
        stats.chases++
        const why = [ai.prev, p.flash ? 'L' : '-', p.crouch ? 'C' : p.sprint ? 'S' : 'W', Math.round(ai.distance), p.ambient > 0.45 ? 'lamp' : '']
        ;(stats.why ||= []).length < 12 && stats.why.push(why.join(''))
      }
      if (ai.mode === 'chase') stats.chaseTime += dt
      stats.modeTime[ai.mode] = (stats.modeTime[ai.mode] || 0) + dt
      lastMode = ai.mode
      if (ai.visible && !wasVisible) stats.sightings++
      // Did it ever blink out of existence in plain view?
      {
        const inView =
          ai.actor.root.visible &&
          ai.distance < 25 &&
          (Math.sin(p.yaw) * (p.x - ai.x) + Math.cos(p.yaw) * (p.z - ai.z)) / Math.max(0.01, ai.distance) > (p.edge || 0.6) &&
          W.clear(p.x, p.z, ai.x, ai.z)
        if (wasInView && !ai.actor.root.visible && !p.hidden && q.mode === 'play') {
          stats.vanish = (stats.vanish || 0) + 1
          ;(stats.vanishAt ||= []).push([lastState, ai.state, Math.round(ai.distance), !!p.finale, Math.round(total)])
        }
        wasInView = inView
        lastState = ai.state
      }
      wasVisible = ai.visible
      if (ai.actor.root.visible) stats.closest = Math.min(stats.closest, ai.distance)
      if (p.flash) stats.lightTime += dt
      stats.heat = (stats.heat || 0) + ai.heat * dt
      if (q.data.battery <= 0) stats.darkBattery += dt

      q.release()
      let acting = false,
        sneak = false
      if (style === 'beam' && ai.actor.root.visible && !ai.inVent) {
        const d = ai.distance
        if (d < 12 && W.clear(p.x, p.z, ai.x, ai.z)) {
          p.flash = q.data.battery > 0
          p.yaw = Math.atan2(p.x - ai.x, p.z - ai.z)
          p.pitch = Math.atan2(0.39, d)
          acting = true
        }
      }
      if (style === 'careful') {
        const c = careful()
        acting = c === true
        sneak = c === 'sneak'
      }
      if (style !== 'careful' && !p.flash && q.data.battery > 0 && !obj.dark) p.flash = true
      if (acting) {
        q.step(dt, 1)
        total += dt
        continue
      }
      // A battery within a few steps is worth the detour when the cell is low.
      let goal = o
      if (style === 'careful' && q.data.battery < 0.75) {
        const cell = W.things.find((t) => t.type === 'battery' && !q.hidden(t) && dist(t, p) < 6 && !skip.has(t))
        if (cell) {
          goal = cell
          detour = detour && detour.cell === cell ? detour : { cell, until: total + 15 }
          if (total > detour.until) skip.add(cell)
        }
      }
      const key = goal.id + ':' + goal.x + ':' + goal.z
      const spot = approach(q, goal, p)
      const there = dist(p, spot) < 0.45 || (dist(p, goal) < (goal.parts ? 2.3 : 2.1) && reach(W, p.x, p.z, goal))
      if (there) {
        if (obj.dark && p.flash) p.flash = false
        const before = flagsDone(),
          cells = q.data.taken.length
        useThing(goal)
        if (q.data.taken.length > cells) stats.batteries++
        if (q.mode === 'modal') handleModal(goal.id)
        stats.progress.push([goal.id, Math.round(total)])
        if (stats.progress.length > 400) stats.progress.splice(0, 200)
        route.path = []
        q.step(dt, 1)
        total += dt
        if (flagsDone() === before && q.mode === 'play' && !busyUntil) {
          // Nothing happened (a door still opening, say). Give it a moment.
          q.step(dt, 6)
          total += dt * 6
        }
        continue
      }
      moveTo(spot, key, {
        sprint: style !== 'careful' || (cfg.sprint && !sneak) || p.finale,
        crouch: sneak && cfg.crouchSneak !== false,
      })
      q.step(dt, 1)
      total += dt
    }
    q.release()
    stats.time = Math.round(total)
    stats.closest = Math.round(stats.closest * 10) / 10
    stats.chaseTime = Math.round(stats.chaseTime)
    stats.hideTime = Math.round(stats.hideTime)
    stats.lightTime = Math.round(stats.lightTime)
    stats.darkBattery = Math.round(stats.darkBattery)
    for (const k in stats.modeTime) stats.modeTime[k] = Math.round(stats.modeTime[k])
    stats.heat = +(stats.heat / Math.max(1, total)).toFixed(2)
    stats.flags = Object.keys(q.data.flags).filter((k) => q.data.flags[k])
    return stats
  }
})()
