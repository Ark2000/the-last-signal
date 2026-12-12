// Checks for the polish pass, run against the diagnostic build (node build.cjs --test).
// Starts from the game's own checkpoint format; movement uses input events only.
const { chromium } = require('playwright-core'),
  { pathToFileURL } = require('url'),
  assert = require('node:assert/strict'),
  fs = require('fs')
const all = ['card', 'fuse', 'power', 'tape', 'radio', 'gate']
const save = (flags, pos, open = [], extra = {}) => ({
  flags: Object.fromEntries(flags.map((f) => [f, true])),
  notes: [],
  sectors: ['Ward', 'Spine'],
  elapsed: 400,
  warned: true,
  warning: true,
  pos: { pitch: -0.05, y: 1.63, flash: true, crouch: false, ...pos },
  open,
  ...extra,
})
;(async () => {
  fs.mkdirSync('polish-shots', { recursive: true })
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
  const page = await b.newPage({ viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(9000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)))
  const wait = (ms) => page.waitForTimeout(ms),
    state = () => page.evaluate(() => qa.state),
    pic = (s) => page.screenshot({ path: 'polish-shots/' + s + '.png' }),
    key = (code, down) =>
      page.evaluate(
        ([code, down]) =>
          document.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true })),
        [code, down],
      ),
    turn = (rad) =>
      page.evaluate((rad) => {
        if (!document.pointerLockElement) document.dispatchEvent(new MouseEvent('mousedown', { button: 0 }))
        document.dispatchEvent(new MouseEvent('mousemove', { movementX: Math.round(-rad / 0.0021) }))
      }, rad)
  async function load(data) {
    await page.goto(pathToFileURL(process.cwd() + '/dist/The Last Signal.html').href)
    await page.evaluate((d) => localStorage.setItem('tls-save-4', JSON.stringify(d)), data)
    await page.reload()
    await page.click('[data-go=continue]')
    await page.click('[data-go=enter]')
    await wait(400)
  }
  try {
    // 1. Peripheral sighting. Stand in the spine after the badge, ask the director for one.
    await load(save(['card'], { x: 0.3, z: 8.2, yaw: 0 }, ['ward:0']))
    let made = false
    for (let i = 0; i < 12 && !made; i++) {
      made = await page.evaluate(() => qa.glimpse())
      if (!made) {
        await turn(0.5)
        await wait(120)
      }
    }
    assert(made, 'no sighting spot found')
    await wait(250)
    let s = await state()
    console.log('ghost at', s.ghost, 'player', s.p.x.toFixed(2), s.p.z.toFixed(2), 'edge', s.p.edge.toFixed(3))
    await pic('1-glimpse-edge')
    const [gx, gz] = s.ghost
    // Turn to face it. It must be gone, and the lamps must drop out with it.
    const da = Math.atan2(s.p.x - gx, s.p.z - gz) - s.p.yaw
    await turn(Math.atan2(Math.sin(da), Math.cos(da)))
    await wait(40)
    s = await state()
    const events = await page.evaluate(() => qa.events.map((e) => e[0]))
    assert.equal(s.ghost, null, 'sighting should vanish when looked at')
    assert(events.includes('blink'), 'vanishing should blink the lights')
    console.log('glimpse vanished on look; fx', s.fx)
    await wait(300)
    await pic('1-glimpse-gone')

    // 2. Wrong door. Leave the Lab after the echo test and step into the spine.
    await load(
      save([...all, 'lab'], { x: -4.2, z: -46, yaw: -Math.PI / 2 }, ['Lab:-2.5', 'Relay:-2.5', 'gate:0']),
    )
    await page.evaluate(() => (qa.loop = true))
    await key('KeyW', true)
    await page.waitForFunction(() => qa.state.p.x > -2.45)
    await key('KeyW', false)
    await wait(350)
    await pic('2-door-before')
    s = await state()
    assert(!s.fx.loop, 'too early')
    await key('KeyW', true)
    await page.waitForFunction(() => qa.state.p.x > -1.2)
    await key('KeyW', false)
    s = await state()
    console.log('after crossing', s.p.x.toFixed(2), s.p.z.toFixed(2), s.fx)
    assert(Math.abs(s.p.z + 28) < 1, 'should now be at the Relay door')
    assert(s.fx.loop)
    await wait(500)
    await pic('2-door-after')
    await key('KeyW', true)
    await wait(500)
    await key('KeyW', false)
    await wait(1400)
    const relay = (await state()).doors.find((d) => d[0] === 'Relay')
    console.log('relay door after leaving it', relay)
    assert(relay[3] < 0.5, 'the door behind should have closed')
    await turn(Math.PI)
    await wait(500)
    await pic('2-door-behind')

    // 5. Ambient systems: cascade, rumble, vent, mimicry, door attack. Stage 1, where the
    // Listener may stalk but never gives chase, so it cannot end the run.
    await load(save(['card'], { x: 0.2, z: -7, yaw: 0 }, []))
    await page.evaluate(() => qa.event('cascade'))
    await wait(1600)
    await pic('5-cascade-falling')
    const cut = await page.evaluate(() => qa.lights())
    console.log('lamps cut during cascade', cut)
    assert(cut >= 2, 'cascade should take several lamps')
    await wait(2400)
    await pic('5-cascade-dark')
    await page.waitForFunction(() => qa.lights() === 0, null, { timeout: 16000 })
    console.log('cascade restored')
    await page.evaluate(() => qa.event('rumble'))
    await wait(1300)
    await pic('5-rumble-dust')
    await page.evaluate(() => qa.event('vent'))
    await key('KeyW', true)
    await wait(1500)
    await key('KeyW', false)
    await wait(4200)
    await page.evaluate(() => qa.event('mimic', 4.5, -14, 0))
    await page.waitForFunction(() => /THROUGH THE WALL/.test(document.getElementById('caption').textContent), null, {
      timeout: 4000,
    })
    console.log('mimic caption:', await page.evaluate(() => document.getElementById('caption').textContent))
    await pic('5-mimic')
    // The creature on the spine side of the ward door, its last fix on you beyond it.
    assert.equal(await page.evaluate(() => qa.blocking(0.3, -1.4, 0.2, 2.5)), 'ward')
    assert.equal(await page.evaluate(() => qa.blocking(0.3, -1.4, 0.5, -5)), null)
    await page.evaluate(() => (window.busDoor = qa.state.doors.findIndex((d) => d[0] === 'ward')))
    let blows = 0
    for (; blows < 8; blows++) {
      const open = await page.evaluate(() => {
        const i = window.busDoor
        const [, x, z, f] = qa.state.doors[i]
        if (f > 0.05) return true
        qa.event('bang', x, z, i)
        return false
      })
      if (open) break
      await wait(1100)
    }
    console.log('door gave after', blows, 'blows')
    assert(blows >= 3 && blows < 8, 'unlocked door should give after a few blows')

    // 3. Capture beat during the escape. Stand facing south at the console and wait.
    const finale = save([...all, 'lab', 'isolation', 'west', 'east', 'bed'], { x: 0, z: -70.5, yaw: Math.PI })
    finale.flags.choice = 'send'
    await load(finale)
    await page.waitForFunction(() => qa.state.mode === 'dying', null, { timeout: 30000 })
    await wait(330)
    await pic('3-capture')
    s = await state()
    console.log('dying', s.mode, 'ai', s.ai.slice(0, 3))
    await page.waitForSelector('[data-go=checkpoint]', { timeout: 4000 })
    await wait(600)
    await pic('3-capture-card')

    // 4. Lift beat. Same save, start at the panel.
    finale.pos = { x: -1.68, z: 7.82, yaw: 2.586, pitch: -0.07, y: 1.63, flash: true }
    await load(finale)
    await wait(900)
    assert.equal((await state()).target, 'lift')
    await key('KeyE', true)
    await key('KeyE', false)
    await wait(700)
    assert.equal((await state()).mode, 'closing')
    await pic('4-lift-turn')
    await wait(900)
    await pic('4-lift-doors')
    await wait(1400)
    await pic('4-lift-shut')
    await page.waitForSelector('.end h2', { timeout: 8000 })
    await wait(1500)
    await pic('4-ending')
    console.log('ending', await page.locator('.end h2').innerText())
    console.log({ errors })
    assert(!errors.length)
  } catch (e) {
    console.error(e)
    await pic('failure').catch(() => {})
    process.exitCode = 1
  } finally {
    await b.close()
  }
})()
