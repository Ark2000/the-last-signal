import { AssetManager, SaveStore } from 'web-fps-engine'
import { artwork, icon } from './title.js'
import { view } from './render.js'
import { facility, rooms, roomAt } from './facility.js'
import { Presence, Navigator, TUNE } from './presence.js'
import { regions, center } from './layout.js'
import { Soundscape } from './audio.js'
import { puzzle } from './puzzles.js'
import { touch, TIER_NAMES } from './quality.js'
import { t, language, signText, defaultLanguage } from './i18n.js'
import { relabel } from './surfaces.js'
import { touchControls, stick } from './touch.js'
import { Vector3, Scene } from 'three/webgpu'
const assets = new AssetManager({
  pcmBudgetMB: 24,
  bakeFallback: () => import('./bakes.js'),
})
const saveStore = new SaveStore('tls-save-5', 1)
const prefStore = new SaveStore('tls-options-3', 1)
let bakedSurfaces = null
const bakedSurfacesPromise = assets
  .bake('surfaces-v1', 'bakeSurfaces', {})
  .then((res) => (bakedSurfaces = res))
  .catch(() => null)
// Load title background from prio-0 inert asset block and evict its Base64 DOM node.
assets
  .bytes('station')
  .then((blob) => {
    const el = document.getElementById('scene')
    if (el) el.style.backgroundImage = `url(${URL.createObjectURL(blob)})`
  })
  .catch(() => {})
const $ = (id) => document.getElementById(id),
  wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)),
  menu = $('menu'),
  modal = $('overlay'),
  hud = $('hud')
let mode = 'title',
  back = null,
  playing = false,
  loading = false,
  world,
  engine,
  ai,
  p = {},
  data = {},
  keys = {},
  time = 0,
  last = 0,
  target = null,
  wasLocked = false,
  grab = false,
  live = false
let timers = {},
  previousRoom,
  fx = {},
  audio = new Soundscape(),
  saveKey = 'tls-save-5',
  prefKey = 'tls-options-3'
const read = (k) => (k === saveKey ? saveStore.load() : k === prefKey ? prefStore.load() : null)
const store = (k, v) => {
  if (k === saveKey) saveStore.save(v)
  else if (k === prefKey) prefStore.save(v)
}
const prefs = {
  gain: 1.15,
  vol: 0.76,
  sens: 1,
  fov: 69,
  motion: 1,
  res: 1,
  auto: true,
  flashFX: true,
  footage: true,
  quality: 'auto',
  lang: defaultLanguage(),
  ...read(prefKey),
}
// Language: English strings are the keys. Signs, labels and static markup are
// repainted whenever the language changes, so the switch is live mid-game.
function localize() {
  document.documentElement.lang = language.code === 'zh' ? 'zh-CN' : 'en'
  $('footnote').textContent = t('Headphones recommended')
  $('subtitle').textContent = language.code === 'zh' ? '最后的信号' : ''
  document.title = language.code === 'zh' ? 'The Last Signal · 最后的信号' : 'The Last Signal'
  $('rotate').textContent = t('Rotate your device to landscape.')
  relabel(signText)
}
language.set(prefs.lang)
language.on(localize)
const play = (name, value) => audio.play(name, undefined, undefined, value)
// Survival economy. The harness overrides these while searching for balance.
const GAME = { drain: 1 / 140, batteries: 7, refill: 0.5, battery: 0.6 }
function button(action, text, primary = false) {
  return (
    '<button type="button" data-go="' +
    action +
    '" class="btn ' +
    (primary ? 'primary' : '') +
    '">' +
    t(text) +
    '</button>'
  )
}
const flat = (action, text = 'Back') =>
  '<button class="flat" data-go="' + action + '">‹ &nbsp; ' + t(text) + '</button>'
const panel = (sub, title, body, footer = '', wide = false) =>
  '<div class="panel ' +
  (wide ? 'wide' : '') +
  '"><div class="eyebrow">' +
  t(sub) +
  '</div><h2>' +
  t(title) +
  '</h2>' +
  body +
  (footer ? '<footer>' + footer + '</footer>' : '') +
  '</div>'
