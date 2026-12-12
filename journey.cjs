// Run against a diagnostic build. Read-only telemetry, simulated keyboard and mouse.
// No object placement, spawning or puzzle-state changes.
const { chromium } = require('playwright-core'),
  { pathToFileURL } = require('url'),
  fs = require('fs')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
  const page = await b.newPage({ viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(9000)
  let errors = []
  page.on('pageerror', (e) => {
    console.error('PAGEERROR', e)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text().slice(0, 300))
      errors.push(m.text().slice(0, 300))
    }
  })
  const key = (k) => page.keyboard.press(k),
    click = (s) => page.click(s),
    wait = (ms) => page.waitForTimeout(ms),
    pic = (s) => page.screenshot({ path: 'qa-' + s + '.png' })
  async function log(label) {
    console.log(
      label,
      await page.evaluate(() => {
        let { time, p, mode, ai, target, flags, render } = qa.state
        return [
          mode,
          Math.round(time),
          Math.round(p.x * 10) / 10,
          Math.round(p.z * 10) / 10,
          target,
          ai[0],
          Math.round(qa.frames / time),
          render,
          flags.choice,
        ].join(' ')
      }),
    )
  }
  try {
    await page.addInitScript(() => {
      const press = (code, down) =>
        document.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }))
      window.face = (x, z) => {
        const { p } = qa.state
        if (!document.pointerLockElement)
          document.dispatchEvent(new MouseEvent('mousedown', { button: 0 }))
        let da = Math.atan2(p.x - x, p.z - z) - p.yaw
        da = Math.atan2(Math.sin(da), Math.cos(da))
        document.dispatchEvent(
          new MouseEvent('mousemove', {
            movementX: Math.round(-da / 0.0021),
            movementY: Math.round((p.pitch + 0.07) / 0.0021),
          }),
        )
      }
      window.walkTo = async ([x, z, run, crouch]) => {
        const frame = () => new Promise((r) => requestAnimationFrame(r))
        const { time: start, p } = qa.state
        const dist = Math.hypot(p.x - x, p.z - z)
        let next = start,
          rev = p.z > z
        try {
          press('KeyC', crouch)
          press('ShiftLeft', run)
          while (Math.hypot(p.x - x, p.z - z) > (run ? 0.34 : 0.22)) {
            if (qa.state.mode !== 'play') throw new Error('interrupted ' + qa.state.mode)
            if (qa.state.time - start > dist / (crouch ? 1.26 : 2.6) + 1.5)
              throw new Error('stuck ' + x + ' ' + z + ' at ' + p.x + ' ' + p.z)
            face(x, z)
            press('KeyW', true)
            await frame()
          }
        } finally {
          for (let k of ['KeyW', 'KeyC', 'ShiftLeft']) press(k, false)
        }
      }
    })
    await page.goto(pathToFileURL(process.cwd() + '/dist/The Last Signal.html').href)
    await click('[data-go=start]')
    await click('[data-go=enter]')
    const walk = async (x, z, run = false, crouch = false) => {
      await page.evaluate((a) => walkTo(a), [x, z, run, crouch])
      await wait(70)
    }
    async function use(x, z, id) {
      await page.evaluate(([x, z]) => face(x, z), [x, z])
      await wait(64)
      await log('use ' + id)
      const o = await page.evaluate(() => qa.state.target)
      if (o !== id) throw Error('Wanted ' + id + ', seeing ' + o)
      await key('e')
    }
    async function door(x, z, id) {
      const d = await page.evaluate(
        ([x, z]) => qa.state.doors.find((a) => a[1] === x && a[2] === z),
        [x, z],
      )
      if (d[3] === 1) return
      await use(x, z, id)
      await wait(730)
    }
    const take = async (x, z, id) => {
      await use(x, z, id)
      await wait(80)
    }
    const note = async (x, z, id) => {
      await use(x, z, id)
      await click('[data-go=back]')
      await wait(100)
    }
    await wait(600)
    await walk(0.8, 4.3)
    await take(1.93, 2.85, 'card')
    await walk(0, 1.5)
    await door(0, 0, 'ward')
    await walk(0, -4)
    await pic('spine')
    await walk(0, -10, true)
    await door(2.5, -10, 'Stores')
    await walk(5, -10)
    await walk(5, -7.8)
    await note(5, -6, 'memo')
    await walk(5, -10)
    await walk(8, -10)
    await page.keyboard.down('w')
    await wait(510)
    await page.keyboard.up('w')
    await log('standing lintel test')
    if ((await page.evaluate(() => qa.state.p.x)) > 8.58) throw Error('Passed standing!')
    await walk(10, -10, false, true)
    await walk(13.7, -11.6)
    await take(14.63, -12.84, 'fuse')
    await walk(10, -10)
    await walk(7, -10, false, true)
    await walk(0.1, -10, true)
    await walk(-0.5, -10)
    await door(-2.5, -10, 'Plant')
    await walk(-14, -10, true)
    await use(-15.72, -10, 'power')
    await wait(410)
    await pic('power')
    for (let k of [0, 1, 2, 4]) await page.locator('.breaker').nth(k).click()
    await click('.machine .primary')
    await wait(650)
    await log('after power')
    async function attempt(goal, steps) {
      for (let i = 0; i < 5; i++) {
        try {
          await steps()
          if (['death', 'dying'].includes(await page.evaluate(() => qa.state.mode))) throw Error('death')
          return
        } catch (e) {
          // A capture plays a short beat before the retry card appears.
          await page
            .waitForFunction(() => qa.state.mode !== 'dying', null, { timeout: 4000 })
            .catch(() => {})
          if ((await page.evaluate(() => qa.state.mode)) !== 'death') throw e
          await log('retry ' + goal)
          await click('[data-go=checkpoint]')
          await click('[data-go=enter]')
          if (await page.evaluate((goal) => qa.state.flags[goal], goal)) return
        }
      }
      throw Error('five attempts')
    }
    await attempt('tape', async () => {
      await walk(0, -10, true)
      await walk(0, -17.5, true)
      await door(0, -19, 'bus')
      await walk(0, -28, true)
      await walk(0.8, -28)
      await door(2.5, -28, 'Records')
      await walk(6, -27.2, true)
      await note(6, -25.5, 'record')
      await walk(10, -26.6)
      await walk(13.3, -30.8, true)
      await take(14.78, -31.72, 'tape')
    })
    await attempt('radio', async () => {
      await walk(10.4, -26.8, true)
      await walk(6, -27, true)
      await walk(3.9, -28)
      await door(2.5, -28, 'Records')
      await walk(-0.7, -28, true)
      await door(-2.5, -28, 'Relay')
      await walk(-13.7, -28, true)
      await use(-15.2, -28, 'radio')
      await wait(350)
      await pic('radio')
      for (let [id, n] of [
        ['Carrier', 876],
        ['Phase', 120],
      ])
        await page.locator('#rx-' + id).evaluate((e, n) => {
          e.value = n
          e.dispatchEvent(new Event('input'))
        }, n)
      await click('.machine .primary')
      await wait(650)
      await click('[data-go=back]')
    })
    await attempt('gate', async () => {
      await walk(-4, -28, true)
      await door(-2.5, -28, 'Relay')
      await walk(0, -28, true)
      await walk(0, -35.3, true)
      await use(0, -37, 'gate')
      await page.keyboard.type('1904')
      await key('Enter')
      await wait(1000)
    })
    await attempt('lab', async () => {
      await walk(0, -46, true)
      await walk(-0.7, -46)
      await door(-2.5, -46, 'Lab')
      await walk(-6, -45.5, true)
      await walk(-11, -45.3, true)
      await walk(-14, -46)
      await use(-15.67, -46, 'lab')
      await click('.machine .primary')
      for (let digits of ['1324', '4213', '3114']) {
        await page.waitForFunction(
          () => document.querySelector('.machine .status')?.textContent === 'REPEAT',
        )
        await pic('echo')
        await page.keyboard.type(digits, { delay: 140 })
        await wait(650)
      }
    })
    await attempt('isolation', async () => {
      await walk(-6, -45, true)
      await walk(-4, -46)
      await door(-2.5, -46, 'Lab')
      await walk(0.5, -46, true)
      await door(2.5, -46, 'Isolation')
      await walk(14, -46, true)
      await use(15.65, -46, 'isolation')
      await wait(350)
      await pic('isolation')
      for (let k of [3, 5, 6, 11, 14]) await page.locator('.lamp').nth(k).click()
      await wait(650)
      await click('[data-go=resume]')
    })
    async function light(off) {
      if ((await page.evaluate(() => qa.state.p.flash)) === off) await key('f')
    }
    await attempt('west', async () => {
      await walk(4, -46, true)
      await door(2.5, -46, 'Isolation')
      await walk(-0.8, -46, true)
      await door(-2.5, -46, 'Lab')
      await walk(-10.52, -45.1, true)
      await walk(-10.54, -40.66)
      await walk(-11.5, -38.8)
      await door(-11.5, -37, 'bypass')
      await walk(-11.5, -35.2)
      await light(true)
      await pic('ping')
      await note(-12.86, -34.82, 'west')
    })
    await attempt('east', async () => {
      await walk(-11.5, -28, true)
      await walk(-4, -28, true)
      await door(-2.5, -28, 'Relay')
      await walk(0.75, -28)
      await door(2.5, -28, 'Records')
      await walk(5, -27, true)
      await walk(11.6, -26.8, true)
      await walk(11.5, -20.6, true)
      await door(11.5, -19, 'bus')
      await walk(11.5, -16.85)
      await light(true)
      await note(12.86, -16.94, 'east')
    })
    await attempt('bed', async () => {
      await walk(11.5, -10)
      await walk(7.6, -10, false, true)
      await walk(4, -10)
      await door(2.5, -10, 'Stores')
      await walk(0.1, -10, true)
      await walk(0, -1.85, true)
      await door(0, 0, 'ward')
      await walk(0.1, 2.33)
      await page.evaluate(() => face(-4, 6))
      await pic('ward2')
      await walk(-3.17, 1.91)
      await light(true)
      await note(-3.68, 0.39, 'bed')
    })
    await attempt('receiver', async () => {
      await light(false)
      await walk(0, 2.08)
      await door(0, 0, 'ward')
      await walk(0, -17, true)
      await door(0, -19, 'bus')
      await walk(0, -35.12, true)
      await door(0, -37, 'gate')
      await walk(0, -53.4, true)
      await door(0, -55, 'vault')
      await walk(0, -64.2, true)
      await door(0, -66, 'inner')
      await walk(0, -73, true)
      await use(0, -74.7, 'receiver')
      await wait(380)
      await pic('choice')
    })
    for (let branch of ['send', 'cut']) {
      if (branch === 'cut') {
        await click('[data-go=replay]')
        await click('[data-go=enter]')
        await wait(280)
        await use(0, -74.7, 'receiver')
      }
      await click('[data-go=' + branch + ']')
      if (branch === 'send') {
        await wait(2250)
        await page.evaluate(() => face(1, -75))
        await wait(200)
        await pic('entity')
        await page.evaluate(() => face(0, 5))
        await page.waitForSelector('[data-go=checkpoint]')
        await log('captured')
        await page.reload()
        await click('[data-go=continue]')
        await click('[data-go=enter]')
      }
      await walk(0, 5.35, true)
      await walk(-1.68, 7.82, true)
      await use(-2.51, 9.16, 'lift')
      await page.waitForSelector('.end h2')
      await wait(1800)
      await pic(branch)
      console.log(await page.locator('.end h2').innerText())
      await log('end')
      if (
        (await page.locator('.end h2').innerText()).toUpperCase() !==
        (branch === 'send' ? 'OPEN CHANNEL' : 'DEAD AIR')
      )
        throw Error('Wrong ending')
    }
    console.log('errors', errors)
    if (errors.length) throw Error(errors.join(' / '))
  } catch (e) {
    console.error(e)
    await log('Failure')
    await pic('failure')
    process.exitCode = 1
  } finally {
    console.log(await page.evaluate(() => [qa.state, qa.events.map((x) => x[0])]).catch(() => null))
    await b.close()
  }
})()
