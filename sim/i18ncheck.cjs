// Static check: every literal passed to t(), and every string the UI routes
// through t() indirectly (labels, documents, lines, tasks), has a ZH entry.
const fs = require('fs'), path = require('path')
const src = path.join(__dirname, '..', 'src')
const esb = require('esbuild')
const out = esb.buildSync({ entryPoints: [path.join(src, 'i18n.js')], bundle: true, write: false, format: 'cjs', platform: 'node' })
global.navigator = { language: 'en' }
global.document = { documentElement: {} }
const m = { exports: {} }
new Function('module', 'exports', out.outputFiles[0].text)(m, m.exports)
const { ZH } = m.exports
const missing = new Set()
const internal = new Set(['Ready', 'Listen', 'Repeat', 'Matched'])
const lit = /\bt\(\s*(['`])((?:\\.|(?!\1).)*)\1/gs
const strings = /'((?:\\.|[^'\\])*)'/g
for (const f of ['main.js', 'puzzles.js']) {
  const s = fs.readFileSync(path.join(src, f), 'utf8').replace(/\r/g, '')
  for (const [, , k] of s.matchAll(lit)) if (!(k.replace(/\\'/g, "'") in ZH)) missing.add(f + ': ' + k)
  // t( followed by a multi-line literal or ternary: check each quoted string inside the call
  for (const call of s.matchAll(/\bt\(\s*\n?\s*([^()]*?)\s*,?\s*\)/gs))
    for (const [, k] of call[1].matchAll(strings)) {
      const key = k.replace(/\\'/g, "'")
      if (!internal.has(key) && key.length > 1 && /[a-z]/i.test(key) && !(key in ZH)) missing.add(f + ': ' + key)
    }
}
// Indirect labels: object literals of the form label: '...' in game data, plus documents/lines/regions.
const indirect = [
  ['main.js', /^\s{2}\w+: '(.+)',$/gm, (s) => s.slice(s.indexOf('const lines'), s.indexOf('}', s.indexOf('const lines')))],
  ['main.js', /^\s{4}'(.+)',?$/gm, (s) => { const a = s.indexOf('const documents'); return a < 0 ? '' : s.slice(a, s.indexOf('\n}\n', a)) }],
  ['layout.js', /name: '([^']+)'/g, (s) => s],
  ['props.js', /label: '([^']+)'/g, (s) => s],
  ['facility.js', /label: '([^']+)'/g, (s) => s],
  ['clutter.js', /label: '([^']+)'/g, (s) => s],
  ['clutter.js', /'((?:Open|Close) \w+)'/g, (s) => s],
  ['puzzles.js', /^\s{4}'(.+)',$/gm, (s) => s.slice(s.indexOf('const terminals'), s.indexOf('\n}\n', s.indexOf('const terminals')))],
  ['main.js', /(?:say|hints)\(\s*'([^']+)'/g, (s) => ''],
  ['puzzles.js', /(?:say|action|hints)\([^'\n]*'([^']+)'/g, (s) => s],
]
for (const [f, re, cut] of indirect) {
  const s = cut(fs.readFileSync(path.join(src, f), 'utf8').replace(/\r/g, ''))
  for (const [, k] of s.matchAll(re)) {
    const key = k.replace(/\\'/g, "'").replace(/\\u2019/g, '’')
    if (/[a-z]{2}/.test(key) && !(key in ZH)) missing.add(f + ' (indirect): ' + key)
  }
}
if (missing.size) {
  console.log('Missing ZH entries (' + missing.size + '):')
  for (const k of missing) console.log('  ' + k)
  process.exit(1)
}
console.log('i18n: all keys present (' + Object.keys(ZH).length + ' entries)')