function show(html, ret = resume, state = 'modal') {
  mode = state
  live = false
  keys = {}
  grab = false
  back = ret
  wasLocked = false
  if (document.pointerLockElement) document.exitPointerLock()
  hud.hidden = true
  modal.innerHTML = html
  modal.hidden = false
}
function home() {
  stopVoice()
  back = null
  mode = 'title'
  playing = false
  menu.hidden = false
  modal.hidden = hud.hidden = true
  $('black').style.opacity = 0
  doors(false)
  audio.pause(true)
  let save = read(saveKey)
  let options = [
    ['start', 'play', 'New game'],
    ['settings', 'settings', 'Settings'],
    ['controls', 'controls', 'Controls'],
  ]
  if (save?.flags) {
    options[0][1] = 'new'
    options.unshift(['continue', 'play', 'Continue'])
  }
  $('menuBtns').innerHTML = options
    .map(
      ([act, sym, label], i) =>
        '<button data-go="' +
        act +
        '" class="' +
        (i ? '' : 'primary') +
        '">' +
        icon(sym) +
        t(label) +
        '</button>',
    )
    .join('')
}
function pause() {
  if (!playing) return
  audio.pause(true)
  show(
    panel(
      'Station 06 &nbsp; / &nbsp; Signal held',
      'Paused',
      '<p>' +
        task() +
        '</p><nav>' +
        [
          ['resume', 'play', 'Resume'],
          ['journal', 'book', 'Field log'],
          ['settings', 'settings', 'Settings'],
          ['controls', 'controls', 'Controls'],
        ]
          .map(
            ([a, i, label], k) =>
              '<button data-go="' +
              a +
              '" class="' +
              (k ? '' : 'primary') +
              '">' +
              icon(i) +
              t(label) +
              '</button>',
          )
          .join('') +
        '</nav>',
      flat('home', 'Title screen') + button('checkpoint', 'Load checkpoint'),
    ),
    resume,
    'pause',
  )
}
let returnTo = home
function settings() {
  const range = (name, text, min, max, inc = 1, factor = 1) =>
    '<div class="row"><label for="' +
    name +
    '">' +
    t(text) +
    '</label><input id="' +
    name +
    '" data-pref="' +
    name +
    '" type="range" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    inc +
    '" value="' +
    Math.round(prefs[name] * factor) +
    '"><output>' +
    Math.round(prefs[name] * factor) +
    (factor > 1 ? '%' : '°') +
    '</output></div>'
  const toggle = (name, text) =>
    '<div class="row"><label>' +
    t(text) +
    '</label>' +
    button('toggle-' + name, prefs[name] ? 'On' : 'Off') +
    '</div>'
  const choice = (text, go, value) => '<div class="row"><label>' + t(text) + '</label>' + button(go, value) + '</div>'
  const tierName = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' }
  show(
    panel(
      'Receiver setup',
      'Settings',
      choice('Language', 'lang', language.code === 'zh' ? '中文' : 'English') +
        choice('Graphics quality', 'quality', tierName[prefs.quality] || 'Auto') +
        range('vol', 'Master volume', 0, 100, 1, 100) +
        range('gain', 'Brightness', 60, 220, 5, 100) +
        range('sens', 'Mouse sensitivity', 15, 250, 5, 100) +
        range('fov', 'Field of view', 55, 90) +
        range('res', 'Render scale', 50, 125, 5, 100) +
        toggle('auto', 'Adaptive resolution') +
        toggle('motion', 'Head motion') +
        toggle('footage', 'Camcorder look') +
        toggle('flashFX', 'Flickering lights'),
      flat('back') + button('full', document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen'),
    ),
    returnTo,
  )
}
function controls() {
  show(
    panel(
      'Field manual &nbsp; / &nbsp; 01',
      'Controls',
      [
        ['Move / look', 'W A S D', 'Mouse'],
        ['Turn / look up & down', '← ↑ ↓ →'],
        ['Sprint / crouch (hold)', 'Shift', 'C or Ctrl'],
        ['Interact / hide in locker', 'E', 'Left click'],
        ['Flashlight', 'F'],
        ['Field log & map', 'Tab', 'M'],
        ['Pause / close', 'Esc', 'P'],
        ['Pick up / drop', 'E'],
        ['Throw (while holding)', 'Left click'],
      ]
        .map(
          ([name, ...keys]) =>
            '<div class="keys"><span>' +
            t(name) +
            '</span><span>' +
            keys.map((k) => '<kbd>' + t(k) + '</kbd>').join('') +
            '</span></div>',
        )
        .join('') +
        (touch ? '<p>' + t('Left stick moves. Drag on the right to look. Buttons on the right: interact, light, crouch, sprint.') + '</p>' : '') +
        '<p>' +
        t(
          'Your light carries a long way, and it draws the Listener in. Batteries are scarce. In the dark it hunts by movement and sound: crouch, keep still, close doors behind you. Lockers hide you, unless it watched you climb in.',
        ) +
        '</p><p>' +
        t('Anything you knock over, drop or throw makes noise. A thrown bottle can lead it away from you.') +
        '</p><div class="minor">' +
        t('Headphones recommended · Contains flashing lights. Flicker can be reduced in settings.') +
        '</div>',
      flat('back'),
    ),
    returnTo,
  )
}
function lockPointer() {
  if (touch || document.pointerLockElement || !engine) return
  try {
    engine.c.requestPointerLock()?.catch(() => {})
  } catch {}
}
function resume() {
  if (!playing) return home()
  keys = {}
  mode = 'play'
  live = false
  back = null
  modal.hidden = true
  modal.innerHTML = ''
  hud.hidden = false
  last = performance.now()
  audio.pause(false)
  lockPointer()
}
function initWorld(baked = bakedSurfaces) {
  if (world) return
  world = facility(engine.scene, engine.tier.clutter, baked)
  ai = new Presence(engine.scene, world, event)
  const phys = world.phys
  // Knocks, clatters and breaking glass. A thrown thing landing is loud enough
  // to draw the Listener to where it fell, not to you.
  phys.onImpact = (b, speed, actor) => {
    const level = Math.min(1.8, (speed / 4) * (0.55 + Math.min(b.mass, 4) * 0.16))
    if (level < 0.12) return
    audio.play('hit-' + b.kind, b.pos.x, b.pos.z, level)
    if (actor?.player) p.noise = Math.max(p.noise || 0, Math.min(0.45, level * 0.3))
    if (b.thrown && level > 0.5 && time > (fx.lured || 0)) {
      fx.lured = time + 2.5
      ai.alarm(b.pos.x, b.pos.z, 0.7)
    }
  }
  phys.onBreak = (b) => {
    if (!headless) engine.shatter(b.pos.x, b.pos.y, b.pos.z)
    audio.play('shatter', b.pos.x, b.pos.z, 1.3)
    if (time > (fx.lured || 0)) {
      fx.lured = time + 2.5
      ai.alarm(b.pos.x, b.pos.z, 0.8)
    }
  }
  for (const d of world.doors) d.solid = { min: [d.bounds.l, -1, d.bounds.t], max: [d.bounds.r, 2.9, d.bounds.b] }
}
// ---- Carrying, pushing, drawers and cabinets ----
const look = { o: null, d: null }
function gaze() {
  const c = Math.cos(p.pitch)
  look.o = { x: p.x, y: p.y, z: p.z }
  look.d = { x: -Math.sin(p.yaw) * c, y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * c }
  return look
}
const _rayOrigin = new Vector3()
const _rayDir = new Vector3()
const _holdObj = { target: new Vector3(), strain: 0 }
const _throwVec = new Vector3()
const _playerActor = { x: 0, z: 0, vx: 0, vz: 0, r: 0.31, top: 1.15, player: true }
const _aiActor = { x: 0, z: 0, vx: 0, vz: 0, r: 0.42, top: 1.6 }
const _actors1 = [_playerActor]
const _actors2 = [_playerActor, _aiActor]
const _audioState = {}
// What the crosshair is on among the loose props and furniture, if anything.
function reachable() {
  if (!world || p.hidden || p.finale) return null
  const { o, d } = gaze()
  let best = null,
    bt = 2.2
  for (const F of world.fixtures)
    for (const t of F.targets) {
      const a = t.at,
        dx = a.x - o.x,
        dy = a.y - o.y,
        dz = a.z - o.z,
        along = dx * d.x + dy * d.y + dz * d.z
      if (along < 0.2 || along > bt) continue
      const miss = Math.hypot(dx - d.x * along, dy - d.y * along, dz - d.z * along)
      if (miss > t.rad) continue
      if (!world.clear(p.x, p.z, p.x + dx * 0.8, p.z + dz * 0.8)) continue
      bt = along
      best = { fixture: t, dist: along }
    }
  _rayOrigin.set(o.x, o.y, o.z)
  _rayDir.set(d.x, d.y, d.z)
  const b = world.phys.pick(_rayOrigin, _rayDir, bt)
  if (b && world.clear(p.x, p.z, p.x + (b.pos.x - p.x) * 0.8, p.z + (b.pos.z - p.z) * 0.8))
    best = { body: b, dist: _rayOrigin.distanceTo(b.pos) }
  return best
}
function holdTarget() {
  const b = world.phys.held
  const { o, d } = gaze()
  const reach = 0.85 + Math.min(0.35, b.radius)
  _holdObj.target.set(o.x + d.x * reach, o.y - 0.12 + d.y * reach, o.z + d.z * reach)
  _holdObj.strain = 0
  return _holdObj
}
function drop(thrown) {
  const phys = world?.phys
  if (!phys?.held) return
  const b = phys.held
  if (thrown) {
    const { d } = gaze(),
      speed = Math.min(11, 7.5 / Math.sqrt(b.mass * 0.6 + 0.25))
    _throwVec.set(d.x * speed + p.vx, d.y * speed + 1.2, d.z * speed + p.vz)
    phys.release(_throwVec)
    p.noise = Math.max(p.noise || 0, 0.2)
    play('throw')
  } else phys.release()
}
function interact(hit) {
  if (hit.fixture) {
    const sound = hit.fixture.use()
    audio.play(sound, hit.fixture.at.x, hit.fixture.at.z)
    p.noise = Math.max(p.noise || 0, 0.18)
    return
  }
  const b = hit.body
  if (b.carry) {
    world.phys.grab(b)
    play('grab')
    return
  }
  // Too heavy to lift: shove it.
  const { d } = gaze()
  world.phys.wake(b)
  b.v.x += d.x * 2.2
  b.v.z += d.z * 2.2
  audio.play('hit-' + b.kind, b.pos.x, b.pos.z, 0.6)
}
function physics(dt) {
  const phys = world.phys
  if (phys.held && (p.hidden || mode === 'dying')) drop()
  _playerActor.x = p.x
  _playerActor.z = p.z
  _playerActor.vx = p.vx
  _playerActor.vz = p.vz
  _playerActor.top = p.crouch ? 0.7 : 1.15
  let actors = _actors1
  const root = ai.actor.root
  if (root.visible && !ai.inVent) {
    _aiActor.x = ai.x
    _aiActor.z = ai.z
    _aiActor.vx = (ai.x - (fx.ax ?? ai.x)) / Math.max(dt, 1e-3)
    _aiActor.vz = (ai.z - (fx.az ?? ai.z)) / Math.max(dt, 1e-3)
    actors = _actors2
  }
  fx.ax = ai.x
  fx.az = ai.z
  phys.dynamic.length = 0
  const wDoors = world.doors
  for (let i = 0; i < wDoors.length; i++) {
    const d = wDoors[i]
    if (d.f < 0.82 && Math.abs(d.x - p.x) < 14 && Math.abs(d.z - p.z) < 14) phys.dynamic.push(d.solid)
  }
  const hold = phys.held ? holdTarget() : null
  phys.step(dt, actors, hold)
  if (hold && hold.strain > 1.1) drop()
}
async function boot(saved) {
  if (loading) return
  stopVoice()
  loading = true
  mode = 'loading'
  audio.start()
  audio.volume(prefs.vol)
  play('terminal')
  show(
    '<div class="end"><span class="eyebrow">' +
      t('B6 &nbsp; / &nbsp; RECOVERY LINK') +
      '</span><h2>' +
      t('Acquiring signal') +
      '</h2><p>' +
      t('Use headphones to locate sounds behind you.') +
      '</p></div>',
    null,
    'loading',
  )
  try {
    const [baked] = await Promise.all([bakedSurfacesPromise, document.fonts.load('64px Barlow')])
    await new Promise((r) => setTimeout(r, 16))
    if (!engine) {
      engine = await view($('screen'), prefs, {
        lost() {
          audio.pause(true)
        },
        restored() {
          if (mode === 'play') audio.pause(false)
        },
      })
    }
    setup(saved, baked)
    await engine?.compile?.()
    loading = false
    opening(saved)
  } catch (e) {
    loading = false
    console.error(e)
    show(
      panel(
        'Display error',
        'Signal lost',
        '<p>' +
          e.message +
          '</p><p>' +
          t('Enable WebGL 2 and hardware acceleration in a current desktop browser.') +
          '</p>',
        flat('home'),
      ),
      home,
    )
  }
}
// Everything a new game or a checkpoint needs, with no menus or timers, so the
// test harness can start runs back to back.
function setup(saved, baked = bakedSurfaces) {
    if (!engine) {
      // Headless simulation fallback (physcheck / reach / balance bots) needs no GPU context.
      engine = {
        scene: new Scene(),
        tier: { clutter: 1 },
        c: { width: 1280, height: 720, requestPointerLock() {} },
        backend: 'headless',
        render() {},
        resize() {},
        quality() {},
        sparks() {},
        shatter() {},
        dust() {},
      }
    }
    initWorld(baked)
    playing = true
    menu.hidden = true
    data = saved ?? {
      flags: {},
      notes: [],
      sectors: [],
      elapsed: 0,
      battery: GAME.battery,
      taken: [],
      layout: deal(),
    }
    p = {
      x: 0,
      z: 4.8,
      yaw: 0,
      pitch: -0.065,
      y: 1.6,
      crouch: false,
      flash: true,
      stamina: 1,
      bob: 0,
      pace: 0,
      vx: 0,
      vz: 0,
      noise: 0,
      ...saved?.pos,
      hidden: null,
    }
    $('slats').classList.remove('on')
    world.phys.release()
    for (const L of world.lockers) L.open = L.swing = L.shut = 0
    for (const h of world.hatches) h.open = h.swing = 0
    time = 0
    if (__TEST__) window.qa.frames = 0
    timers = {}
    fx = { stress: 0, tilt: 0, pulse: 0, ex: 1e4, ez: 1e4 }
    doors(false)
    previousRoom = null
    target = null
    delete $('guide').dataset.text
    $('pip').className = ''
    for (let id of ['use', 'guide', 'caption', 'toast', 'zone', 'objective']) $(id).textContent = ''
    for (let d of world.doors) {
      d.open = saved?.open?.includes(d.id + ':' + d.x) || false
      d.f = +d.open
      d.hits = d.need = d.rattle = 0
    }
    for (let l of world.lights) l.cutFrom = l.cutUntil = -9
    p.zone = roomAt(p.x, p.z).id
    stage()
    ai.reset(p)
    world.tick(0, p, time, locked, hidden)
    if (!headless) engine.render(p, 0, 0.016, world, fx)
    if (saved) ramSave = JSON.stringify(saved)
    else save()
}
// Where this run's spare link and batteries ended up. Saved with the game.
function deal() {
  const pick = (list, n) =>
    list
      .map((v) => [Math.random(), v])
      .sort((a, b) => a[0] - b[0])
      .slice(0, n)
      .map(([, v]) => v)
  return { fuse: pick(world.fuseSlots, 1)[0], batteries: pick(world.batterySlots, GAME.batteries) }
}
function opening(saved) {
  let title = saved ? 'Signal restored' : 'Recovery ward',
    text = saved
      ? task()
      : t(
          'You wake to the click of a tape machine. A voice on the ward intercom is reading your name. It has been reading it for nineteen hours.',
        )
  const hints = touch
    ? '<p>' + t('Left stick moves. Drag on the right to look. Buttons on the right: interact, light, crouch, sprint.') + '</p>'
    : '<div class="keys">' +
      t('Move &amp; look') +
      ' <span><kbd>W A S D</kbd><kbd>' +
      t('Mouse') +
      '</kbd></span></div><div class="keys">' +
      t('Crouch &amp; sprint') +
      ' <span><kbd>C</kbd><kbd>Shift</kbd></span></div><div class="keys">' +
      t('Interact &amp; flashlight') +
      ' <span><kbd>E</kbd><kbd>F</kbd></span></div><div class="keys">' +
      t('Field log &amp; map') +
      ' <kbd>Tab</kbd></div>'
  show(
    panel(
      'Orpheus Research &nbsp; / &nbsp; Level B6',
      title,
      '<p>' +
        text +
        '</p>' +
        hints +
        '<p class="minor" style="margin-top:1em">' +
        t('Light draws it in. Batteries are limited. Hide in the dark, or in a locker.') +
        '</p><div class="minor">' +
        t('Flickering lights · Adjust in settings') +
        '</div>',
      button('settings', 'Settings') + button('enter', saved ? 'Resume' : 'Open eyes', true),
    ),
    home,
    'opening',
  )
}
function enter() {
  if (touch && !document.fullscreenElement && document.documentElement.requestFullscreen)
    document.documentElement
      .requestFullscreen({ navigationUI: 'hide' })
      .then(() => screen.orientation?.lock?.('landscape'))
      .catch(() => {})
  resume()
  $('black').style.transition = 'none'
  $('black').style.opacity = 1
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      $('black').style.transition = 'opacity 1.45s'
      $('black').style.opacity = 0
    }),
  )
  if (!data.flags.card) {
    play('heart')
    voice('wake')
  }
  if (p.finale) escapeStart()
}
modal.addEventListener('input', (e) => {
  let k = e.target.dataset.pref
  if (!k) return
  prefs[k] = +e.target.value / (k === 'fov' ? 1 : 100)
  e.target.nextElementSibling.textContent = e.target.value + (k === 'fov' ? '°' : '%')
  audio.volume(prefs.vol)
  if (k === 'res') engine?.quality()
  store(prefKey, prefs)
})
document.addEventListener('click', (e) => {
  let go = e.target.closest('[data-go]')?.dataset.go
  if (!go) return
  if (go === 'start' && read(saveKey)?.flags && mode === 'title') {
    show(
      panel(
        'New game',
        'Restart the shift?',
        '<p>' + t('Your current checkpoint will be replaced when you begin.') + '</p>',
        flat('home', 'Cancel') + button('restart', 'New game', true),
      ),
      home,
    )
    return
  }
  if (go === 'start' || go === 'restart') return boot(null)
  if (go === 'continue' || go === 'checkpoint')
    return boot(go === 'checkpoint' && ramSave ? JSON.parse(ramSave) : read(saveKey))
  if (go === 'replay') {
    let old = JSON.parse(ramSave)
    delete old.flags.choice
    old.pos = { x: 0, z: -73, yaw: 0, pitch: 0, flash: true }
    store(saveKey, old)
    ramSave = JSON.stringify(old)
    return boot(old)
  }
  if (go === 'back') return back?.()
  if (go === 'home') return home()
  if (go === 'enter') return enter()
  if (go === 'resume') return resume()
  if (go === 'settings' || go === 'controls') {
    returnTo = mode === 'opening' ? () => opening(data.elapsed > 0) : playing ? pause : home
    return go === 'settings' ? settings() : controls()
  }
  if (go.startsWith('toggle-')) {
    let k = go.slice(7)
    prefs[k] = +!prefs[k]
    store(prefKey, prefs)
    engine?.quality()
    return settings()
  }
  if (go === 'lang') {
    prefs.lang = language.code === 'zh' ? 'en' : 'zh'
    store(prefKey, prefs)
    language.set(prefs.lang)
    if (mode === 'title') home()
    if (playing) {
      $('objective').innerHTML = '<small>' + t('Objective &nbsp; / &nbsp; Tab') + '</small>' + task()
      previousRoom = null
    }
    return settings()
  }
  if (go === 'quality') {
    const order = ['auto', ...TIER_NAMES]
    prefs.quality = order[(order.indexOf(prefs.quality) + 1) % order.length]
    store(prefKey, prefs)
    engine?.quality()
    return settings()
  }
  if (go === 'full') {
    ;(document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen()
    )
      .then(settings)
      .catch(() => {})
    return
  }
  if (go === 'journal') {
    audio.pause(false)
    return journal()
  }
  if (go.startsWith('read-')) return note(go.slice(5), journal)
  if (go === 'send' || go === 'cut') return decision(go)
})
artwork()
localize()
queueMicrotask(home)

