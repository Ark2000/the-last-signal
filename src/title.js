const $ = (id) => document.getElementById(id)
const paths = {
  play: '<path fill="currentColor" stroke="none" d="M5 2l16 10L5 22Z"/>',
  settings:
    '<path d="m10 2-.7 2.5-2.2 1.3-2.5-.6-2.1 3.6 1.9 1.8v2.8l-1.9 1.8 2.1 3.6 2.5-.6 2.2 1.3L10 22h4l.7-2.5 2.2-1.3 2.5.6 2.1-3.6-1.9-1.8v-2.8l1.9-1.8-2.1-3.6-2.5.6-2.2-1.3L14 2Z"/><circle cx="12" cy="12" r="3.5"/>',
  book: '<path d="M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3ZM12 6v14"/>',
  audio:
    '<path d="M3 16v-4a9 9 0 0 1 18 0v4"/><rect x="3" y="12" width="4" height="8" rx="1"/><rect x="17" y="12" width="4" height="8" rx="1"/>',
  new: '<path d="M12 3v18M3 12h18"/>',
  controls:
    '<rect x="1" y="5" width="22" height="14" rx="2"/><path d="M4 9h2m2 0h2m2 0h2m2 0h3M4 12h2m2 0h2m2 0h2m2 0h3M7 15h10"/>',
}
export const icon = (id) =>
  '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round">' +
  paths[id] +
  '</svg>'
export function artwork() {
  $('headphones').innerHTML = icon('audio')
  let c = document.createElement('canvas')
  c.width = c.height = 190
  let g = c.getContext('2d'),
    r = Math.random,
    d = g.createImageData(190, 190)
  for (let i = 0; i < d.data.length; i += 4) {
    d.data[i] = d.data[i + 1] = d.data[i + 2] = r() * 255
    d.data[i + 3] = 255
  }
  g.putImageData(d, 0, 0)
  $('grain').style.backgroundImage = 'url(' + c.toDataURL() + ')'
  document.fonts.load('300px Anton').then(() => {
    let a = $('logo')
    a.width = 1520
    a.height = 1000
    let b = a.getContext('2d', { willReadFrequently: true })
    b.fillStyle = '#f2efe1'
    b.font = '400px Anton'
    function letters(word, y, h, spacing) {
      let w = b.measureText(word).width + (word.length - 1) * spacing,
        x = 0
      b.save()
      b.translate(12, y)
      b.scale(1492 / w, h / 345)
      for (let t of word) {
        b.fillText(t, x, 0)
        x += b.measureText(t).width + spacing
      }
      b.restore()
    }
    letters('THE LAST', 382, 367, 8)
    letters('SIGNAL', 982, 548, 1)
    b.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 61000; i++) {
      let x = r() * 1520,
        y = r() * 1000
      b.globalAlpha = 0.15 + r() * 0.8
      b.fillRect(x, y, 1 + r() ** 7 * 7, 1 + r() ** 7 * 4)
    }
    for (let i = 0; i < 150; i++) {
      b.globalAlpha = 0.2 + r() * 0.65
      b.fillRect(r() * 1520, r() * 1000, r() * 100, 0.6 + r() * 2)
    }
    b.globalAlpha = 1
    b.globalCompositeOperation = 'source-over'
    for (let [y, h, off] of [
      [93, 3, 5],
      [320, 5, -6],
      [518, 4, 12],
      [712, 7, -13],
      [720, 3, 8],
      [864, 3, 9],
    ]) {
      let l = b.getImageData(0, y, 1520, h)
      b.clearRect(0, y, 1520, h)
      b.putImageData(l, off, y)
    }
  })
  let w = $('wave').getContext('2d'),
    mc = $('motes'),
    m = mc.getContext('2d')
  mc.width = 1500
  mc.height = 850
  const particles = Array.from({ length: 155 }, () => [r() * 1500, r() * 850, r(), r() * 6])
  function frame(t) {
    if (!$('menu').hidden) {
      m.clearRect(0, 0, 1500, 850)
      for (let [x, y, k, p] of particles) {
        m.fillStyle = 'rgba(242,222,179,' + (0.15 + 0.15 * Math.sin(p + t * 0.0007)) + ')'
        m.beginPath()
        m.arc(
          x + 18 * Math.cos(p + t * 0.0002),
          (y + 850 - ((t * 0.008 * (k + 0.1)) % 850)) % 850,
          k * 1.75 + 0.3,
          0,
          Math.PI * 2,
        )
        m.fill()
      }
      w.clearRect(0, 0, 200, 54)
      w.strokeStyle = '#ffb248'
      w.lineWidth = 2
      w.beginPath()
      for (let x = 0; x < 200; x += 4) {
        let k = (x / 200 + t * 0.0003) % 1,
          h = 1 + 17 * Math.exp(-((k - 0.4) ** 2) * 48) + 7 * Math.exp(-((k - 0.82) ** 2) * 360)
        w.moveTo(x, 27 - h * (0.25 + r()))
        w.lineTo(x, 27 + h * (0.25 + r()))
      }
      w.stroke()
    }
    setTimeout(() => requestAnimationFrame(frame), $('menu').hidden ? 400 : 58)
  }
  frame(0)
}
