const fs = require('fs'),
  build = require('esbuild').buildSync
const clips = Object.fromEntries(
  fs
    .readdirSync('assets')
    .filter((n) => n.endsWith('.mp3'))
    .map((n) => [n.slice(0, -4), fs.readFileSync('assets/' + n).toString('base64')]),
)
const js = build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  legalComments: 'inline',
  target: 'es2020',
  write: false,
  define: { CLIPS: JSON.stringify(clips), TESTING: process.argv.includes('--test') ? 'true' : 'false' },
}).outputFiles[0].text
let html = fs
  .readFileSync('src/index.html', 'utf8')
  .replace('/*style*/', () => fs.readFileSync('src/style.css', 'utf8'))
  .replace(
    /\$file:([a-z0-9.\/@_-]+)/gi,
    (_, p) =>
      'data:' +
      (p.endsWith('png') ? 'image/png' : 'font/woff2') +
      ';base64,' +
      fs.readFileSync(p).toString('base64'),
  )
  .replace('/*game*/', () => js.replace(/<\/script/gi, '<\\/script'))
html = html.replace(
  '</body>',
  () => '<!-- ' + fs.readFileSync('licenses.txt', 'utf8').replaceAll('-->', '-- >') + ' -->\n</body>',
)
const outAt = process.argv.indexOf('--out')
const target = outAt > 0 ? process.argv[outAt + 1] : 'dist/The Last Signal.html'
fs.mkdirSync(require('path').dirname(target), { recursive: true })
fs.writeFileSync(target, html)