// Recorded fragments and the physical papers deliberately disagree about who survived.
const lines = {
  west: 'We moved all six beds into the ward. This morning there were twelve. The new ones are on the ceiling.',
  east: 'June, I still have the little blue box. The one we buried at the foot of the apple tree. Please take me home.',
  bed: 'Emergency call from the recovery ward. This is June Vale. The thing in my bed has my voice. What do I sound like now?',
  wake: 'Patient Six. If you can hear me, pick up your badge.',
  badge: 'The surface lift is out of service. Check the Stores for a ceramic link.',
  cross: 'If it turns its head, keep your light on its face.',
  power: 'Bus online. Six patients present. Seven heartbeats.',
  radio: 'June, it’s me. I can hear you through the walls. One. Nine. Zero. Four. Open the door.',
  archive: 'We did not record a voice. We gave it one.',
  lab: 'Voiceprint accepted. Welcome back, June.',
  isolation: 'Isolation empty. You may now remove the restraints.',
  return: 'June, come back. Please. Please let me go home.',
  run: 'Surface lift unlocked. Run. Do not look back.',
  send: 'We have your signal. How many of you are down there?',
  cut: 'Patient Six discharged. Good night, June.',
}
let speech,
  serial = 0,
  mimicry = null
function clip(id) {
  return assets.audio(id, audio.ctx)
}
function stopVoice() {
  serial++
  if (speech) speech.stop()
  if (mimicry) mimicry.stop()
  speech = mimicry = null
}
// The Listener replays pieces of voices you have already heard, slowed and
// filtered by whatever stands between you, from where it actually is.
async function mimic(x, z, clear) {
  if (speech || mimicry || !audio.ctx || audio.paused) return
  const f = data.flags
  const heard = [
    'wake',
    f.card && 'badge',
    f.power && 'power',
    f.radio && 'radio',
    f.radio && 'radio',
    f.tape && 'archive',
    f.lab && 'lab',
    f.east && 'east',
    f.east && 'east',
    f.bed && 'bed',
  ].filter(Boolean)
  const id = heard[Math.floor(Math.random() * heard.length)],
    ctx = audio.ctx,
    buf = await clip(id)
  if (mode !== 'play' || speech || mimicry) return
  const rate = 0.83 + Math.random() * 0.1,
    span = Math.min(buf.duration / rate - 0.2, 1.3 + Math.random() * 1.3),
    from = Math.random() * Math.max(0, buf.duration - span * rate),
    now = ctx.currentTime
  const src = (mimicry = ctx.createBufferSource()),
    low = ctx.createBiquadFilter(),
    high = ctx.createBiquadFilter(),
    env = ctx.createGain(),
    send = ctx.createGain()
  src.buffer = buf
  src.playbackRate.value = rate
  src.detune.setValueAtTime(0, now)
  src.detune.linearRampToValueAtTime(-90 - Math.random() * 120, now + span)
  low.type = 'lowpass'
  low.frequency.value = clear ? 2300 : 640
  high.type = 'highpass'
  high.frequency.value = 210
  env.gain.setValueAtTime(0, now)
  env.gain.linearRampToValueAtTime(clear ? 0.62 : 0.95, now + 0.09)
  env.gain.setValueAtTime(clear ? 0.62 : 0.95, now + span - 0.3)
  env.gain.linearRampToValueAtTime(0, now + span)
  send.gain.value = 0.55
  src.connect(high).connect(low).connect(env).connect(audio._pan(audio.bus, x, 1.95, z))
  env.connect(send).connect(audio.room)
  src.onended = () => mimicry === src && (mimicry = null)
  src.start(now, from, span * rate + 0.05)
  // Caption the fragment that is actually audible.
  const wide = language.code === 'zh',
    words = wide ? [...t(lines[id])] : lines[id].split(' '),
    a = Math.floor((from / buf.duration) * words.length),
    b = Math.max(a + 1, Math.round(((from + span * rate) / buf.duration) * words.length))
  say(
    t(clear ? 'NEARBY' : 'THROUGH THE WALL'),
    '…' + words.slice(a, b).join(wide ? '' : ' ').replace(/[.,。，]$/, '') + '…',
    span + 1.4,
  )
}
async function voice(id, speaker = 'INTERCOM') {
  stopVoice()
  const token = serial
  if (speaker) say(t(speaker), t(lines[id]), id === 'radio' ? 12 : 6)
  if (!audio.ctx) return
  const ctx = audio.ctx,
    buf = await clip(id)
  if (token !== serial) return
  const src = (speech = ctx.createBufferSource()),
    level = ctx.createGain(),
    delay = ctx.createDelay(),
    wet = ctx.createGain()
  src.buffer = buf
  level.gain.value = 0.9
  wet.gain.value = 0.24
  delay.delayTime.value = 0.139
  src.connect(level)
  level.connect(audio.bus)
  level.connect(delay)
  delay.connect(wet)
  wet.connect(audio.return)
  wet.connect(audio.bus)
  src.start()
  if (speaker) timers.caption = time + buf.duration + 0.32
}
const documents = {
  west: [
    'Loop A · Orderly',
    'Emergency network   /   West tunnel',
    '“We moved all six beds into the ward. This morning there were twelve. The new ones are on the ceiling.”',
    'The same message is playing on a second line, three seconds ahead.',
    '<b>Loop B</b> is bleeding through the east passage between Records and Stores.',
  ],
  east: [
    'Loop B · Mara',
    'Emergency network   /   East tunnel',
    '“June, I still have the little blue box. The one we buried at the foot of the apple tree. Please take me home.”',
    'A high, thin note sounds underneath the voice. You can feel it in the roots of your teeth.',
    '<b>Loop C</b> is coming from the ward where you woke up.',
  ],
  bed: [
    'Loop C · Patient Six',
    'Emergency network   /   Ward 00',
    '“Emergency call from the recovery ward. This is June Vale. The thing in my bed has my voice. What do I sound like now?”',
    'The call is still connected. At the other end, something knocks twice on the glass of the receiver.',
    '<b>All loops closed.</b> Follow the spine north to Deep Receiver 07.',
  ],
  wardnote: [
    'Intake sheet',
    'Ward 00   /   19 April 1986',
    'PATIENT 06 &nbsp; — &nbsp; June Vale, 32<br>Next of kin &nbsp; — &nbsp; Mara Vale, sister',
    'June identified her sister’s voice in a blank reel. She begged us to lower a microphone into the borehole.',
    'Mara died in the first survey, twelve years before the borehole was drilled.',
    'At 03:10 June began answering questions a second before I asked them.',
  ],
  memo: [
    'Maintenance slip',
    'Stores 02   /   Bus transfer',
    'The lift trips whenever the antenna wakes up. We had spare ceramic links in <b>Stores, the canteen, the atrium, staff quarters, the sealed annex and the west concourse</b>. Nobody went back for them.',
    'Run the panel in Power Plant at exactly <b>24 A</b>. Breaker <b>IV</b> arcs into the coolant return. Keep IV open, even if the sum looks right.',
    'If you hear something moving in the ceiling ducts, turn your light off and stand still. It comes down where it hears you.',
  ],
  record: [
    'Listening log',
    'Records 04   /   Reel 6',
    'The tape is on the east wall of this room. Radio Relay is on the far side of the atrium, west.',
    'Set carrier to <b>87.6 MHz</b>. Adjust the phase until the two traces lie on top of each other.',
    'We tried running the tape backward. She started crying before we touched the reel.',
  ],
  radio: [
    'Voice on tape',
    'Relay 03   /   Transcript',
    'MARA &nbsp; “June, it’s me. I can hear you through the walls.”',
    'A chair scrapes across concrete. The recording picks up the sound of you sitting down.',
    '“<b>One. Nine. Zero. Four.</b> Open the door.”',
    'The recording date on the box is tomorrow.',
  ],
  labnote: [
    'Trial report',
    'Lab 05   /   Shift lead',
    'The subject in Isolation follows movement by sound. In darkness it will walk past a person who keeps low and still.',
    'Light draws it. It crossed the whole atrium toward Okafor’s torch. He hid in a locker and it opened that locker first, because it had watched him close the door.',
    'We fed it four notes. It sent back my daughter singing in the bath. She was home, asleep, twelve kilometers above us.',
  ],
  letter: [
    'Folded letter',
    'Isolation 06   /   In your handwriting',
    'Dear June,',
    'I know what she sounds like when she’s scared too. Before you send that signal up, ask her what we buried at the foot of the apple tree.',
    'She’ll tell you it was a little blue box. She’ll tell you what was inside.',
    'We never had an apple tree.',
  ],
}
function task() {
  const f = data.flags
  if (f.choice) return t('Sprint south to the surface lift in Ward 00.')
  if (!f.card) return t('Collect the staff badge in the ward.')
  if (!f.fuse) return t('Find a spare ceramic link. The maintenance slip in Power Plant 01 lists where.')
  if (!f.power) return t('Fit the link and restore the bus in Power Plant 01, off the west concourse.')
  if (!f.tape) return t('Recover the patient tape in Records 04, east of the atrium.')
  if (!f.radio) return t('Play the tape at Radio Relay 03, west of the atrium.')
  if (!f.gate) return t('Open the security gate on the north side of the atrium.')
  if (!f.lab && !f.isolation) return t('Release the locks in Lab 05 and Isolation 06.')
  if (!f.lab) return t('Complete the echo test in Lab 05.')
  if (!f.isolation) return t('Silence the array in Isolation 06.')
  if (!f.west) return t('Trace loop A in the west crawlway below the Lab.')
  if (!f.east) return t('Trace loop B in the east crawlway below Isolation.')
  if (!f.bed) return t('Trace loop C inside Recovery Ward 00.')
  return t('Reach the deep receiver in Sector 07.')
}

