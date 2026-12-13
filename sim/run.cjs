// Headless difficulty harness. Builds a TESTING bundle, then plays the whole
// game many times with scripted players and prints what happened.
//   node sim/run.cjs --runs 12 --styles rush,beam,careful --parallel 4 --limit 2400
const { chromium } = require('playwright-core'),
  { pathToFileURL } = require('url'),
  { execFileSync } = require('child_process'),
  fs = require('fs'),
  path = require('path')
const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name)
  return i > 0 ? process.argv[i + 1] : fallback
}
const runs = +arg('runs', 8),
  styles = arg('styles', 'rush,beam').split(','),
  parallel = +arg('parallel', 4),
  limit = +arg('limit', 2400),
  out = arg('out', 'sim/last.json'),
  page = arg('page', 'sim/game-test.html'),
  extra = JSON.parse(arg('cfg', '{}'))
const root = path.join(__dirname, '..')
if (!process.argv.includes('--nobuild'))
  execFileSync(process.execPath, ['node_modules/web-fps-engine/dist/cli/index.js', 'build', '--test', '--out', page], { cwd: root, stdio: 'inherit' })

;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--mute-audio'] })
  const bot = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8')
  const jobs = []
  for (const style of styles) for (let i = 0; i < runs; i++) jobs.push({ style, i })
  const results = []
  const started = Date.now()
  async function worker() {
    const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } })
    const tab = await ctx.newPage()
    await tab.addInitScript(() => {
      Element.prototype.requestPointerLock = () =>
        Promise.reject(new DOMException('Pointer lock disabled in automated test', 'NotAllowedError'))
    })
    tab.on('pageerror', (e) => console.error('PAGEERROR', e.message))
    await tab.addInitScript(bot)
    await tab.goto(pathToFileURL(path.join(root, page)).href)
    await tab.waitForFunction(() => window.qa && window.runBot)
    while (jobs.length) {
      const job = jobs.shift()
      const own = extra[job.style] || {}
      const r = await tab.evaluate((cfg) => window.runBot(cfg), { style: job.style, limit, ...extra, ...own })
      results.push(r)
      console.log(
        job.style.padEnd(8),
        (r.won ? 'WIN ' : 'FAIL') + ' t=' + r.time + 's deaths=' + r.deaths,
        'chases=' + r.chases,
        'hides=' + r.hides,
        'light=' + r.lightTime + 's',
        'cells=' + r.batteries,
        JSON.stringify(r.deathsIn),
        JSON.stringify(r.modeTime),
        'why=' + (r.why || []).join(' '),
        'closest=' + r.closest,
        'stuck=' + r.stuck,
        JSON.stringify(r.deathsAt),
        r.won ? '' : 'flags=' + r.flags.join(',') + ' stuckAt=' + JSON.stringify(r.stuckAt || []) + ' last=' + JSON.stringify(r.progress.slice(-4)),
      )
    }
    await ctx.close()
  }
  await Promise.all(Array.from({ length: parallel }, worker))
  await browser.close()
  const median = (a) => {
    const s = [...a].sort((x, y) => x - y)
    return s.length ? s[Math.floor(s.length / 2)] : 0
  }
  console.log('\nstyle     runs  win%  median-time  deaths/run  chases/run   hides/run  median-closest')
  const summary = {}
  for (const style of styles) {
    const r = results.filter((x) => x.style === style)
    const won = r.filter((x) => x.won)
    const s = (summary[style] = {
      runs: r.length,
      win: Math.round((100 * won.length) / r.length),
      time: median(won.map((x) => x.time)),
      deaths: +(r.reduce((a, x) => a + x.deaths, 0) / r.length).toFixed(2),
      chases: +(r.reduce((a, x) => a + x.chases, 0) / r.length).toFixed(1),
      hides: +(r.reduce((a, x) => a + x.hides, 0) / r.length).toFixed(1),
      deathsMedian: median(r.map((x) => x.deaths)),
      closest: median(r.map((x) => x.closest)),
    })
    console.log(
      style.padEnd(9),
      String(s.runs).padStart(4),
      String(s.win).padStart(5),
      String(s.time).padStart(12),
      String(s.deaths).padStart(11),
      String(s.chases).padStart(11),
      String(s.hides).padStart(11),
      String(s.closest).padStart(15),
    )
  }
  console.log('wall time', Math.round((Date.now() - started) / 1000) + 's')
  fs.writeFileSync(path.join(root, out), JSON.stringify({ summary, results }, null, 1))
})()
