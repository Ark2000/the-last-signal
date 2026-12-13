import { t } from './i18n.js'
// Diegetic controls. A detached terminal owns no global listeners or running timers.
const css = `
.machine{width:min(92vw,43em);padding:1.85em 2.25em;background:linear-gradient(120deg,#172525f7,#0a1011fc 86%);position:relative}
.machine:focus{outline:none}
.machine .eyebrow{display:flex;align-items:center;justify-content:space-between;gap:.8em}
.machine .eyebrow:after{content:"";margin-left:auto;height:.95em;width:4.4em;background:repeating-linear-gradient(-56deg,#faad4499 0 2px,transparent 2px 6px)}
.machine h2{font-size:2.6em;margin:.26em 0 .28em}
.machine p{font-size:.96em;margin:0 0 1.1em}
.machine footer{margin-top:.8em;padding-top:.9em;gap:.7em;flex-wrap:wrap}
.machine .flat{font-size:.8em;letter-spacing:.09em}
.machine .btn{padding:.53em 1em}
.machine .back{margin-right:auto}
.machine button:disabled{opacity:.46;cursor:default}
.machine .notice{font-size:.92em;min-height:1.65em;line-height:1.55;color:var(--amber);margin-top:1em}
.machine .notice.good,.machine .good{color:var(--mint)}
.machine .fault{color:#ff8463}
.machine .glass{padding:.83em 1.06em;position:relative;overflow:hidden;box-shadow:inset 0 0 32px #000a;background:repeating-linear-gradient(#16302e45 0 1px,transparent 1px 4px),#041110;color:var(--mint);text-shadow:0 0 11px #75f6e345;border:1px solid #75f6e335}
.machine .glass .minor{color:#a3c9c3}
.machine .measure{font-size:1.42em;letter-spacing:.02em}
.machine .meter{display:grid;grid-template-columns:repeat(30,1fr);gap:.22em;margin:.4em 0 .13em}
.machine .meter i{height:1.2em;background:#1e302e}
.machine .meter i:nth-child(24){outline:1px solid var(--mint);outline-offset:2px}
.machine .meter .lit{background:var(--mint);box-shadow:0 0 11px #82fff54a}
.machine .meter .lit:nth-child(n+25){background:#ff7754}
.machine .breakers,.machine .pads{display:grid;grid-template-columns:repeat(6,1fr);gap:.5em;margin-top:1.1em}
.machine .breaker,.machine .pad,.machine .key,.machine .lamp{position:relative;display:grid;justify-items:center;align-items:center;gap:.5em;border:1px solid #96b9b543;background:linear-gradient(#283433,#192120);box-shadow:0 3px 0 #060908,inset 0 1px 0 #d3e2dd14;padding:.65em .25em}
.machine .breaker:hover,.machine .pad:hover,.machine .key:hover,.machine .lamp:hover{border-color:var(--amber)}
.machine .breaker small{font-size:.85em;color:#c4d4d2}
.machine .lever{display:block;width:2.16em;height:4.2em;position:relative;background:#080e0e;border:1px solid #394441;box-shadow:inset 1px 2px 6px #000}
.machine .lever:before{content:"";position:absolute;inset:0 18% auto;height:.22em;background:#ffb34c41}
.machine .lever:after{content:"";position:absolute;inset:auto -12% .26em;height:44%;transition:transform .1s;background:linear-gradient(#89908a,#59615c 16%,#333c39 20%,#222a28 83%,#0d1211);box-shadow:0 .27em .4em #000a,inset 0 1px #b2b4a9}
.machine .breaker[aria-pressed=true] .lever:after{transform:translateY(-88%);background:linear-gradient(#ffce8d,#e9a64b 16%,#a66521 22%,#593216 83%,#201509)}
.machine .breaker[aria-pressed=true] .lever:before{background:var(--amber);box-shadow:0 0 9px var(--amber)}
.machine .breaker[aria-pressed=true]{color:var(--amber);border-color:#b88748}
.machine .scope{display:block;width:100%;height:7.8em;margin:.4em auto .3em;background:linear-gradient(90deg,#82e4d41e 1px,transparent 1px),linear-gradient(#82e4d41e 1px,transparent 1px);background-size:5% 25%;border:1px solid #85c8b326}
.machine .tuner{display:grid;grid-template-columns:2.9em 6em 2.4em 1fr 2.4em;align-items:center;gap:.65em;margin-top:1.1em;touch-action:none}
.machine .tuner input{width:100%;height:1.65em;margin:0;background:repeating-linear-gradient(90deg,#66837c 0 1px,transparent 1px 5%)}
.machine .tuner .key{padding:.16em 0;font-size:1.33em}
.machine .knob{border-radius:50%;height:2.9em;width:2.9em;cursor:ns-resize;position:relative;background:radial-gradient(circle,#303f3d 0 54%,transparent 57%),repeating-conic-gradient(#1b2726 0 5deg,#435350 5deg 9deg);box-shadow:0 0 0 2px #070c0c,0 .22em .74em #000a}
.machine .knob:before{content:"";position:absolute;left:calc(50% - 1px);width:2px;top:5%;height:32%;background:var(--amber);box-shadow:0 0 5px #ffb24877}
.machine .digits{display:flex;justify-content:center;gap:.64em;margin:0 auto;font-size:2.1em;line-height:1.12}
.machine .keypad{display:grid;gap:.57em;grid-template-columns:repeat(3,1fr);width:min(100%,23em);margin:1em auto}
.machine .key{font-size:1.32em;padding:.32em}
.machine .key:active,.machine .pad:active,.machine .lamp:active{transform:translateY(2px);box-shadow:0 1px 0 #060908}
.machine .key.enter{background:var(--amber);color:#151008}
.machine .key svg{width:1.3em;height:1.15em}
.machine .pads{grid-template-columns:repeat(4,1fr);gap:.75em}
.machine .pad{padding:1em .25em .8em;transition:background .08s,color .08s}
.machine .pad svg{width:80%;height:3em;stroke:currentColor;stroke-width:1.7;fill:none}
.machine .pad span{font-size:1.32em}
.machine .pad.lit{color:#0a1614;background:var(--mint);border-color:#cffff2;box-shadow:0 0 28px #a6fdec55}
.machine .pad.lit .minor{color:#244e48}
.machine .rack{display:grid;grid-template-columns:repeat(4,1fr);gap:.5em;margin:.8em 0 .1em;text-align:center;letter-spacing:.12em}
.machine .rack span{padding:.3em 0;background:#92f2df12;border-bottom:2px solid #92f2df49}
.machine .rack .filled{border-color:var(--mint)}
.machine .matrix{display:grid;grid-template-columns:repeat(4,1fr);gap:.54em;width:min(100%,20em,38vh);margin:1.05em auto}
.machine .lamp{aspect-ratio:1;display:grid;padding:0;background:radial-gradient(circle,#1e2a28,#0c1312);box-shadow:inset 0 0 9px #0009}
.machine .lamp:after{content:"";width:31%;height:31%;border:1px solid #62726c;border-radius:100%;box-shadow:inset 0 2px 3px #080b0a;background:#0a1312}
.machine .lamp[aria-pressed=true]{background:radial-gradient(circle,#865221,#2b2419);border-color:#b57a3e}
.machine .lamp[aria-pressed=true]:after{background:#ffcf87;border-color:#ffe4b1;box-shadow:0 0 .6em var(--amber),0 0 1.5em #ffa02782,inset 0 -3px 4px #e38300}
.machine .lamp.neighbor{border-color:#88e9d988}
.machine .lamp.target{outline:2px solid var(--mint);outline-offset:1px}
@media(max-height:680px){.machine{padding:1.35em 1.8em}.machine .scope{height:6.3em}.machine .matrix{width:min(100%,18em,36vh)}.machine p{margin-bottom:.85em}.machine .notice{margin-top:.83em}}
@media(max-width:540px){.machine{padding:1.2em}.machine .inline,.machine footer{gap:.48em}.machine .tuner{grid-template-columns:2.6em 5.4em 2em 1fr 2em;gap:.45em}.machine .breaker{letter-spacing:0}.machine .knob{width:2.3em;height:2.3em}.machine .btn{padding:.48em .6em}}
`