function stage() {
  let f = data.flags
  p.stage = f.choice
    ? 6
    : f.lab && f.isolation
      ? 5
      : f.lab || f.isolation
        ? 4
        : f.gate || f.radio
          ? 3
          : f.power
            ? 2
            : f.card
              ? 1
              : 0
  p.finale = p.stage === 6
}
function locked(d) {
  return !!d.lock && !data.flags[d.lock]
}
function signal() {
  let f = data.flags
  if (!f.lab || !f.isolation || f.bed) return null
  return !f.west ? 'west' : !f.east ? 'east' : 'bed'
}
function hidden(o) {
  if (o.type === 'speaker') return signal() !== o.id
  if (o.type === 'fuse') return !!data.flags.fuse || o.slot !== data.layout.fuse || !!p.finale
  if (o.type === 'battery')
    return !data.layout.batteries.includes(o.slot) || data.taken.includes(o.slot) || !!p.finale
  if (o.type === 'hide') return !!p.hidden || !!p.finale
  return (
    !!data.flags[o.id] ||
    (o.type === 'note' && data.notes.includes(o.id)) ||
    (o.id === 'lift' && !p.finale) ||
    (p.finale && o.id !== 'lift')
  )
}
let ramSave
function save() {
  data.pos = { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch, flash: p.flash, crouch: p.crouch, y: p.y }
  data.open = world.doors.filter((d) => d.open).map((d) => d.id + ':' + d.x)
  ramSave = JSON.stringify(data)
  store(saveKey, data)
}
function mapSVG() {
  const S = 8.5,
    X = (x) => 335 + (x + 3) * S,
    Z = (z) => 381 + (z + 36) * S
  const text = (x, z, s, size = 15) =>
    '<text text-anchor="middle" x="' +
    X(x) +
    '" y="' +
    (Z(z) + size / 3) +
    '" fill="#e3ede4" font-size="' +
    size +
    '" font-family="Barlow, \'PingFang SC\', \'Microsoft YaHei\', sans-serif" letter-spacing="1">' +
    s +
    '</text>'
  let a =
    '<svg viewBox="0 0 670 762" class="map"><defs><pattern id="grid" width="15" height="15" patternUnits="userSpaceOnUse"><path d="M15 0H0V15" fill="none" stroke="#88e3d41a"/></pattern></defs><rect width="670" height="762" fill="url(#grid)"/>'
  for (let b of rooms) {
    let col = data.sectors.includes(b.id) ? '#264540' : '#101919'
    a +=
      '<rect x="' +
      X(b.x - b.w / 2) +
      '" y="' +
      Z(b.z - b.d / 2) +
      '" width="' +
      b.w * S +
      '" height="' +
      b.d * S +
      '" fill="' +
      col +
      '" stroke="#86ada8" stroke-width="1"/>'
  }
  for (const id in regions) {
    if (regions[id].corridor || id === 'Vault') continue
    const c = center(id)
    if (c) a += text(c.x, c.z, regions[id].no + ' ' + t(regions[id].name).toUpperCase(), 12)
  }
  for (let d of world.doors) {
    a +=
      '<path transform="translate(' +
      X(d.x) +
      ' ' +
      Z(d.z) +
      ') rotate(' +
      (-d.ry * 180) / Math.PI +
      ')" d="M-7 0H7" stroke="' +
      (locked(d) ? '#ff673a' : d.open ? '#7ff8e2' : '#c4d6cf') +
      '" stroke-width="5"/>'
  }
  if (signal()) {
    let s = world.things.find((o) => o.id === signal())
    a +=
      '<circle cx="' +
      X(s.id === 'bed' ? 0 : s.x) +
      '" cy="' +
      Z(s.id === 'bed' ? 3 : s.z) +
      '" r="44" fill="#7be0d929" stroke="#8af7e1" stroke-width="2" stroke-dasharray="6 4"/>'
  }
  a +=
    '<g transform="translate(' +
    X(p.x) +
    ' ' +
    Z(p.z) +
    ') rotate(' +
    (-p.yaw * 180) / Math.PI +
    ')"><circle r="13" fill="#ffb43e29"/><path d="M0 -10L7 8L0 5L-7 8Z" fill="#ffb43e" stroke="#181510" stroke-width="2"/></g>'
  return a + text(-33, -76, t('↑ N'), 20) + '</svg>'
}
function journal() {
  const f = data.flags,
    inv = [
      f.card ? 'Staff badge' : '',
      f.fuse && !f.power ? 'Ceramic link' : '',
      f.tape ? 'Patient tape' : '',
      f.lab ? 'Voiceprint' : '',
      f.isolation ? 'Null key' : '',
      signal() ? 'Direction finder' : '',
    ]
      .filter(Boolean)
      .map((s) => t(s))
  inv.push(t('Flashlight {n}%', { n: Math.round(data.battery * 100) }))
  play('paper')
  const wasLive = mode === 'play' || live
  show(
    panel(
      'B6   /   ' + t(roomAt(p.x, p.z).name),
      'Field log',
      '<div class="columns"><div>' +
        mapSVG() +
        '<div class="minor" style="text-align:center">' +
        t('Amber · You &nbsp; / &nbsp; Red · Sealed') +
        '</div></div><div><h3>' +
        t('Current objective') +
        '</h3><p>' +
        task() +
        '</p><h3>' +
        t('Inventory') +
        '</h3>' +
        (inv.join(' &nbsp; / &nbsp; ') || t('Empty')) +
        '<h3>' +
        t('Documents') +
        ' &nbsp; ' +
        data.notes.length +
        ' / 9</h3>' +
        (data.notes
          .map(
            (id) => '<button class="entry" data-go="read-' + id + '">' + t(documents[id][0]) + '</button>',
          )
          .join('') || '<p>' + t('No documents collected.') + '</p>') +
        '</div></div>',
      flat('resume', 'Return to station') + '<small class="minor">' + t('Time does not stop while you read') + '</small>',
      true,
    ),
  )
  live = wasLive
}
function note(id, ret = resume) {
  const [title, sub, ...pars] = documents[id]
  const wasLive = mode === 'play' || live
  play('paper')
  // Filed in the log, but only kept at the next checkpoint.
  if (!data.notes.includes(id)) data.notes.push(id)
  show(
    panel(
      sub,
      title,
      pars.map((s) => '<p>' + t(s) + '</p>').join(''),
      flat('back', ret === journal ? 'Field log' : 'Close') + '<span class="minor">' + t('Filed in log') + '</span>',
    ),
    ret,
  )
  live = wasLive
}
function fade(id, t) {
  timers[id] = time + t
  $(id).style.opacity = 1
}
function toast(s, d = 3.4) {
  $('toast').textContent = s
  fade('toast', d)
}
function say(who, s, d) {
  $('caption').innerHTML = '<small>' + who + '</small>' + s
  fade('caption', d)
}
function goal() {
  $('objective').innerHTML = '<small>' + t('Objective &nbsp; / &nbsp; Tab') + '</small>' + task()
  fade('objective', 7)
}
function solve(id) {
  let f = data.flags
  f[id] = true
  stage()
  play('success')
  p.noise = 0.88
  // Machinery waking up is loud. It hears it from anywhere on the level.
  const at = id === 'gate' ? world.doors.find((d) => d.id === 'gate') : world.things.find((o) => o.id === id)
  if (at && ['power', 'radio', 'gate', 'lab', 'isolation'].includes(id)) {
    audio.play('alarm', at.x, at.z)
    ai.alarm(at.x, at.z, id === 'power' || id === 'gate' ? 1.4 : 1)
  }
  if (id === 'gate') {
    let d = world.doors.find((d) => d.id === 'gate')
    d.open = true
    audio.play('door', d.x, d.z)
  }
  save()
  goal()
  if (id === 'power') {
    play('power')
    fx.flickUntil = time + 2.6
    voice('power')
  }
  if (id === 'radio') {
    voice('radio', 'TAPE 06')
    note('radio')
    return
  }
  if (id === 'lab' || id === 'isolation') voice(id)
  if (signal()) {
    show(
      panel(
        'Handset   /   Direction finder',
        'Three open loops',
        t(
          '<p>Someone is holding the emergency channel open. Your badge vibrates with each pulse. It gets faster as you approach the active intercom.</p><p><b>Follow the stereo ping</b> and check the signal meter. Switch off your flashlight with <b>F</b> before you use a speaker.</p><p>Start in the west service tunnel between the Lab and Radio Relay. The map marks the active region.</p>',
        ),
        button('journal', 'View map') + button('resume', 'Begin trace', true),
      ),
    )
    return
  }
  resume()
  toast(
    t('Checkpoint saved   /   ') +
      t(
        {
          power: 'Bus energized',
          gate: 'Security released',
          lab: 'Voiceprint recorded',
          isolation: 'Null key acquired',
        }[id],
      ),
  )
}
function terminal(id) {
  play('terminal')
  puzzle(id, {
    show: (html) => {
      show(html)
      live = true
    },
    play,
    close: resume,
    solve,
    data,
  })
}
// Climb into a locker: the door shuts, the light goes off, and you watch
// through the slats. It cannot see or hear you in here, unless it saw you go in.
function hide(o) {
  drop()
  const L = o.locker
  if (L.open > 0.3 || Math.hypot(ai.x - L.x, ai.z - L.z) < 1.5) return
  p.hidden = L
  p.before = { x: p.x, z: p.z }
  p.flash = false
  Object.assign(p, { crouch: false, sprint: false, moving: false, step: false, vx: 0, vz: 0, pitch: 0 })
  // Eye at the slats, just behind the door.
  p.x = L.x + Math.sin(L.a) * 0.33
  p.z = L.z + Math.cos(L.a) * 0.33
  p.yaw = L.a + Math.PI
  L.open = 1
  L.shut = time + 0.5
  audio.play('locker', L.x, L.z)
  p.noise = 0.25
  $('slats').classList.add('on')
}
function unhide() {
  const L = p.hidden
  let x = L.x + Math.sin(L.a) * 0.92,
    z = L.z + Math.cos(L.a) * 0.92
  if (!world.free(x, z, 0.317)) ({ x, z } = p.before)
  p.x = x
  p.z = z
  p.hidden = null
  L.open = 1
  L.shut = time + 0.6
  audio.play('locker', L.x, L.z)
  p.noise = 0.32
  $('slats').classList.remove('on')
}
function use() {
  if (mode !== 'play') return
  if (p.hidden) return unhide()
  if (world.phys.held) return drop()
  let o = (__TEST__ && window.qa.forced) || findTarget(),
    f = data.flags
  if (!(__TEST__ && window.qa.forced)) {
    const near = reachable()
    if (near && (!o || near.dist < Math.hypot(o.x - p.x, o.z - p.z) - 0.15)) return interact(near)
  }
  if (!o) return
  const { id, x, z } = o
  if (o.parts) {
    if (locked(o)) {
      if (id === 'gate' && f.radio) return terminal('gate')
      audio.play('locked', x, z)
      p.noise = 0.56
      toast(
        t(
          {
            ward: 'Staff badge required',
            bus: 'No power · Restore the bus',
            gate: 'Passcode needed · Tune the Relay',
            bypass: 'Interlocked with central security gate',
            vault: signal() ? 'Voice loop active · Follow the tracker' : 'Two locks · Lab and Isolation',
          }[id] || 'Sealed',
        ),
      )
      goal()
      return
    }
    if (p.finale && o.open) return
    if (o.open && (Math.hypot(p.x - x, p.z - z) < 1 || Math.hypot(ai.x - x, ai.z - z) < 0.64)) {
      toast(t('Step away from the threshold.'))
      return
    }
    o.open = !o.open
    p.noise = 0.45
    audio.play('door', x, z)
    return
  }
  if (o.type === 'note') return note(id)
  if (o.type === 'speaker') {
    if (p.flash) {
      play('error')
      return toast(t('Light interference · Press F to switch off.'))
    }
    f[id] = true
    p.noise = 0.8
    play('terminal')
    voice(id, null)
    goal()
    save()
    note(id)
    return
  }
  if (id === 'lift') {
    if (p.finale) return finish()
    play('locked')
    toast(t('Surface lift held by the deep receiver.'))
    return
  }
  if (hidden(o)) return
  if (o.type === 'hide') return hide(o)
  if (o.type === 'battery') {
    data.taken.push(o.slot)
    data.battery = Math.min(1, data.battery + GAME.refill)
    play('pickup')
    p.noise = 0.25
    toast(t('Battery   /   Flashlight {n}%', { n: Math.round(data.battery * 100) }))
    return
  }
  if (id === 'card' || id === 'tape' || id === 'fuse') {
    play('pickup')
    f[id] = true
    stage()
    goal()
    // Only the badge is a checkpoint. Die carrying the link or the tape and
    // you go back for it.
    if (id === 'card') save()
    toast(t('{item}   /   Added to inventory', { item: t(o.label) }))
    if (id === 'card') voice('badge')
    if (id === 'tape') voice('archive', 'MACHINE 04')
    return
  }
  if (id === 'power' && !f.fuse) {
    play('error')
    toast(t('Empty socket · Find a ceramic link in Stores.'))
    return
  }
  if (id === 'radio' && !f.tape) {
    play('error')
    toast(t('Reel missing · Find the patient tape in Records.'))
    return
  }
  if (id === 'receiver') {
    play('terminal')
    voice('return', null)
    show(
      panel(
        'Deep receiver   /   Uplink ready',
        'One voice remains',
        t(
          '<div class="readout">87.6 MHz &nbsp; / &nbsp; MARA VALE</div><p>“June, come back. Please. Please let me go home.”</p><p>You recognize your sister’s voice. Behind it, thousands of voices take a breath at the same time.</p><p>Sending the carrier will open the channel to the surface. Cutting the link will erase the only remaining copy of Mara’s voice.</p><p class="minor">Either action releases the surface lift. Run south through the spine to Ward 00.</p>',
        ),
        button('cut', 'Erase carrier') + button('send', 'Transmit signal', true),
      ),
    )
    return
  }
  terminal(id)
}
function decision(choice) {
  data.flags.choice = choice
  for (let d of world.doors) d.open = d.gate
  Object.assign(p, {
    x: 0,
    z: -70.5,
    yaw: Math.PI,
    pitch: 0,
    y: 1.6,
    flash: true,
    stamina: 1,
    crouch: false,
    vx: 0,
    vz: 0,
  })
  stage()
  ai.reset(p)
  save()
  resume()
  escapeStart()
}
function escapeStart() {
  play('broadcast')
  goal()
  voice('run')
  fx.pulse = 1
  fx.flickUntil = time + 1.75
}
// The lift beat: turn in the car, watch the ward, let the doors meet.
function doors(shut) {
  const d = $('doors')
  if (shut) return d.classList.add('shut')
  d.style.transition = 'none'
  d.classList.remove('shut')
  void d.offsetWidth
  d.style.transition = ''
}
function cue(state, seconds, f) {
  setTimeout(() => mode === state && f(), seconds * 1000)
}
function finish() {
  if (mode !== 'play') return
  stopVoice()
  mode = 'closing'
  keys = {}
  back = null
  hud.hidden = true
  Object.assign(p, { sprint: false, moving: false, step: false, crouch: false })
  const hunter = () => ai.actor.root.visible && !ai.ghost && ai.distance < 26
  audio.play('door', 0, 7)
  cue('closing', 0.8, () => doors(true))
  cue('closing', 2.15, () => {
    if (!hunter()) return audio.play('impact', 0, 9.6, 0.5)
    audio.play('impact', p.x, p.z - 0.9, 1.5)
    fx.pulse = prefs.flashFX ? 0.75 : 0
    fx.shake = 1.2
  })
  cue('closing', 2.7, () => hunter() && audio.play('impact', p.x - 0.4, p.z - 0.9, 1.1))
  cue('closing', 3.15, () => audio.play('lift'))
  cue('closing', 5.6, ending)
}
function dying() {
  stopVoice()
  play('death')
  $('slats').classList.remove('on')
  // A document or terminal never protects you. It reaches you mid-sentence.
  if (mode === 'modal' && live) {
    modal.hidden = true
    modal.innerHTML = ''
    mode = 'play'
  }
  live = false
  if (mode !== 'play') return die()
  mode = 'dying'
  keys = {}
  back = null
  hud.hidden = true
  Object.assign(p, { sprint: false, moving: false, step: false })
  fx.pulse = prefs.flashFX ? 1 : 0
  const b = $('black')
  b.style.transition = 'opacity .45s ease-in .55s'
  b.style.opacity = 1
  cue('dying', 1.15, die)
}
// Both beats keep the scene alive after the simulation stops.
function cinematic(dt) {
  time += dt
  const dying = mode === 'dying',
    root = ai.actor.root
  ai.pursue(dt, p, dying ? 0.78 : 1.45)
  let look = null
  if (root.visible && !ai.ghost && (dying || ai.distance < 26)) look = { x: ai.x, z: ai.z, y: 1.98 }
  if (!dying) {
    // Back into the car, facing out.
    const k = Math.min(1, dt * 3.2)
    p.x += (0 - p.x) * k
    p.z += (6.2 - p.z) * k
    look ||= { x: 0, z: 0, y: 1.5 }
  }
  if (look) {
    const d = Math.max(0.35, Math.hypot(look.x - p.x, look.z - p.z))
    p.yaw += wrap(Math.atan2(p.x - look.x, p.z - look.z) - p.yaw) * Math.min(1, dt * (dying ? 13 : 4))
    p.pitch += (Math.atan2(look.y - p.y, d) * (dying ? 1 : 0.4) - p.pitch) * Math.min(1, dt * 8)
  }
  p.y += (1.63 - p.y) * Math.min(1, dt * 8)
  p.bob += (0 - p.bob) * Math.min(1, dt * 5)
  fx.stress = dying ? 1 : Math.min(1, fx.stress + dt * 0.4)
  fx.pulse = prefs.flashFX ? Math.max(fx.pulse - dt * 0.7, dying ? 0.4 : 0) : 0
  fx.tilt = (dying ? 0.03 : 0.006) * Math.sin(time * 31) * prefs.motion
  fx.shake = Math.max(0, (fx.shake || 0) - dt * 0.8)
  fx.dark = fx.darkUntil > time
  fx.off = prefs.flashFX && fx.offUntil > time
  fx.flick = false
  fx.stutter = false
  fx.ex = root.visible ? root.position.x : 1e4
  fx.ez = root.visible ? root.position.z : 1e4
  if (!dying)
    audio.update(dt, {
      ...p,
      ex: ai.x,
      ez: ai.z,
      mode: ai.inVent ? 'dormant' : ai.mode,
      power: true,
      quiet: false,
      tension: 0.9,
    })
  engine.render(p, time, dt, world, fx)
}
function ending() {
  let send = data.flags.choice === 'send'
  play('ending')
  voice(data.flags.choice, null)
  show(
    '<div class="end"><span class="eyebrow">' +
      t('Ending {n} &nbsp; / &nbsp; The Last Signal', { n: send ? '01' : '02' }) +
      '</span><h2>' +
      t(send ? 'Open channel' : 'Dead air') +
      '</h2><canvas id="coda" width="840" height="128" style="width:95%;height:4.7em"></canvas>' +
      t(
        send
          ? '<p>The lift stops just below the surface.</p><p>“We have your signal. How many of you are down there?”</p><p>You open your mouth. Every radio in the city answers in your sister’s voice.</p>'
          : '<p>For the first time in twelve years, the lift plays music. There is nobody waiting when the doors open.</p><p>In the silence between two notes you hear your own heart, beating alone.</p>',
      ) +
      (data.notes.length === 9
        ? '<p class="amber">' +
          t(send ? 'On the pavement, a little blue box.' : 'On the pavement, a freshly planted apple tree.') +
          '</p>'
        : '') +
      '<p class="minor">' +
      t('{n} / 9 documents recovered', { n: data.notes.length }) +
      '</p>' +
      button('home', 'Title screen') +
      button('replay', 'Revisit choice', true) +
      '</div>',
    home,
    'ending',
  )
  const osc = $('coda').getContext('2d'),
    started = performance.now()
  // The signal either self-replicates or decays into a level line.
  function coda(now) {
    if (mode !== 'ending' || !osc.canvas.isConnected) return
    let t = (now - started) * 0.001
    osc.clearRect(0, 0, 840, 128)
    osc.lineWidth = 2.2
    osc.strokeStyle = send ? '#ffb248' : '#85e5d5'
    osc.shadowColor = osc.strokeStyle
    osc.shadowBlur = 9
    osc.beginPath()
    for (let i = 0; i < 840; i++) {
      let u = i / 840,
        amp = send ? 0.62 + 0.38 * Math.cos(t * 1.7) : Math.exp(-t * 1.44)
      const window = Math.sin(Math.PI * u) ** 2,
        carrier =
          Math.sin(i * 0.117 - t * 3) * 0.6 +
          Math.sin(i * 0.67 + t * 11) * 0.27 +
          Math.cos(i * 0.37 + t * 17) * 0.13
      let hum = amp * carrier * window
      osc.lineTo(i, 64 + 58 * hum + Math.sin(t * 5 + u * 77) * 0.8)
    }
    osc.stroke()
    requestAnimationFrame(coda)
  }
  requestAnimationFrame(coda)
}
function die() {
  stopVoice()
  show(
    '<div class="end"><span class="eyebrow">' +
      t('Transmission interrupted') +
      '</span><h2>' +
      t('It heard you') +
      '</h2><p>' +
      t(
        p.finale
          ? 'Run for the lift in Ward 00 and do not stop. Sprint in bursts. Close doors behind you.'
          : 'Your light draws it in. Crouch in the dark, keep doors between you, and hide where it has not seen you go.',
      ) +
      '</p>' +
      button('home', 'Title screen') +
      button('checkpoint', 'Retry checkpoint', true) +
      '</div>',
    home,
    'death',
  )
}

