// Rendered screenshots of scripted situations: node sim/shots.cjs [outdir]
const { chromium } = require('playwright-core'),
  { pathToFileURL } = require('url'),
  fs = require('fs'),
  path = require('path')
const out = process.argv[2] || path.join(__dirname, '..', 'shots')
fs.mkdirSync(out, { recursive: true })
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--mute-audio'] })
  const tab = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  tab.on('pageerror', (e) => console.error('PAGEERROR', e.message))
  await tab.addInitScript(fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8'))
  await tab.goto(pathToFileURL(path.join(__dirname, 'game-test.html')).href)
  await tab.waitForFunction(() => window.qa && window.runBot)
  await tab.evaluate(() => document.fonts.ready)
  const scenes = JSON.parse(fs.readFileSync(path.join(__dirname, process.argv[3] || 'scenes.json'), 'utf8'))
  for (const s of scenes) {
    await tab.evaluate((s) => {
      qa.start(null)
      Object.assign(qa.data.flags, s.flags || {})
      if (s.battery !== undefined) qa.data.battery = s.battery
      Object.assign(qa.p, s.p || {})
      if (s.ai) {
        const ai = qa.ai
        ai.state = s.ai.mode || 'roam'
        ai.x = s.ai.x
        ai.z = s.ai.z
        ai.yaw = s.ai.yaw ?? 0
        ai.actor.root.visible = true
        ai.grace = 99
      }
      if (s.hide !== undefined) {
        const L = qa.world.lockers[s.hide]
        qa.use(qa.world.things.find((o) => o.locker === L))
      }
      if (s.eval) eval(s.eval)
      for (let i = 0; i < (s.steps ?? 20); i++) {
        qa.step(1 / 30, 1)
        if (s.ai) Object.assign(qa.ai, { x: s.ai.x, z: s.ai.z, grace: 99 })
      }
      for (let i = 0; i < (s.frames ?? 90); i++) qa.render(1 / 30)
    }, s)
    await tab.screenshot({ path: path.join(out, s.name + '.png') })
    console.log('shot', s.name)
  }
  await browser.close()
})()
