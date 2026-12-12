// Evaluate an expression in a TESTING page after qa.start(). Prints the JSON.
//   node sim/debug.cjs "qa.step(1/30, 30); [qa.p.x, qa.p.z]"
const { chromium } = require('playwright-core'),
  { pathToFileURL } = require('url'),
  fs = require('fs'),
  path = require('path')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--mute-audio'] })
  const tab = await browser.newPage({ viewport: { width: 640, height: 360 } })
  tab.on('pageerror', (e) => console.error('PAGEERROR', e.message))
  tab.on('console', (m) => console.log('console:', m.text().slice(0, 400)))
  await tab.addInitScript(fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8'))
  await tab.goto(pathToFileURL(path.join(__dirname, 'game-test.html')).href)
  await tab.waitForFunction(() => window.qa && window.runBot)
  try {
    const r = await tab.evaluate(`(() => { qa.start(null); return (${process.argv[2]}) })()`)
    console.log(JSON.stringify(r, null, 1))
  } catch (e) {
    console.error(e.message)
  }
  await browser.close()
})()