function event(name, x, z, value) {
  if (__TEST__) window.qa.events.push([name, x, z])
  switch (name) {
    case 'death':
      return dying()
    case 'blink':
      // Lamps and torch drop out together for a few frames.
      if (prefs.flashFX) fx.darkUntil = fx.offUntil = time + 0.14
      value = 0.85
      break
    case 'mimic':
      return mimic(x, z, value)
    case 'bang': {
      // Each blow shakes the leaves. Enough of them and an unlocked door gives.
      const door = world.doors[value]
      door.rattle = 0.4
      door.hits = (door.hits || 0) + 1
      door.need ||= 3 + Math.floor(Math.random() * 3)
      if (Math.hypot(x - p.x, z - p.z) < 9) {
        fx.pulse = Math.max(fx.pulse, prefs.flashFX ? 0.3 : 0)
        fx.shake = Math.max(fx.shake || 0, 0.45)
      }
      if (door.hits >= door.need && !locked(door)) {
        door.open = true
        door.hits = door.need = 0
        audio.play('door', x, z)
        value = 1.6
      } else value = 1
      break
    }
    case 'cascade': {
      // Tubes fail one after another, from the far end toward you, and stop just short.
      const list = world.lights
        .map((l) => [Math.hypot(l.x - p.x, l.z - p.z), l])
        .filter(([d]) => d > 2.6 && d < 21)
        .sort((a, b) => b[0] - a[0])
        .map(([, l]) => l)
      if (list.length < 3) {
        fx.flickUntil = time + 1.7
        name = 'flicker'
        break
      }
      fx.pops = []
      list.forEach((l, i) => {
        l.cutFrom = time + 0.3 + i * 0.38
        l.cutUntil = time + 0.3 + list.length * 0.38 + 3.2 + i * 0.3 + Math.random() * 0.4
        fx.pops.push([l.cutFrom, l, 'pop'], [l.cutUntil, l, 'blink'])
      })
      fx.pops.sort((a, b) => a[0] - b[0])
      return
    }
    case 'rumble': {
      // Something enormous settles in the rock. Grit sifts out of the ceiling.
      const a = Math.random() * Math.PI * 2
      audio.play('rumble', p.x + Math.cos(a) * 11, p.z + Math.sin(a) * 11, 1.8)
      fx.shake = 1
      engine.dust(p.x, p.z)
      return
    }
    case 'vent': {
      // Something heavy shifting along the ducting overhead, passing over you.
      const a = p.yaw + (Math.random() - 0.5) * 0.7,
        dir = Math.random() < 0.65 ? 1 : -1,
        side = (Math.random() - 0.5) * 1.6,
        n = 8 + Math.floor(Math.random() * 5),
        pts = []
      for (let i = 0; i < n; i++) {
        const u = (i / (n - 1) - 0.5) * 12 * dir
        pts.push([p.x - Math.sin(a) * u + Math.cos(a) * side, p.z - Math.cos(a) * u - Math.sin(a) * side])
      }
      fx.vent = { pts, i: 0, next: time + 0.1, still: 0 }
      return
    }
    case 'shift': {
      const o = world.shift(p)
      if (o) {
        x = o.x
        z = o.z
      }
      name = 'impact'
      break
    }
    case 'blackout':
      fx.darkUntil = time + 2.3
      fx.offUntil = time + 0.36
      fx.pulse = 0.51
      name = 'flicker'
      break
    case 'flicker':
      fx.flickUntil = time + 1.7
      break
    case 'slam': {
      let near = world.doors
        .filter(
          (d) =>
            d.open && Math.hypot(d.x - p.x, d.z - p.z) > 2 && Math.hypot(d.x - ai.x, d.z - ai.z) > 1.7,
        )
        .sort((a, b) => Math.hypot(x - a.x, z - a.z) - Math.hypot(x - b.x, z - b.z))[0]
      if (near && Math.hypot(near.x - p.x, near.z - p.z) < 14) {
        near.open = false
        x = near.x
        z = near.z
        audio.play('door', x, z)
      }
      name = 'impact'
      break
    }
    case 'stinger':
    case 'screech':
      fx.pulse = 0.87
      if (!p.finale && !data.warned) {
        toast(t('It has seen you. Break its line of sight.'), 4)
        data.warned = true
      }
      break
    case 'repel':
      fx.pulse = 0.5
      break
  }
  audio.play(name, x, z, value)
}
function findTarget() {
  let result = null,
    best = 0
  const dx = -Math.sin(p.yaw),
    dz = -Math.cos(p.yaw)
  for (let o of [...world.things, ...world.doors]) {
    if ((o.parts && p.finale) || (!o.parts && hidden(o) && o.id !== 'lift')) continue
    let x = o.x - p.x,
      z = o.z - p.z,
      d = Math.hypot(x, z)
    if (d > (o.parts ? 2.65 : 2.5) || d < 0.08) continue
    let facing = (dx * x + dz * z) / d
    let vertical = Math.abs(Math.atan2((o.y || 1.45) - p.y, d) - p.pitch)
    if (facing < (o.parts ? 0.59 : 0.74) || vertical > 1.06) continue
    let factor = Math.max(0, 1 - (o.parts ? 0.44 : 0.79) / d)
    if (!world.clear(p.x, p.z, p.x + x * factor, p.z + z * factor)) continue
    let score = facing - d * 0.062 - vertical * 0.099
    if (score > best) {
      best = score
      result = o
    }
  }
  return result
}
// The camcorder's own overlay: a running timecode while it records.
let recShown = -1
function drawRec() {
  const on = !!prefs.footage
  $('rec').hidden = $('viewfinder').hidden = !on
  if (!on) return
  const f = Math.floor((data.elapsed || 0) * 30)
  if (f === recShown) return
  recShown = f
  const two = (n) => String(n).padStart(2, '0')
  const s = Math.floor(f / 30)
  $('rec').lastChild.textContent = two(Math.floor(s / 3600)) + ':' + two(Math.floor(s / 60) % 60) + ':' + two(s % 60) + ':' + two(f % 30)
}
function drawHud() {
  drawRec()
  let o = findTarget()
  const near = world.phys.held ? null : reachable()
  if (near && (!o || near.dist < Math.hypot(o.x - p.x, o.z - p.z) - 0.15)) o = near
  if (world.phys.held) o = null
  if (target !== o || o?.parts || o?.fixture || o?.body) {
    target = o
    $('pip').className = o ? 'on' : ''
    let label = o?.label || ''
    if (o?.fixture) label = o.fixture.label()
    if (o?.body) label = (o.body.carry ? 'Pick up' : 'Push') + ' · ' + t(o.body.label)
    if (o?.parts)
      label = o.open
        ? 'Close door'
        : o.id === 'gate' && !data.flags.gate
          ? 'Security keypad'
          : locked(o)
            ? 'Inspect seal'
            : 'Open door'
    label = label.includes(' · ') ? label.split(' · ').map((s) => t(s)).join(' · ') : t(label)
    $('use').innerHTML = o ? '<kbd>E</kbd>' + label : ''
  }
  let channel = signal(),
    meter = $('tracker')
  meter.hidden = !channel
  if (channel) {
    let sender = world.things.find((o) => o.id === channel)
    let dist = Math.hypot(p.x - sender.x, p.z - sender.z)
    let n = Math.max(1, Math.floor(16 - 16 * Math.min(1, dist / 42)))
    let text = 'RX &nbsp; ' + '▰'.repeat(n) + '<span>' + '▰'.repeat(16 - n) + '</span>'
    if (meter.dataset.text !== text) {
      meter.dataset.text = text
      meter.innerHTML = text
    }
    if (time > (p.ping || 0) && !ai.quiet) {
      p.ping = time + Math.min(1.65, 0.31 + dist * 0.048)
      const gain = Math.min(1, 7 / (dist + 0.01))
      audio.play(
        'tone',
        p.x + (sender.x - p.x) * gain,
        p.z + (sender.z - p.z) * gain,
        channel === 'west' ? 431 : channel === 'east' ? 523 : 673,
      )
    }
  }
  let guide = (world.phys.held
    ? '<kbd>E</kbd> Drop &nbsp; <kbd>Click</kbd> Throw &nbsp; · &nbsp; Noise draws it'
    : channel
    ? '<kbd>F</kbd> Light off to listen &nbsp; <kbd>Tab</kbd> Search area'
    : p.finale
      ? '<kbd>Shift</kbd> Sprint &nbsp; · &nbsp; South to Ward 00 &nbsp; · &nbsp; Use lift panel'
      : p.hidden
        ? '<kbd>E</kbd> Leave locker &nbsp; · &nbsp; It cannot see you in here'
        : regions[p.zone]?.low
          ? '<kbd>C</kbd> Hold to crawl'
          : !data.flags.card
            ? '<kbd>W A S D</kbd> Move &nbsp; <kbd>E</kbd> Interact &nbsp; <kbd>F</kbd> Light &nbsp; <kbd>Tab</kbd> Map'
            : data.elapsed < 90
              ? '<kbd>Shift</kbd> Sprint (loud) &nbsp; <kbd>C</kbd> Crouch (quiet) &nbsp; <kbd>F</kbd> Light (it sees it)'
              : '')
  if (touch) guide = /Leave locker|Hold to crawl|Noise draws it/.test(guide) ? '' : guide && !/W A S D|Sprint \(loud\)/.test(guide) ? guide : ''
  guide = t(guide)
  if (!document.pointerLockElement && !grab && time > 1 && !touch)
    guide = t('Click to capture mouse &nbsp; / &nbsp; Drag or use arrow keys to look')
  if ($('guide').dataset.text !== guide) {
    $('guide').dataset.text = guide
    $('guide').innerHTML = guide
  }
  $('vitals').style.opacity = p.stamina < 0.997 ? 1 : 0
  $('vitals').firstElementChild.style.width = p.stamina * 100 + '%'
  const cell = $('battery')
  cell.style.opacity = p.flash || data.battery < 0.25 || time < (p.batteryShown || 0) ? 1 : 0.25
  cell.firstElementChild.style.width = data.battery * 100 + '%'
  cell.classList.toggle('low', data.battery < 0.2)
  for (let k in timers)
    if (time > timers[k]) {
      $(k).style.opacity = 0
      delete timers[k]
    }
}
function walk(dt) {
  const held = (...codes) => codes.some((k) => keys[k])
  let xx = +held('KeyD') - held('KeyA') + stick.x,
    zz = +held('KeyW') - held('KeyS') + stick.z,
    length = Math.hypot(xx, zz)
  p.yaw += (+held('ArrowLeft') - held('ArrowRight')) * dt * 2.17
  p.pitch = Math.max(-1.38, Math.min(1.38, p.pitch + (+held('ArrowUp') - held('ArrowDown')) * dt * 1.58))
  if (p.hidden) {
    Object.assign(p, { moving: false, step: false, sprint: false, crouch: false })
    p.y += (1.52 - p.y) * Math.min(1, dt * 8)
    p.stamina = Math.min(1, p.stamina + dt * 0.214)
    return
  }
  p.crouch =
    held('KeyC', 'ControlLeft', 'ControlRight') ||
    (p.crouch &&
      world.low.some((b) => p.x > b.l - 0.33 && p.x < b.r + 0.33 && p.z > b.t - 0.33 && p.z < b.b + 0.33))
  p.y += ((p.crouch ? 0.97 : 1.63) - p.y) * Math.min(1, dt * 11)
  p.sprint = length > 0.5 && !p.crouch && held('ShiftLeft', 'ShiftRight') && p.stamina > 0 && !p.spent
  let speed = p.sprint ? 5.1 : p.crouch ? 1.3 : 2.65
  if (p.sprint) {
    p.stamina = Math.max(0, p.stamina - dt / 6)
    p.recover = time + 0.88
    if (!p.stamina) p.spent = true
  } else if (time > (p.recover || 0)) {
    p.stamina = Math.min(1, p.stamina + dt * 0.214)
    if (p.stamina > 0.37) p.spent = false
  }
  let a = p.yaw,
    k = speed / Math.max(1, length),
    s = Math.sin(a),
    c = Math.cos(a),
    smooth = 1 - Math.exp(-dt * 18)
  p.vx += ((c * xx - s * zz) * k - p.vx) * smooth
  p.vz += ((-c * zz - s * xx) * k - p.vz) * smooth
  let startX = p.x,
    startZ = p.z,
    parts = Math.ceil((dt * speed) / 0.11)
  for (let i = 0; i < parts; i++) {
    let x = p.x + (p.vx * dt) / parts,
      z = p.z + (p.vz * dt) / parts
    if (world.free(x, p.z, 0.317, !p.crouch)) p.x = x
    if (world.free(p.x, z, 0.317, !p.crouch)) p.z = z
  }
  let dist = Math.hypot(p.x - startX, p.z - startZ)
  p.moving = dist > dt * 0.12
  p.bob += (+p.moving - p.bob) * dt * 6
  let pace = p.pace
  p.pace += dist * (p.sprint ? 2.32 : p.crouch ? 4.48 : 3.36)
  p.step = Math.floor(pace / Math.PI) !== Math.floor(p.pace / Math.PI)
  if (p.step) play('step', p.sprint ? 1.35 : p.crouch ? 0.42 : 1)
  let b = roomAt(p.x, p.z)
  p.zone = b.id
  if (b !== previousRoom) {
    previousRoom = b
    const fresh = !data.sectors.includes(b.id)
    if (fresh) data.sectors.push(b.id)
    if (!regions[b.id]?.corridor || fresh) {
      $('zone').innerHTML = '<small>' + t('Level B6 &nbsp; / &nbsp; ') + b.no + '</small>' + t(b.name)
      fade('zone', 3.7)
    }
  }
}
// Electrical tells: ballasts arc near the Listener, and the torch browns out
// when it is close. Never during a pursuit, when the beam matters most.
function interference(dt) {
  const root = ai.actor.root
  fx.ex = root.visible ? root.position.x : 1e4
  fx.ez = root.visible ? root.position.z : 1e4
  const near = Math.hypot(fx.ex - p.x, fx.ez - p.z)
  if (!ai.chasing && near < 7.5 && prefs.flashFX && p.flash && time > (fx.stutterNext || 0)) {
    fx.stutterUntil = time + 0.06 + Math.random() * 0.16
    fx.stutterNext = time + (0.7 + Math.random() * 2.2) * (0.45 + near / 7.5)
  }
  fx.stutter = time < (fx.stutterUntil || 0)
  if (root.visible && !ai.quiet && time > (fx.buzzNext || 0)) {
    const lamp = world.lights.find((l) => l.on && (l.x - fx.ex) ** 2 + (l.z - fx.ez) ** 2 < 25)
    if (lamp) {
      audio.play('buzz', lamp.x, lamp.z, 0.75)
      fx.buzzNext = time + 1.4 + Math.random() * 2.8
    }
  }
  fx.shake = Math.max(0, (fx.shake || 0) - dt * 0.55)
  // A failing tube overhead buzzes while it stutters, and now and then spits.
  const lamp = world.lights[0]
  if (lamp?.arcing && lamp.dist < 20 && time > (fx.arcNext || 0)) {
    audio.play('buzz', lamp.x, lamp.z, 0.4)
    if (Math.random() < 0.18) engine.sparks(lamp.x, lamp.y + 0.1, lamp.z)
    fx.arcNext = time + 0.45 + Math.random() * 0.9
  }
  while (fx.pops?.length && fx.pops[0][0] <= time) {
    const [, l, kind] = fx.pops.shift()
    audio.play(kind, l.x, l.z, kind === 'pop' ? 1 : 0.4)
    if (kind === 'pop') engine.sparks(l.x, l.y + 0.1, l.z)
  }
  // The crawl overhead keeps pace with you. Stand still and it waits, then
  // settles directly above your head.
  const v = fx.vent
  if (v && time > v.next) {
    if (!p.moving && v.i > 1) {
      v.still ||= time
      if (time - v.still > 3.4) {
        audio.play('crawl', p.x, p.z, 1.35)
        fx.vent = null
      } else v.next = time + 0.1
    } else {
      v.still = 0
      const [x, z] = v.pts[v.i++]
      audio.play('crawl', x, z, 0.95)
      v.next = time + 0.22 + Math.random() * 0.26 + (Math.random() < 0.16 ? 0.8 : 0)
      if (v.i >= v.pts.length) fx.vent = null
    }
  }
  // Aftermath of the wrong door: a breath behind you, then the door you came
  // through closes on a room you never entered.
  if (fx.whisperAt && time > fx.whisperAt) {
    fx.whisperAt = 0
    audio.play('whisper', p.x + Math.sin(p.yaw) * 1.7, p.z + Math.cos(p.yaw) * 1.7)
  }
  const d = fx.reclose
  if (d && (time > fx.recloseBy || (Math.hypot(p.x - d.x, p.z - d.z) > 1.4 && Math.hypot(ai.x - d.x, ai.z - d.z) > 1.5))) {
    fx.reclose = null
    if (d.open && time <= fx.recloseBy) {
      d.open = false
      audio.play('door', d.x, d.z)
    }
  }
}
// One step of the world: the player, doors, the creature and the director.
// The render loop calls it once per frame; the test harness calls it in a
// tight loop with no drawing at all.
function simulate(dt) {
  time += dt
  data.elapsed += dt
  // Cosine of half the horizontal field of view: where peripheral vision starts.
  p.edge = Math.cos(Math.atan(Math.tan((engine.eye.fov * Math.PI) / 360) * engine.eye.aspect))
  walk(dt)
  // The torch runs down. When it dies it stays dead until you find a cell.
  if (p.flash) {
    data.battery = Math.max(0, data.battery - dt * GAME.drain)
    if (data.battery <= 0) {
      p.flash = false
      play('flash')
      toast(t('Flashlight dead   /   Find a battery'))
    }
  }
  p.battery = data.battery
  // Mains lamps only burn once the bus is up. Emergency beacons always glow red.
  // Standing near a lit lamp makes you visible from across a room.
  p.ambient = 0
  const dark = fx.darkUntil > time
  for (const l of world.lights) {
    l.on =
      l.kind === 'emergency' ||
      (l.kind === 'mains' && !!data.flags.power && !dark && !(l.cutFrom <= time && time < l.cutUntil))
    if (!l.on || l.kind === 'emergency') continue
    const d = Math.hypot(l.x - p.x, l.z - p.z)
    if (d < 7) p.ambient = Math.max(p.ambient, l.strength * (1 - d / 7))
  }
  for (const L of world.lockers)
    if (L.shut && time > L.shut) {
      L.open = 0
      L.shut = 0
    }
  world.tick(dt, p, time, locked, hidden)
  physics(dt)
  ai.update(dt, p)
  p.noise = 0
  if (mode !== 'play' && !(mode === 'modal' && live)) return false
  interference(dt)
  return true
}
let headless = false
function animate(stamp) {
  requestAnimationFrame(animate)
  let dt = Math.max(0.001, Math.min(0.086, (stamp - last) * 0.001))
  last = stamp
  if (pad) {
    const on = playing && mode === 'play'
    if (padRoot.hidden === on) {
      padRoot.hidden = !on
      if (!on) pad.reset(), (keys = {})
    }
    if (on) pad.sync({ holding: world.phys.held, target, flash: p.flash })
  }
  if (!playing) return
  if (mode === 'dying' || mode === 'closing') return cinematic(dt)
  // Documents, terminals and the field log do not stop the world.
  const reading = mode === 'modal' && live
  modal.classList.toggle('live', reading)
  if (mode !== 'play' && !reading) {
    if (mode === 'modal')
      audio.update(dt, {
        ...p,
        tension: 0.07,
        moving: false,
        stamina: 1,
        power: data.flags.power,
        mode: 'dormant',
      })
    return
  }
  if (headless) return
  if (!simulate(dt)) return
  Object.assign(_audioState, p)
  _audioState.ex = ai.x
  _audioState.ez = ai.z
  _audioState.mode = ai.inVent ? 'dormant' : ai.mode
  _audioState.power = data.flags.power
  _audioState.quiet = ai.quiet
  _audioState.tension = ai.tension
  _audioState.occluded = !ai.inVent && !world.clear(p.x, p.z, ai.x, ai.z)
  audio.update(dt, _audioState)
  fx.stress = ai.chasing ? 0.9 : ai.tension * 0.61
  fx.dark = fx.darkUntil > time
  fx.flick = prefs.flashFX && fx.flickUntil > time
  fx.off = prefs.flashFX && fx.offUntil > time
  fx.pulse = Math.max(0, fx.pulse - dt * 0.87) * +!!prefs.flashFX
  fx.tilt = fx.pulse * 0.012 * Math.sin(28 * time) * prefs.motion
  if (!reading) drawHud()
  engine.render(p, time, dt, world, fx)
  if (__TEST__) window.qa.frames++
}
requestAnimationFrame(animate)
document.addEventListener('keydown', (e) => {
  let k = e.code
  if (e.repeat && mode !== 'play') return
  if (mode !== 'play') {
    if (
      k === 'Escape' ||
      (mode === 'pause' && k === 'KeyP') ||
      (['KeyM', 'Tab'].includes(k) && modal.querySelector('.map'))
    ) {
      e.preventDefault()
      back?.()
    } else if (k === 'Enter' && mode === 'opening') enter()
    return
  }
  if (e.ctrlKey && k === 'KeyW') e.preventDefault()
  if (
    [
      'Tab',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'ControlLeft',
      'ControlRight',
      'Space',
    ].includes(k)
  )
    e.preventDefault()
  if (e.repeat) return
  keys[k] = true
  if (k === 'Escape' || k === 'KeyP') pause()
  if (k === 'KeyE') use()
  if (k === 'KeyF') flashlight()
  if (k === 'Tab' || k === 'KeyM' || k === 'KeyI') journal()
})
function flashlight() {
  if (!p.flash && (data.battery <= 0 || p.hidden)) {
    play('error')
    if (!p.hidden) toast(t('Flashlight dead   /   Find a battery'))
  } else {
    p.flash = !p.flash
    p.noise = 0.12
    p.batteryShown = time + 2.5
    play('flash')
  }
}
const padRoot = $('touch')
const pad = touch
  ? touchControls(padRoot, {
      look(dx, dy) {
        if (mode !== 'play') return
        p.yaw -= dx * 0.0021 * prefs.sens
        p.pitch = Math.max(-1.38, Math.min(1.38, p.pitch - dy * 0.0021 * prefs.sens))
      },
      key(code, down) {
        if (mode === 'play') keys[code] = down
      },
      tap() {
        if (mode === 'play' && target && !world.phys.held) use()
      },
      action(k) {
        if (mode !== 'play') return
        if (k === 'use') use()
        else if (k === 'light') flashlight()
        else if (k === 'throw') drop(true)
        else if (k === 'map') journal()
        else if (k === 'pause') pause()
      },
    })
  : null
