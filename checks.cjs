const { chromium } = require('playwright-core')
const { pathToFileURL } = require('url')
const assert = require('node:assert/strict')
;(async () => {
  let b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
  let errors = []
  try {
    let p = await b.newPage({ viewport: { width: 1280, height: 720 } })
    p.setDefaultTimeout(9500)
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push('network ' + r.url())
    })
    let click = (act) => p.click('[data-go=' + act + ']'),
      press = (k) => p.keyboard.press(k),
      wait = (t) => p.waitForTimeout(t)
    let state = () => p.evaluate(() => qa.state)
    await p.goto(pathToFileURL(process.cwd() + '/dist/The Last Signal.html').href)
    await click('controls')
    await press('Escape')
    await click('settings')
    await click('toggle-motion')
    await click('toggle-flashFX')
    await click('back')
    await click('start')
    await click('enter')
    await wait(1550)
    console.log('fonts', await p.evaluate(() => Array.from(document.fonts, (x) => [x.family, x.status])))
    assert.equal((await state()).audio, 'running')
    assert(await p.evaluate(() => !!document.pointerLockElement))
    await press('f')
    await wait(55)
    assert.equal((await state()).p.flash, false)
    await press('f')
    await p.keyboard.down('w')
    await wait(3500)
    await p.keyboard.up('w')
    let d = (await state()).p.z
    assert(d > 0.43 && d < 0.65, 'ward door must block movement')
    await press('e')
    await wait(900)
    assert(!(await state()).flags.card)
    assert.equal((await state()).doors.find((d) => d[0] === 'ward')[3], 0)
    await press('p')
    await wait(350)
    assert.equal((await state()).audio, 'suspended')
    await click('resume')
    await wait(400)
    assert.equal((await state()).audio, 'running')
    await press('Tab')
    await wait(330)
    await p.screenshot({ path: 'revised-map.png' })
    await click('resume')
    await p.keyboard.down('s')
    await wait(910)
    await p.keyboard.up('s')
    await p.keyboard.down('ArrowRight')
    await wait(700)
    await p.keyboard.up('ArrowRight')
    await press('e')
    await wait(330)
    assert((await state()).flags.card)
    await p.reload()
    await wait(400)
    await p.screenshot({ path: 'continue.png' })
    await click('continue')
    await click('enter')
    await wait(1750)
    assert((await state()).flags.card)
    const perf = await p.evaluate(async () => {
      const dates = []
      for (let i = 0; i < 200; i++)
        await new Promise((r) =>
          requestAnimationFrame((t) => {
            dates.push(t)
            r()
          }),
        )
      const diff = dates
        .slice(1)
        .map((t, i) => t - dates[i])
        .sort((a, b) => a - b)
      const gl = document.querySelector('#screen canvas').getContext('webgl2')
      return {
        fps: 199000 / (dates.at(-1) - dates[0]),
        p95ms: diff[189],
        size: qa.state.render,
        adapter: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
      }
    })
    console.log(perf)
    console.log({ errors })
    assert(!errors.length)
  } finally {
    await b.close()
  }
})()
