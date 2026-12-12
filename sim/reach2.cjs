// Which slots and objectives are reachable at each stage, with real locks.
const { chromium } = require('playwright-core'),
  { pathToFileURL } = require('url'),
  fs = require('fs'),
  path = require('path')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--mute-audio'] })
  const tab = await browser.newPage({ viewport: { width: 640, height: 360 } })
  tab.on('pageerror', (e) => console.error('PAGEERROR', e.message))
  await tab.addInitScript(fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8'))
  await tab.goto(pathToFileURL(path.join(__dirname, 'game-test.html')).href)
  await tab.waitForFunction(() => window.qa && window.runBot)
  const r = await tab.evaluate(() => {
    qa.start(null)
    const W = qa.world,
      out = {}
    const stages = { start: {}, card: { card: 1 }, power: { card: 1, fuse: 1, power: 1 }, gate: { card: 1, fuse: 1, power: 1, gate: 1 } }
    for (const [name, flags] of Object.entries(stages)) {
      const pass = (d) => !d.lock || flags[d.lock]
      const nav = new qa.Navigator(
        { nodes: W.nodes, free: (x, z, r) => W.free(x, z, r, false, pass), clear: (x, z, tx, tz) => W.clear(x, z, tx, tz, pass) },
        0.33,
      )
      const start = { x: 0, z: 4.8 }
      out[name] = W.things
        .filter((o) => !nav.route(start, botTools.approach(qa, o, start), 0).complete)
        .map((o) => o.id + (o.slot !== undefined ? o.slot : '') + '@' + qa.world.roomAt(o.x, o.z).id)
    }
    return out
  })
  console.log(JSON.stringify(r, null, 1))
  await browser.close()
})()