if (touch) document.body.classList.add('touch')
document.addEventListener('keyup', (e) => {
  keys[e.code] = false
})
window.addEventListener('blur', () => {
  keys = {}
  if (mode === 'play') pause()
})
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) {
    wasLocked = true
    return
  }
  if (wasLocked && mode === 'play') pause()
  wasLocked = false
})
document.addEventListener('mousemove', (e) => {
  if (mode !== 'play' || (!document.pointerLockElement && !grab)) return
  p.yaw -= e.movementX * 0.0021 * prefs.sens
  p.pitch = Math.max(-1.38, Math.min(1.38, p.pitch - e.movementY * 0.0021 * prefs.sens))
})
document.addEventListener('mousedown', (e) => {
  if (touch || mode !== 'play' || e.button !== 0) return
  if (document.pointerLockElement) world.phys.held ? drop(true) : use()
  else {
    grab = true
    lockPointer()
  }
})
document.addEventListener('mouseup', () => (grab = false))
if (__TEST__)
  window.qa = {
    events: [],
    frames: 0,
    get state() {
      return {
        mode,
        time,
        p,
        flags: data.flags,
        doors: world?.doors.map((d) => [d.id, d.x, d.z, d.f]),
        target: target?.id,
        ai: ai && [ai.mode, ai.x, ai.z, ai.tension],
        ghost: ai?.ghost && [ai.ghost.x, ai.ghost.z, ai.ghost.age],
        fx: { dark: fx.dark, off: fx.off, stutter: fx.stutter, loop: !!data.loop },
        audio: audio.ctx?.state,
        render: engine && [engine.c.width, engine.c.height],
      }
    },

    // Diagnostics only. Fire a director event through the normal handler.
    event: (name, x, z, v) => event(name, x ?? p.x, z ?? p.z, v),
    // Diagnostics only. Would the creature at (x, z) try a door to reach (tx, tz)?
    blocking(x, z, tx, tz) {
      const d = ai.blocking.call({ x, z, world }, { x: tx, z: tz })
      return d && d.id
    },
    lights: () => world.lights.filter((l) => l.cutFrom <= time && time < l.cutUntil).length,
    // Headless harness. Scripted players drive the real simulation with no
    // rendering, so difficulty can be measured over hundreds of runs.
    start(saved) {
      headless = true
      setup(saved ? JSON.parse(JSON.stringify(saved)) : null)
      mode = 'play'
      modal.hidden = true
      keys = {}
    },
    step(dt, n = 1) {
      for (let i = 0; i < n && mode === 'play'; i++) simulate(dt)
      return mode
    },
    press(code, down) {
      keys[code] = down
    },
    release() {
      keys = {}
    },
    use(o) {
      this.forced = o
      try {
        use()
      } finally {
        this.forced = null
      }
      return mode
    },
    solve: (id) => solve(id),
    resume: () => resume(),
    decide: (c) => decision(c),
    checkpoint: () => ramSave && JSON.parse(ramSave),
    get world() {
      return world
    },
    get ai() {
      return ai
    },
    get p() {
      return p
    },
    get data() {
      return data
    },
    get mode() {
      return mode
    },
    get time() {
      return time
    },
    locked: (d) => locked(d),
    hidden: (o) => hidden(o),
    task: () => task(),
    signal: () => signal(),
    // What the next objective is, as the thing to walk to and use.
    objective() {
      const f = data.flags,
        thing = (id) => world.things.find((o) => o.id === id),
        door = (id) => world.doors.find((d) => d.id === id)
      if (f.choice) return { o: thing('lift') }
      for (const id of ['card', 'fuse', 'power', 'tape', 'radio'])
        if (!f[id])
          return {
            o: id === 'fuse' ? world.things.find((o) => o.type === 'fuse' && o.slot === data.layout.fuse) : thing(id),
          }
      if (!f.gate) return { o: door('gate') }
      for (const id of ['lab', 'isolation']) if (!f[id]) return { o: thing(id) }
      const s = signal()
      if (s) return { o: thing(s), dark: true }
      return { o: thing('receiver') }
    },
    liveTerminals: false,
    stepBusy: (dt) => simulate(dt),
    // Draw one frame of the current state, for screenshots.
    render(dt = 1 / 60) {
      fx.stress = ai.chasing ? 0.9 : ai.tension * 0.61
      hud.hidden = false
      drawHud()
      engine.render(p, time, dt, world, fx)
    },
    get fx() {
      return fx
    },
    get engine() {
      return engine
    },
    Navigator,
    TUNE,
    GAME,
    get live() {
      return live
    },
  }