const terminals = {
  power: [
    'Plant  /  EB-24',
    'Bus transfer',
    'Set the load to 24 A, then transfer power. Check the maintenance note in Stores for a fault report.',
  ],
  radio: [
    'Relay  /  RX-6',
    'Carrier recovery',
    'Tune to the frequency logged in Records. Adjust phase until the amber trace matches the mint reference.',
  ],
  gate: [
    'Access  /  Interlock 04',
    'Security gate',
    'Enter the four digits recovered from the Relay transmission.',
  ],
  lab: [
    'Lab  /  Audiometry',
    'Echo response',
    'Watch and listen. Repeat each set of four tones in order using the pads or keys 1–4.',
  ],
  isolation: [
    'Isolation  /  Array 16',
    'Signal suppression',
    'Switch off all sixteen lamps. Each press flips that lamp and its neighbors above, below, left and right.',
  ],
}

const two = (n) => String(n).padStart(2, '0')
const make = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')

export function puzzle(id, ui) {
  const [section, title, text] = terminals[id].map((s) => t(s))
  ui.show(`<style>${css}</style><section class="panel machine" tabindex="-1" aria-label="${title}">
    <div class="eyebrow">${section}</div><h2>${title}</h2><p>${text}</p>
    <div class="instrument"></div><div class="notice" role="status"></div>
    <footer><button class="flat back"><kbd>Esc</kbd>${t('Leave')}</button>
    <button class="flat reset">${t('Reset')}</button><button class="flat hint">${t('Hint')}</button></footer></section>`)
  const overlay = document.getElementById('overlay')
  const root = overlay.querySelector('.machine')
  const $ = (selector) => root.querySelector(selector)
  const all = (selector) => Array.from(root.querySelectorAll(selector))
  let done = false
  const live = () => !done && root.isConnected && !overlay.hidden
  const solve = () => {
    if (!live()) return
    done = true
    ui.solve(id)
  }
  const say = (text, good = false) => {
    $('.notice').textContent = t(text)
    $('.notice').classList.toggle('good', good)
  }
  const action = (label, click) => {
    const b = document.createElement('button')
    b.className = 'btn primary'
    b.textContent = t(label)
    b.onclick = click
    $('footer').append(b)
    return b
  }
  const hints = (...list) => {
    let i = 0
    $('.hint').onclick = () => {
      ui.play('click')
      say(list[Math.min(list.length - 1, i++)])
    }
  }
  const device = $('.instrument')
  $('.back').onclick = () => {
    done = true
    ui.close()
  }
  root.focus({ preventScroll: true })

  if (id === 'power') {
    const load = [3, 5, 7, 8, 9, 11],
      labels = ['I', 'II', 'III', 'IV', 'V', 'VI']
    device.innerHTML = `
      <div class="glass">
        <div class="inline"><span class="minor">${t('Bus load')}</span><span class="measure"></span></div>
        <div class="meter">${make(30, () => '<i></i>')}</div>
      </div>
      <div class="breakers">${make(
        6,
        (i) => `<button class="breaker" aria-pressed="false">
        <small>${labels[i]}</small><span class="lever"></span>${load[i]} A</button>`,
      )}</div>`
    const switches = all('.breaker'),
      bars = all('.meter i')
    const on = (b) => b.getAttribute('aria-pressed') === 'true'
    let sum
    function display() {
      sum = switches.reduce((a, b, i) => a + (on(b) ? load[i] : 0), 0)
      bars.forEach((bar, i) => bar.classList.toggle('lit', i < sum))
      $('.measure').textContent = two(sum) + ' / 24 A'
      $('.measure').classList.toggle('fault', sum > 24)
      say(
        sum > 24
          ? 'Overload. Reduce the load before transfer.'
          : sum === 24
            ? '24 A reached. Check for faults before transfer.'
            : t('Transfer inhibited. Add {n} A.', { n: 24 - sum }),
      )
    }
    switches.forEach(
      (b) =>
        (b.onclick = () => {
          ui.play('switch')
          b.setAttribute('aria-pressed', String(!on(b)))
          display()
        }),
    )
    $('.reset').onclick = () => {
      ui.play('switch')
      switches.forEach((b) => b.setAttribute('aria-pressed', 'false'))
      display()
    }
    hints(
      'Check the breaker note in Stores.',
      'Keep IV off. The safe combination uses four breakers.',
      'Close I, II, III and V. Leave IV and VI open.',
    )
    action('Transfer', () => {
      if (on(switches[3])) {
        switches[3].setAttribute('aria-pressed', 'false')
        display()
        say('Ground fault. IV tripped. Leave it off.')
        ui.play('error')
      } else if (sum !== 24) {
        display()
        ui.play('error')
      } else solve()
    })
    display()
  }

  if (id === 'radio') {
    const spec = [
      ['Carrier', 820, 940, 1, 820],
      ['Phase', 0, 345, 15, 300],
    ]
    device.innerHTML = `
      <div class="glass">
        <div class="inline"><span class="measure frequency"></span><span class="measure phase"></span></div>
        <canvas class="scope" width="920" height="224"></canvas>
        <div class="inline minor"><span class="amber">${t('Receiver')}</span><span class="match"></span><span class="good">${t('Reference')}</span></div>
      </div>
      ${spec
        .map(
          ([
            name,
            min,
            max,
            step,
            value,
          ]) => `<div class="tuner"><span class="knob" aria-hidden="true"></span>
        <label class="minor" for="rx-${name}">${t(name)}</label>
        <button class="key" aria-label="Decrease ${name}">−</button>
        <input id="rx-${name}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">
        <button class="key" aria-label="Increase ${name}">+</button></div>`,
        )
        .join('')}`
    const inputs = all('input'),
      knobs = all('.knob')
    let frequency,
      phase,
      error,
      lastTone = -1000
    function tune(sound = true) {
      frequency = +inputs[0].value
      phase = +inputs[1].value
      const freqGap = Math.abs(frequency - 876)
      const phaseGap = Math.abs(phase - 120)
      error = Math.min(1, freqGap / 16)
      $('.frequency').textContent = (frequency / 10).toFixed(1) + ' MHz'
      $('.phase').textContent = phase + '°'
      const score = Math.round(100 * (1 - 0.78 * error) * (1 - Math.min(phaseGap, 360 - phaseGap) / 360))
      $('.match').textContent = t('{n}% match', { n: score })
      knobs.forEach((knob, i) => {
        const input = inputs[i]
        const pos = (input.value - input.min) / (input.max - input.min)
        knob.style.transform = `rotate(${pos * 288 - 144}deg)`
      })
      say(
        freqGap
          ? 'Searching for carrier…'
          : phaseGap
            ? 'Carrier found. Adjust the phase.'
            : 'Traces aligned. Ready to lock.',
        !freqGap,
      )
      const now = performance.now()
      if (sound && (now - lastTone > 138 || score === 100)) {
        ui.play('tone', 180 + score * 4.23)
        lastTone = now
      }
    }
    all('.tuner').forEach((row, i) => {
      const input = inputs[i],
        knob = knobs[i]
      const move = (value) => {
        const [, min, max] = spec[i]
        input.value = i === 1 ? (value + 360) % 360 : Math.min(max, Math.max(min, value))
        tune()
      }
      input.oninput = () => tune()
      row
        .querySelectorAll('button')
        .forEach((b, j) => (b.onclick = () => move(+input.value + (j ? 1 : -1) * input.step)))
      knob.onpointerdown = (e) => {
        knob.setPointerCapture(e.pointerId)
        const start = +input.value
        knob.onpointermove = (p) => {
          const travel = p.clientX - e.clientX + e.clientY - p.clientY
          move(start + Math.round(travel / (i ? 6 : 2)) * input.step)
        }
      }
      knob.onlostpointercapture = () => {
        knob.onpointermove = null
      }
    })
    const canvas = $('.scope'),
      g = canvas.getContext('2d')
    const w = canvas.width,
      h = canvas.height
    let prev = -100
    function sweep(t) {
      if (!live()) return
      requestAnimationFrame(sweep)
      if (t - prev < 36) return
      prev = t
      g.clearRect(0, 0, w, h)
      for (let i = 0; i < 2; i++) {
        const delta = i ? ((phase - 120) * Math.PI) / 180 : 0
        const drift = i ? (frequency - 876) * 0.026 : 0
        g.strokeStyle = g.shadowColor = i ? '#ffb248' : '#87e3d4'
        g.shadowBlur = 7
        g.lineWidth = i ? 3 : 5
        g.beginPath()
        for (let x = 0; x <= w; x += 2) {
          const a = (x / w) * (Math.PI * 8 + drift * 5) - t * 0.0015 + delta
          const noise = i ? (Math.random() - 0.5) * error * 0.53 : 0
          const y = h * (0.5 + 0.325 * (Math.sin(a) + 0.21 * Math.sin(a * 2) + noise))
          g.lineTo(x, y)
        }
        g.stroke()
      }
    }
    $('.reset').onclick = () => {
      inputs.forEach((input, i) => (input.value = spec[i][4]))
      tune()
    }
    hints(
      'Consult the frequency log in Records.',
      'Set the carrier to 87.6 MHz. Fine-tune with + and −.',
      'Lock at 87.6 MHz and 120°.',
    )
    action('Lock', () => {
      if (frequency === 876 && phase === 120) solve()
      else {
        ui.play('error')
        say(
          frequency !== 876
            ? 'No carrier. Check the frequency log in Records.'
            : 'Phase mismatch. Align the traces.',
        )
      }
    })
    tune(false)
    requestAnimationFrame(sweep)
  }

  if (id === 'gate') {
    const key = (label, path) =>
      `<button class="key ${label}" aria-label="${label}"><svg viewBox="0 0 24 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="${path}"/></svg></button>`
    device.innerHTML = `<div class="glass"><div class="digits"></div></div><div class="keypad">
      ${make(9, (i) => `<button class="key">${i + 1}</button>`)}
      ${key('delete', 'M2 10 8 3h14v14H8ZM11 7l6 6m0-6-6 6')}
      <button class="key">0</button>${key('enter', 'M21 3v9H4m5-5-5 5 5 5')}</div>`
    let code = ''
    function draw() {
      $('.digits').innerHTML = make(4, (i) => `<span>${code[i] ?? '–'}</span>`)
      say(code.length === 4 ? 'Press Enter to verify.' : 'Waiting for access code.')
    }
    function press(k) {
      if (k === 'Enter') {
        if (code === '1904') return solve()
        const short = code.length < 4
        if (!short) code = ''
        draw()
        ui.play('error')
        return say(short ? 'Enter four digits.' : 'Access denied. Check the Relay transmission.')
      }
      if (k === 'Backspace') code = code.slice(0, -1)
      else if (code.length < 4) code += k
      else return
      ui.play('tone', 280 + (+k || 0) * 31)
      draw()
    }
    all('.keypad button').forEach(
      (b, i) => (b.onclick = () => press(i === 9 ? 'Backspace' : i === 11 ? 'Enter' : b.textContent)),
    )
    root.onkeydown = (e) => {
      if (/^\d$|^Backspace$|^Enter$/.test(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) press(e.key)
      }
    }
    $('.reset').onclick = () => {
      code = ''
      draw()
      ui.play('click')
    }
    hints(
      'Recover the four-digit transmission at the Relay.',
      'Read the digits in the order received, including the zero.',
      'The access code is 1 9 0 4.',
    )
    draw()
  }

  if (id === 'lab') {
    const tones = [242, 324, 407, 544]
    const rounds = [
      [1, 3, 2, 4],
      [4, 2, 1, 3],
      [3, 1, 1, 4],
    ]
    const trace = (i) =>
      make(101, (n) => n + ',' + (20 - 14 * Math.sin((n * (i + 1) * Math.PI) / 50)).toFixed(1) + ' ')
    device.innerHTML = `
      <div class="glass">
        <div class="inline"><span class="round minor"></span><span class="status"></span></div>
        <div class="rack"></div>
      </div>
      <div class="pads">${make(
        4,
        (i) => `<button class="pad">
        <span>0${i + 1}</span><svg viewBox="0 0 100 40"><polyline points="${trace(i)}"/></svg>
        <small class="minor">${tones[i]} Hz</small></button>`,
      )}</div>`
    const pads = all('.pad')
    let round = 0,
      input = [],
      stage,
      generation = 0,
      help = 0
    const wait = (ms, fn) => {
      const ticket = generation
      setTimeout(() => {
        if (live() && ticket === generation) fn()
      }, ms)
    }
    const play = action('Start test', listen)
    function display(next, text, ready = false) {
      stage = next
      $('.round').textContent = t('Trial {n} / 03', { n: two(round + 1) })
      $('.status').textContent = t(stage.toUpperCase())
      $('.rack').innerHTML = make(
        4,
        (i) => `<span class="${input[i] ? 'filled' : ''}">${input[i] || '·'}</span>`,
      )
      play.disabled = next === 'Listen' || next === 'Matched'
      play.textContent = t(next === 'Ready' ? 'Start test' : 'Replay')
      pads.forEach((p) => p.setAttribute('aria-disabled', String(next !== 'Repeat')))
      say(text, ready)
    }
    function flash(key) {
      const p = pads[key - 1]
      const token = +p.dataset.light + 1 || 1
      p.dataset.light = token
      p.classList.add('lit')
      ui.play('tone', tones[key - 1])
      wait(stage === 'Listen' ? 385 : 180, () => {
        if (+p.dataset.light === token) p.classList.remove('lit')
      })
    }
    function clear() {
      generation++
      pads.forEach((p) => p.classList.remove('lit'))
      input = []
    }
    function listen() {
      clear()
      // Keep numeric input alive after the replay button disables itself.
      root.focus({ preventScroll: true })
      display('Listen', 'Memorize the four illuminated pads.')
      rounds[round].forEach((key, i) => wait(250 + i * 610, () => flash(key)))
      wait(2630, () => display('Repeat', 'Your turn. Repeat the sequence.', true))
    }
    function press(k) {
      if (stage !== 'Repeat') return
      flash(k)
      if (rounds[round][input.length] !== k) {
        input = []
        display('Repeat', 'Mismatch. Start this sequence again or press Replay.')
        ui.play('error')
        return
      }
      input.push(k)
      if (input.length < 4) return display('Repeat', 'Your turn. Repeat the sequence.', true)
      if (round === 2) return solve()
      display('Matched', 'Sequence accepted. Next trial incoming.', true)
      wait(830, () => {
        round++
        help = 0
        listen()
      })
    }
    pads.forEach((p, i) => (p.onclick = () => press(i + 1)))
    root.onkeydown = (e) => {
      if (/^[1-4]$/.test(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) press(+e.key)
      }
    }
    $('.hint').onclick = () => {
      ui.play('click')
      const seq = rounds[round]
      say(
        help++
          ? t('Sequence  /  {s}', { s: seq.join('   ') })
          : t('This sequence starts with {a} then {b}.', { a: seq[0], b: seq[1] }),
      )
    }
    $('.reset').onclick = () => {
      clear()
      round = help = 0
      display('Ready', 'Press Start test when ready.')
    }
    $('.reset').onclick()
  }

  if (id === 'isolation') {
    // A click XORs a five-lamp cross. Search outward from the dark board once.
    // Any reached state can then move one step closer by reversing its last click.
    const masks = Array.from(
      { length: 16 },
      (_, i) =>
        (1 << i) |
        (i % 4 ? 1 << (i - 1) : 0) |
        (i % 4 < 3 ? 1 << (i + 1) : 0) |
        (i > 3 ? 1 << (i - 4) : 0) |
        (i < 12 ? 1 << (i + 4) : 0),
    )
    const route = new Map([[0, -1]])
    for (const [state] of route)
      masks.forEach((m, i) => {
        if (!route.has(state ^ m)) route.set(state ^ m, i)
      })
    let state
    const cell = (i) => 'ABCD'[i % 4] + (1 + Math.floor(i / 4))
    device.innerHTML = `<div class="glass inline"><span class="minor">${t('Active channels')}</span><span class="count"></span></div>
      <div class="matrix">${make(16, (i) => `<button aria-label="Lamp ${cell(i)}" class="lamp"></button>`)}</div>`
    const lamps = all('.lamp')
    function display() {
      let count = 0
      lamps.forEach((b, i) => {
        const on = !!(state & (1 << i))
        count += +on
        b.setAttribute('aria-pressed', String(on))
        b.classList.remove('target')
      })
      $('.count').textContent = two(count) + ' / 16'
      say('Hover over a lamp to preview its neighbors.')
    }
    lamps.forEach((b, i) => {
      b.onmouseenter = () =>
        lamps.forEach((n, j) => n.classList.toggle('neighbor', i !== j && !!(masks[i] & (1 << j))))
      b.onmouseleave = () => lamps.forEach((n) => n.classList.remove('neighbor'))
      b.onclick = () => {
        state ^= masks[i]
        ui.play('switch')
        display()
        if (!state) solve()
      }
    })
    $('.hint').onclick = () => {
      const key = route.get(state)
      ui.play('click')
      lamps[key].classList.add('target')
      say('Press the outlined lamp. Ask for another hint after each move.', true)
    }
    $('.reset').onclick = () => {
      state = 0x6e9a
      display()
    }
    $('.reset').onclick()
  }
}
