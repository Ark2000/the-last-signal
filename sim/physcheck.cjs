// Physics sanity: everything placed settles, nothing escapes the level, a
// thrown object lands, a kicked one moves, drawers and cabinets open.
const { chromium } = require('playwright-core'),
  { pathToFileURL } = require('url'),
  path = require('path')
let failed = false
const check = (ok, what) => {
  console.log((ok ? 'ok   ' : 'FAIL ') + what)
  if (!ok) failed = true
}
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--mute-audio'] })
  const p = await b.newPage({ viewport: { width: 960, height: 540 } })
  await p.addInitScript(() => {
    const refuse = () => Promise.reject(new DOMException('Disabled in automated test', 'NotAllowedError'))
    try { Element.prototype.requestPointerLock = refuse; Element.prototype.requestFullscreen = refuse } catch {}
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(pathToFileURL(path.join(__dirname, 'game-test.html')).href)
  await p.waitForFunction(() => window.qa)
  const r = await p.evaluate(() => {
    qa.start(null)
    const ph = qa.world.phys
    const start = ph.bodies.map((b) => b.pos.clone())
    // Wake everything and let it fall for 4 s.
    for (const b of ph.bodies) if (!b.shelf) ph.wake(b)
    const t0 = performance.now()
    for (let i = 0; i < 240; i++) ph.step(1 / 60, [])
    const ms = performance.now() - t0
    let moved = 0,
      lost = 0,
      awake = 0
    ph.bodies.forEach((b, i) => {
      if (b.gone || b.pos.y < -0.05) lost++
      if (b.pos.distanceTo(start[i]) > 0.25) moved++
      if (!b.sleeping) awake++
    })
    return { n: ph.bodies.length, fixtures: qa.world.fixtures.length, moved, lost, awake, ms }
  })
  console.log(JSON.stringify(r))
  check(r.n > 60, r.n + ' loose props placed')
  check(r.fixtures > 15, r.fixtures + ' fixtures placed')
  check(r.lost === 0, 'no prop falls through the floor (' + r.lost + ')')
  check(r.moved <= r.n * 0.08, 'props rest where placed (' + r.moved + ' moved)')
  check(r.awake <= r.n * 0.03, 'props fall asleep (' + r.awake + ' awake)')
  const t = await p.evaluate(() => {
    const ph = qa.world.phys
    // Throw a can from the ward start across the room.
    const b = ph.bodies.find((b) => !b.shelf && b.mass < 2)
    b.pos.set(0, 1.4, 3)
    ph.grab(b)
    ph.release(new b.pos.constructor(0, 1, -7))
    const hits = []
    ph.onImpact = (x, s) => hits.push(s)
    for (let i = 0; i < 300; i++) ph.step(1 / 60, [])
    const landed = { y: b.pos.y, z: b.pos.z, sleeping: b.sleeping, gone: b.gone }
    // Kick: walk the player into a resting prop.
    const k = ph.bodies.find((o) => !o.shelf && !o.gone && o.mass < 3 && o.pos.y < 0.4)
    const before = k.pos.clone()
    for (let i = 0; i < 30; i++)
      ph.step(1 / 60, [{ x: k.pos.x - 0.6 + i * 0.03, z: k.pos.z, vx: 1.8, vz: 0, r: 0.31, top: 1.15 }])
    for (let i = 0; i < 120; i++) ph.step(1 / 60, [])
    // Fixtures open and close.
    const F = qa.world.fixtures
    for (const f of F) for (const t of f.targets) t.use()
    for (let i = 0; i < 90; i++) qa.world.tick(1 / 60, qa.p, 0, () => false, () => false)
    const drawer = F.find((f) => f.kind === 'drawers')
    const cab = F.find((f) => f.kind === 'cabinet')
    return {
      landed,
      hits: hits.length,
      kicked: k.pos.distanceTo(before),
      drawer: drawer.parts[0].g.position.z,
      cabinet: cab.leaves[0].hinge.rotation.y,
    }
  })
  console.log(JSON.stringify(t))
  check(t.landed.y > 0 && t.landed.y < 0.5 && !t.landed.gone, 'thrown prop lands on the floor')
  check(t.hits > 0, 'landing makes impact sounds (' + t.hits + ')')
  check(t.kicked > 0.3, 'walking into a prop pushes it (' + t.kicked.toFixed(2) + ' m)')
  check(t.drawer > 0.35, 'drawers slide open')
  check(Math.abs(t.cabinet) > 1.5, 'cabinet doors swing open')
  check(errors.length === 0, 'no page errors ' + errors.join(' | '))
  await b.close()
  process.exit(failed ? 1 : 0)
})()
