// UI screenshots: Chinese language on desktop, and a phone in landscape with
// touch controls. node sim/ui.cjs <outdir>
const { chromium } = require('playwright-core'),
  { pathToFileURL } = require('url'),
  fs = require('fs'),
  path = require('path')
const out = process.argv[2] || path.join(__dirname, '..', 'shots')
fs.mkdirSync(out, { recursive: true })
const page = pathToFileURL(path.join(__dirname, 'game-test.html')).href
const errors = []
async function open(browser, opts, prefs) {
  const ctx = await browser.newContext(opts)
  const tab = await ctx.newPage()
  tab.on('pageerror', (e) => errors.push(e.message))
  await tab.addInitScript((p) => localStorage.setItem('tls-options-3', JSON.stringify(p)), prefs)
  await tab.goto(page)
  await tab.waitForFunction(() => window.qa)
  await tab.evaluate(() => document.fonts.ready)
  await tab.waitForTimeout(600)
  return { ctx, tab }
}
async function play(tab, s) {
  await tab.evaluate((s) => {
    qa.start(null)
    Object.assign(qa.data.flags, s.flags || {})
    Object.assign(qa.p, s.p || {})
    document.getElementById('hud').hidden = false
    for (let i = 0; i < 30; i++) qa.step(1 / 30, 1)
    for (let i = 0; i < 60; i++) qa.render(1 / 30)
  }, s)
  await tab.waitForTimeout(300)
}
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--mute-audio'] })
  // Desktop, Chinese
  {
    const { ctx, tab } = await open(browser, { viewport: { width: 1280, height: 720 } }, { lang: 'zh', quality: 'medium' })
    await tab.screenshot({ path: path.join(out, 'zh-title.png') })
    await tab.click('[data-go="settings"]')
    await tab.screenshot({ path: path.join(out, 'zh-settings.png') })
    await tab.click('[data-go="back"]').catch(() => {})
    await tab.click('[data-go="controls"]')
    await tab.screenshot({ path: path.join(out, 'zh-controls.png') })
    await play(tab, { flags: { card: true }, p: { x: 3, z: -26, yaw: 0.15, flash: true } })
    await tab.screenshot({ path: path.join(out, 'zh-door.png') })
    await play(tab, { flags: { card: true, fuse: true, power: true }, p: { x: 20, z: -5, yaw: -1.2, flash: true } })
    await tab.screenshot({ path: path.join(out, 'zh-stores.png') })
    // Live switch back to English from the settings screen
    const lang = await tab.evaluate(() => {
      document.querySelector('[data-go="settings"]')?.click()
      return document.documentElement.lang
    })
    console.log('desktop lang', lang)
    await ctx.close()
  }
  // Phone, landscape, English, auto quality (should pick low)
  {
    const phone = {
      viewport: { width: 844, height: 390 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    }
    const { ctx, tab } = await open(browser, phone, { lang: 'en' })
    await tab.screenshot({ path: path.join(out, 'm-title.png') })
    await play(tab, { flags: { card: true }, p: { x: 3, z: -26, yaw: 0.15, flash: true } })
    // animate() owns the touch layer; let a couple of frames run.
    await tab.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const info = await tab.evaluate(() => ({
      touch: document.body.classList.contains('touch'),
      pad: !document.getElementById('touch').hidden,
      render: qa.state.render,
    }))
    console.log('phone', JSON.stringify(info))
    await tab.screenshot({ path: path.join(out, 'm-play.png') })
    // Drive the stick: drag from the left zone and step the sim.
    const before = await tab.evaluate(() => [qa.p.x, qa.p.z])
    const cdp = await ctx.newCDPSession(tab)
    const pt = (x, y) => [{ x, y, id: 1 }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(150, 280) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(150, 230) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(150, 200) })
    await tab.evaluate(() => {
      for (let i = 0; i < 30; i++) qa.step(1 / 30, 1)
      qa.render(1 / 30)
    })
    await tab.screenshot({ path: path.join(out, 'm-stick.png') })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    const after = await tab.evaluate(() => [qa.p.x, qa.p.z])
    console.log('stick moved', Math.hypot(after[0] - before[0], after[1] - before[1]).toFixed(2), 'm')
    await ctx.close()
    // Portrait shows the rotate hint
    const p2 = await open(browser, { ...phone, viewport: { width: 390, height: 844 } }, { lang: 'zh' })
    await play(p2.tab, { flags: { card: true }, p: { x: 3, z: -26 } })
    await p2.tab.screenshot({ path: path.join(out, 'm-portrait.png') })
    await p2.ctx.close()
  }
  await browser.close()
  console.log(errors.length ? 'PAGEERRORS ' + errors.join(' | ') : 'no page errors')
})()
