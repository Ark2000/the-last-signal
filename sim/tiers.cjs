// Relative render cost per quality tier (software GL, so ratios only).
const { chromium } = require('playwright-core'), { pathToFileURL } = require('url'), path = require('path')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--mute-audio'] })
  for (const q of ['low', 'medium', 'high', 'ultra']) {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } })
    const tab = await ctx.newPage()
    await tab.addInitScript((q) => localStorage.setItem('tls-options-3', JSON.stringify({ quality: q, auto: false })), q)
    await tab.goto(pathToFileURL(path.join(__dirname, 'game-test.html')).href)
    await tab.waitForFunction(() => window.qa)
    const r = await tab.evaluate(() => {
      qa.start(null)
      Object.assign(qa.data.flags, { card: true, fuse: true, power: true })
      Object.assign(qa.p, { x: 0, z: -36, yaw: 0, flash: true })
      for (let i = 0; i < 10; i++) qa.step(1 / 30, 1)
      for (let i = 0; i < 5; i++) qa.render(1 / 30)
      const gl = qa.engine.renderer.getContext()
      const t0 = performance.now()
      for (let i = 0; i < 20; i++) qa.render(1 / 30)
      gl.finish()
      const info = qa.engine.renderer.info
      return { ms: (performance.now() - t0) / 20, size: [qa.engine.c.width, qa.engine.c.height], calls: info.render.calls, tris: info.render.triangles, props: qa.world.phys.bodies.length }
    })
    console.log(q.padEnd(7), JSON.stringify(r))
    await ctx.close()
  }
  await browser.close()
})()
