// End-to-end smoke test through the real UI: title, new game, walking, the
// field log, reading a note while the world runs, hiding in a locker, and the
// battery running out. Fails on any page error.
const { chromium } = require('playwright-core'),
  { pathToFileURL } = require('url'),
  path = require('path'),
  fs = require('fs')
const out = path.join(__dirname, '..', 'shots')
fs.mkdirSync(out, { recursive: true })
let failed = false
const check = (ok, what) => {
  console.log((ok ? 'ok   ' : 'FAIL ') + what)
  if (!ok) failed = true
}
;(async () => {
  const b = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio'],
  })
  try {
    const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
    await p.addInitScript(() => {
      Element.prototype.requestPointerLock = () =>
        Promise.reject(new DOMException('Pointer lock disabled in automated test', 'NotAllowedError'))
    })
    p.setDefaultTimeout(15000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(pathToFileURL(path.join(__dirname, 'game-test.html')).href)
    await p.evaluate(() => localStorage.clear())
    await p.reload()
    await p.click('[data-go="start"]')
    await p.waitForSelector('[data-go="enter"]')
    await p.click('[data-go="enter"]')
    await p.waitForTimeout(1500)
    const s0 = await p.evaluate(() => qa.state)
    check(s0.mode === 'play', 'game starts in play mode')
    check(Math.abs(s0.p.z - 4.8) < 0.2, 'player starts in the ward')
    await p.screenshot({ path: path.join(out, 'smoke-start.png') })
    await p.keyboard.down('w')
    await p.waitForTimeout(1200)
    await p.keyboard.up('w')
    const s1 = await p.evaluate(() => qa.state)
    check(s1.p.z < s0.p.z - 1, 'W walks forward (' + s0.p.z.toFixed(2) + ' -> ' + s1.p.z.toFixed(2) + ')')
    const f0 = await p.evaluate(() => qa.frames)
    await p.waitForTimeout(500)
    check((await p.evaluate(() => qa.frames)) > f0 + 5, 'frames render')
    // Field log keeps time running.
    await p.keyboard.press('Tab')
    await p.waitForTimeout(300)
    check(await p.evaluate(() => !!document.querySelector('#overlay .map')), 'Tab opens the field log map')
    const t0 = await p.evaluate(() => qa.time)
    await p.waitForTimeout(800)
    check((await p.evaluate(() => qa.time)) > t0 + 0.3, 'world keeps running while the log is open')
    await p.screenshot({ path: path.join(out, 'smoke-map.png') })
    await p.keyboard.press('Escape')
    await p.waitForTimeout(200)
    // Badge pickup with the real interaction key.
    await p.evaluate(() => {
      const o = qa.world.things.find((t) => t.id === 'card')
      qa.p.x = o.x + Math.sin(o.a) * 1.0
      qa.p.z = o.z + Math.cos(o.a) * 1.0
      qa.p.yaw = Math.atan2(qa.p.x - o.x, qa.p.z - o.z)
      qa.p.pitch = -0.5
    })
    await p.waitForTimeout(200)
    await p.keyboard.press('e')
    await p.waitForTimeout(200)
    check(await p.evaluate(() => !!qa.data.flags.card), 'E picks up the staff badge')
    // Locker.
    await p.evaluate(() => {
      const L = qa.world.lockers[0],
        o = qa.world.things.find((t) => t.locker === L)
      qa.p.x = L.x + Math.sin(L.a) * 1.1
      qa.p.z = L.z + Math.cos(L.a) * 1.1
      qa.p.yaw = Math.atan2(qa.p.x - o.x, qa.p.z - o.z)
      qa.p.pitch = -0.3
    })
    await p.waitForTimeout(200)
    await p.keyboard.press('e')
    await p.waitForTimeout(600)
    check(await p.evaluate(() => !!qa.p.hidden && document.getElementById('slats').classList.contains('on')), 'E climbs into a locker')
    await p.screenshot({ path: path.join(out, 'smoke-locker.png') })
    await p.keyboard.press('e')
    await p.waitForTimeout(400)
    check(await p.evaluate(() => !qa.p.hidden), 'E climbs out again')
    // The battery runs down and the torch dies.
    await p.evaluate(() => {
      qa.data.battery = 0.004
      qa.p.flash = true
    })
    await p.waitForTimeout(1000)
    check(await p.evaluate(() => !qa.p.flash && qa.data.battery === 0), 'flashlight dies when the battery is empty')
    await p.keyboard.press('f')
    await p.waitForTimeout(100)
    check(await p.evaluate(() => !qa.p.flash), 'a dead flashlight will not switch on')
    check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''))
  } finally {
    await b.close()
  }
  process.exit(failed ? 1 : 0)
})()
