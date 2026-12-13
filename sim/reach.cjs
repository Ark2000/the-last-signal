// Every interactable must be reachable on foot from the ward with all locks open.
const { chromium } = require('playwright-core'),
  { pathToFileURL } = require('url'),
  fs = require('fs'),
  path = require('path')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--mute-audio'] })
  const tab = await browser.newPage({ viewport: { width: 640, height: 360 } })
  await tab.addInitScript(() => {
    const refuse = () => Promise.reject(new DOMException('Disabled in automated test', 'NotAllowedError'))
    try { Element.prototype.requestPointerLock = refuse; Element.prototype.requestFullscreen = refuse } catch {}
  })
  tab.on('pageerror', (e) => console.error('PAGEERROR', e.message))
  await tab.addInitScript(fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8'))
  await tab.goto(pathToFileURL(path.join(__dirname, 'game-test.html')).href)
  await tab.waitForFunction(() => window.qa && window.runBot)
  const r = await tab.evaluate(() => {
    qa.start(null)
    const W = qa.world
    const nav = new qa.Navigator(
      { nodes: W.nodes, free: (x, z, r) => W.free(x, z, r, false, () => true), clear: (x, z, tx, tz) => W.clear(x, z, tx, tz, () => true) },
      0.33,
    )
    const start = { x: 0, z: 4.8 },
      bad = []
    for (const o of [...W.things, ...W.doors]) {
      const spot = botTools.approach(qa, o, start)
      const r = nav.route(start, spot, 0)
      const free = W.free(spot.x, spot.z, 0.33, false, () => true)
      if (!r.complete || !free) bad.push([o.id, o.type || 'door', o.slot, +o.x.toFixed(1), +o.z.toFixed(1), r.complete, free])
    }
    // Hatches: the creature must be able to stand under each one, or near it.
    const hatch = W.hatches.filter((h) => !W.nodes.some((n) => Math.hypot(n.x - h.x, n.z - h.z) < 3 && W.free(n.x, n.z, 0.36))).map((h) => [h.x, h.z])
    const isolated = W.nodes.filter((n) => !nav.route(start, n, 0).complete).map((n) => [n.zone, +n.x.toFixed(1), +n.z.toFixed(1)])
    return { bad, hatch, isolated: isolated.slice(0, 30), isolatedCount: isolated.length }
  })
  console.log(JSON.stringify(r))
  await browser.close()
  if (r.bad.length) process.exitCode = 1
})()
