export default {
  id: 'the-last-signal',
  entry: 'src/main.js',
  html: 'src/index.html',
  css: ['src/style.css'],
  out: 'dist/The Last Signal.html',
  testOut: 'sim/game-test.html',
  target: ['chrome113', 'safari17', 'firefox121'],
  bakeEntry: 'src/bakes.js',
  assets: [
    { dir: 'assets', files: ['station.png'], prio: 0 },
    { dir: 'assets', match: /\.mp3$/, prio: 2 },
  ],
  fonts: [
    {
      family: 'Anton',
      src: 'node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2',
      subset: false,
      critical: true,
      weight: '400',
    },
    {
      family: 'Plex',
      src: 'node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2',
      subset: false,
      critical: true,
      weight: '500',
    },
    {
      family: 'Barlow',
      src: 'node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2',
      subset: false,
      critical: true,
      weight: '600',
    },
  ],
  licenses: ['licenses.txt', 'node_modules/web-fps-engine/LICENSE'],
  budgets: {
    html: 6.5e6,
    js: 1.8e6,
    assetsPrio0: 2.5e6,
  },
  verify: {
    noTestHooks: /window\.qa\s*=/,
    noExternalUrls: true,
    roundTrip: true,
  },
}
