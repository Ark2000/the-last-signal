// Touch controls for phones and tablets. A floating stick on the left half,
// drag-to-look on the right half, and a thumb cluster of buttons. The game
// reads `stick` for analog movement and gets everything else as callbacks.
import { t, language } from './i18n.js'

export const stick = { x: 0, z: 0 }

const ICONS = {
  use: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12m0-1.5a1.5 1.5 0 0 1 3 0V12m0-.5a1.5 1.5 0 0 1 3 0V13m0-.5a1.5 1.5 0 0 1 3 0V16a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4.5 15a1.6 1.6 0 0 1 2.6-1.8L8 14.5"/>',
  light: '<path d="M7 3h10l-2 6v12H9V9zM9 9h6M12 13v3"/>',
  crouch: '<path d="M12 4a2 2 0 1 1 0 .1M9 21l2-6-3-3 3-4h3l2 4h3M8 12l-3 2"/>',
  run: '<path d="M13 4a2 2 0 1 1 0 .1M5 21l4-7 3 2 1-5 4 3h3M9 9l3-2 3 1"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  throw: '<path d="M5 19 19 5M10 5h9v9"/>',
}
const svg = (k) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
  ICONS[k] +
  '</svg>'

export function touchControls(root, api) {
  const buttons = [
    ['use', 'Use'],
    ['light', 'Light'],
    ['crouch', 'Crouch'],
    ['run', 'Run'],
    ['throw', 'Throw'],
  ]
  root.innerHTML =
    '<div class="tzone left"><div class="stick"><i></i></div></div><div class="tzone right"></div>' +
    '<div class="tbar"><button data-t="map">' +
    svg('map') +
    '</button><button data-t="pause">' +
    svg('pause') +
    '</button></div><div class="tcluster">' +
    buttons
      .map(([k, label]) => '<button data-t="' + k + '" class="' + k + '">' + svg(k) + '<span>' + label + '</span></button>')
      .join('') +
    '</div>'
  const relabel = () =>
    buttons.forEach(([k, label]) => (root.querySelector('[data-t="' + k + '"] span').textContent = t(label)))
  relabel()
  language.on(relabel)

  const left = root.querySelector('.left'),
    right = root.querySelector('.right'),
    base = root.querySelector('.stick'),
    knob = base.querySelector('i')
  let move = null,
    look = null,
    crouch = false
  const R = () => Math.min(70, innerHeight * 0.13)

  left.addEventListener('pointerdown', (e) => {
    if (move !== null) return
    move = { id: e.pointerId, x: e.clientX, y: e.clientY }
    left.setPointerCapture(e.pointerId)
    base.style.left = e.clientX + 'px'
    base.style.top = e.clientY + 'px'
    base.classList.add('on')
    knob.style.transform = ''
  })
  left.addEventListener('pointermove', (e) => {
    if (move?.id !== e.pointerId) return
    let dx = e.clientX - move.x,
      dy = e.clientY - move.y
    const r = R(),
      d = Math.hypot(dx, dy)
    if (d > r) {
      // The base follows a thumb that overshoots, so reversing is immediate.
      move.x += (dx * (d - r)) / d
      move.y += (dy * (d - r)) / d
      base.style.left = move.x + 'px'
      base.style.top = move.y + 'px'
      dx = e.clientX - move.x
      dy = e.clientY - move.y
    }
    knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'
    // Small dead zone, then a gentle curve so slow creeping is easy.
    const m = Math.min(1, Math.hypot(dx, dy) / r),
      g = m < 0.12 ? 0 : Math.pow((m - 0.12) / 0.88, 1.3) / (m || 1)
    stick.x = (dx / r) * g
    stick.z = (-dy / r) * g
  })
  const endMove = (e) => {
    if (move?.id !== e.pointerId) return
    move = null
    stick.x = stick.z = 0
    base.classList.remove('on')
  }
  left.addEventListener('pointerup', endMove)
  left.addEventListener('pointercancel', endMove)

  right.addEventListener('pointerdown', (e) => {
    if (look !== null) return
    look = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), d: 0 }
    right.setPointerCapture(e.pointerId)
  })
  right.addEventListener('pointermove', (e) => {
    if (look?.id !== e.pointerId) return
    const dx = e.clientX - look.x,
      dy = e.clientY - look.y
    look.x = e.clientX
    look.y = e.clientY
    look.d += Math.abs(dx) + Math.abs(dy)
    // Scale by screen size so a full swipe turns about the same on any phone.
    const k = 1150 / Math.max(innerWidth, 1)
    api.look(dx * k, dy * k)
  })
  const endLook = (e) => {
    if (look?.id !== e.pointerId) return
    // A quick tap on the view interacts, like clicking in the desktop build.
    if (look.d < 12 && performance.now() - look.t < 260) api.tap()
    look = null
  }
  right.addEventListener('pointerup', endLook)
  right.addEventListener('pointercancel', endLook)

  root.querySelectorAll('button').forEach((b) => {
    const k = b.dataset.t
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      b.classList.add('down')
      if (k === 'run') return api.key('ShiftLeft', true)
      if (k === 'crouch') {
        crouch = !crouch
        b.classList.toggle('latched', crouch)
        return api.key('KeyC', crouch)
      }
      api.action(k)
    })
    const up = () => {
      b.classList.remove('down')
      if (k === 'run') api.key('ShiftLeft', false)
    }
    b.addEventListener('pointerup', up)
    b.addEventListener('pointercancel', up)
    b.addEventListener('pointerleave', up)
  })
  root.addEventListener('contextmenu', (e) => e.preventDefault())

  return {
    // Called every frame: show the throw button only while carrying something,
    // and highlight Use when there is something to use.
    sync({ holding, target, flash }) {
      root.classList.toggle('holding', !!holding)
      root.querySelector('.use').classList.toggle('ready', !!target)
      root.querySelector('.light').classList.toggle('latched', !!flash)
    },
    reset() {
      move = look = null
      stick.x = stick.z = 0
      crouch = false
      base.classList.remove('on')
      root.querySelectorAll('.latched').forEach((b) => b.classList.remove('latched'))
    },
  }
}
