import { regions } from './layout.js'
// The air plant, the carrier and the voice all share a slightly detuned 50 Hz fundamental.
// No files are streamed. Even the room response is made at the device's sample rate.
const clamp = (n) => Math.min(1, Math.max(0, n))
const rand = (lo, hi) => lo + (hi - lo) * Math.random()
const rooms = {
  //          fan speed, air level, reflected level, exposed mains
  Ward: [49.4, 0.7, 0.34, 0.5],
  Spine: [50.2, 0.92, 0.56, 0.84],
  Plant: [48.7, 1.5, 0.42, 1.8],
  Stores: [46.4, 0.52, 0.23, 0.32],
  Relay: [50.0, 0.6, 0.44, 1.7],
  Records: [47.3, 0.38, 0.19, 0.68],
  Isolation: [45.2, 0.24, 0.58, 0.18],
  Receiver: [50.6, 0.64, 0.68, 1.5],
  Lab: [49.0, 0.9, 0.47, 0.72],
  Rescue: [51.1, 1.1, 0.52, 1.2],
  Hub: [50.4, 1.0, 0.66, 0.9],
  Canteen: [47.9, 0.62, 0.38, 0.55],
  Pump: [44.8, 1.7, 0.5, 1.4],
  Tunnel: [43.6, 0.45, 0.2, 0.15],
}

function reflections(ctx) {
  const rate = ctx.sampleRate
  const ir = ctx.createBuffer(2, Math.floor(1.86 * rate), rate)
  for (let ear = 0; ear < 2; ++ear) {
    const channel = ir.getChannelData(ear)
    let air = 0,
      energy = 0
    for (let i = 0; i < channel.length; ++i) {
      const t = i / rate
      // The late field loses high frequencies as it decays.
      air += ((rand(-1, 1) - air) * 0.79) / (1 + 5 * t)
      const sample = air * clamp((t - 0.025) * 33) * Math.exp(-4.6 * t)
      channel[i] = sample
      energy += sample * sample
    }
    const norm = 0.91 / Math.sqrt(energy)
    for (let i = 0; i < channel.length; ++i)
      channel[i] *= norm
      // Distinct lateral reflections off the two tile walls and the far bulkhead.
    ;[0.015, 0.023, 0.038, 0.068, 0.104].forEach((t, n) => {
      channel[Math.floor((t + 0.003 * ((ear + n) % 2)) * rate)] += 0.39 * (-0.77) ** n
    })
  }
  return ir
}

export class Soundscape {
  constructor() {
    this.level = 0.8
    this.paused = false
    this.time = this.phase = this.distance = 0
    this.nextPulse = 0
    this.nextAmbient = 9
    this.alt = 1
  }

  start() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return
      const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }))
      this.master = this._gain(ctx.destination, 0)
      const limit = ctx.createDynamicsCompressor()
      limit.threshold.value = -12
      limit.knee.value = 9
      limit.ratio.value = 7
      limit.attack.value = 0.003
      limit.release.value = 0.18
      limit.connect(this.master)
      this.bus = this._gain(limit, 1)
      const room = ctx.createConvolver()
      room.normalize = false
      room.buffer = reflections(ctx)
      this.return = this._gain(this.bus, 0.4)
      room.connect(this.return)
      this.room = room
      this.noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 4.931), ctx.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let n = 0; n < data.length; n++) data[n] = rand(-1, 1)
      this._ambience()
    }
    this.pause(false)
  }

  volume(v) {
    this.level = clamp(v)
    if (this.ctx && !this.paused)
      this.master.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.025)
  }

  pause(paused) {
    this.paused = paused
    if (!this.ctx) return
    const ctx = this.ctx
    clearTimeout(this.sleep)
    if (!paused && ctx.state !== 'running') ctx.resume().catch(() => {})
    this.master.gain.setTargetAtTime(paused ? 0 : this.level, ctx.currentTime, paused ? 0.025 : 0.055)
    if (paused)
      this.sleep = setTimeout(() => {
        if (this.paused) ctx.suspend().catch(() => {})
      }, 170)
  }

  _gain(to, level) {
    const g = this.ctx.createGain()
    g.gain.value = level
    g.connect(to)
    return g
  }

  _pan(to, x, y, z) {
    const p = this.ctx.createPanner()
    p.panningModel = 'HRTF'
    p.distanceModel = 'inverse'
    p.refDistance = 2
    p.rolloffFactor = 0.68
    p.setPosition(x, y, z)
    p.connect(to)
    return p
  }

  _source(dest, type, hz, q) {
    const ctx = this.ctx
    if (!q) {
      const osc = ctx.createOscillator()
      osc.type = type
      osc.frequency.value = hz
      osc.connect(dest)
      return [osc, osc.frequency]
    }
    const source = ctx.createBufferSource()
    const filter = ctx.createBiquadFilter()
    source.buffer = this.noise
    source.loop = true
    filter.type = type
    filter.frequency.value = hz
    filter.Q.value = q
    source.connect(filter)
    filter.connect(dest)
    return [source, filter.frequency]
  }

  _ambience() {
    const ctx = this.ctx
    const bed = (this.bed = this._gain(this.bus, 0))
    const layer = (hz, q, pan, type = q ? 'bandpass' : 'sine', output = bed) => {
      if (pan) {
        const p = ctx.createStereoPanner()
        p.pan.value = pan
        p.connect(output)
        output = p
      }
      const amp = this._gain(output, 0)
      const [src, freq] = this._source(amp, type, hz, q)
      if (q) src.start(0, rand(0, 4))
      else src.start()
      return (v, f, slew = 0.24) => {
        amp.gain.setTargetAtTime(v, ctx.currentTime, slew)
        if (f) freq.setTargetAtTime(f, ctx.currentTime, slew * 1.7)
      }
    }
    this.fan = layer(49, 0, -0.12)
    this.rotor = layer(99, 0, 0.32)
    this.vent = layer(167, 0.76, -0.69)
    this.duct = layer(490, 0.95, 0.66)
    this.mains = layer(151, 0, -0.35, 'triangle')
    this.wire = layer(2420, 3.6, 0.41)
    this.wolf = layer(73, 0, 0.26)
    this.carrier = layer(595, 0, -0.27)
    this.lungs = layer(610, 0.76, 0, 'bandpass', this.bus)
    this.mouth = layer(1328, 1.7, 0, 'bandpass', this.bus)
    const head = (this.head = this._pan(this.bus, 0, 1.7, 0))
    head.connect(this._gain(this.room, 0.76))
    // Walls and closed doors take the top off its breathing.
    const wall = (this.wall = ctx.createBiquadFilter())
    wall.type = 'lowpass'
    wall.frequency.value = 9000
    wall.connect(head)
    this.growl = layer(53, 0, 0, 'triangle', wall)
    this.rasp = layer(350, 2.1, 0, 'bandpass', wall)
    this.teeth = layer(1780, 4.5, 0, 'bandpass', wall)
  }

  update(dt, s) {
    if (!this.ctx || this.paused) return
    const { x, z, yaw, ex, ez, mode } = s
    const l = this.ctx.listener
    l.setPosition(x, s.y ?? 1.6, z)
    l.setOrientation(-Math.sin(yaw), 0, -Math.cos(yaw), 0, 1, 0)
    const t = (this.time += dt)
    const active = mode !== 'dormant' && Number.isFinite(ex) && Number.isFinite(ez)
    const dist = active ? Math.hypot(ex - x, ez - z) : Infinity
    const hunt = mode === 'chase'
    this.occluded = !!s.occluded
    if (active) {
      this.head.setPosition(ex, 1.7, ez)
      this.wall.frequency.setTargetAtTime(s.occluded ? 720 : 9000, this.ctx.currentTime, 0.12)
      const d = Math.hypot(ex - this.prevX, ez - this.prevZ)
      if (d < 2 && dist < 18) this.distance += d
      // One foot lands every half period of the rig's 3.54 rad/m gait.
      const stride = Math.PI / 3.54
      if (this.distance > stride) {
        this.distance %= stride
        if (hunt || (!s.quiet && Math.random() < 0.58)) this.play('tread', ex, ez, hunt ? 1.08 : 0.8)
      }
    }
    this.prevX = ex
    this.prevZ = ez
    // Motion is tracked every frame. The continuous beds interpolate at 20 Hz.
    if (this.nextTick > t) return
    const tick = t - (this.lastTick ?? 0)
    this.lastTick = t
    this.nextTick = t + 0.05
    const stress = clamp(s.tension || 0)
    const exertion = clamp(1 - (s.stamina ?? 1))
    const [base, flow, wet, buzz] = rooms[regions[s.zone]?.sound] || rooms[s.zone] || rooms.Spine
    const amp = s.power ? 1 : 0.29
    const motion = Math.sin(t * 0.48 + Math.sin(t * 0.21))
    const emergency = s.finale ? 1 : 0
    const now = this.ctx.currentTime
    this.return.gain.setTargetAtTime(wet, now, 0.52)
    this.bed.gain.setTargetAtTime(s.quiet ? 0.013 : 1, now, s.quiet ? 0.17 : 0.79)
    this.fan(0.025 + 0.015 * amp, base + 0.24 * motion)
    this.rotor(0.009 + 0.012 * amp, 2 * base + 1.7 + 0.9 * motion)
    this.vent(flow * (0.092 + 0.036 * amp + 0.017 * motion), base * 3.65 + 24 * motion)
    this.duct(flow * (0.047 + 0.02 * amp - 0.008 * motion), 494 - 91 * motion)
    this.mains(0.013 * buzz * amp, 150.3 + 0.3 * Math.sin(t * 0.18))
    this.wire(0.012 * buzz * amp * (0.61 + 0.35 * Math.sin(t * 3.1)), 2270 + motion * 400)
    this.wolf(0.03 * stress ** 2 + 0.018 * emergency, 74 - stress * 7 + motion * 0.35)
    this.carrier(
      (0.006 * stress + 0.013 * emergency) * (0.58 + 0.42 * Math.sin(t * 1.4)),
      597 + 4 * motion,
    )

    const breath = clamp(0.42 * stress + exertion + (s.moving && s.sprint ? 0.33 : 0))
    this.phase = (this.phase + tick * (0.2 + 0.42 * breath)) % 1
    const inhale = this.phase < 0.36
    const curve = Math.sin(Math.PI * (inhale ? this.phase / 0.36 : clamp((this.phase - 0.4) / 0.55))) ** 2
    const lungs = (0.021 + 0.122 * breath) * curve * (s.crouch && !hunt ? 0.57 : 1)
    this.lungs(lungs, inhale ? 803 : 459, 0.052)
    this.mouth(lungs * 0.57, inhale ? 1760 : 1145, 0.05)
    const pulse = clamp((Math.max(stress, exertion * 0.93) - 0.46) * 1.9)
    if (pulse > 0 && t >= this.nextPulse) {
      this.play('heart', undefined, undefined, pulse * 0.96)
      this.nextPulse = t + 0.86 - pulse * 0.44
    }

    const proximity =
      clamp((20 - dist) / 12) * (hunt ? 1.45 : s.quiet ? 0.04 : mode === 'watch' ? 0.39 : 0.8)
    const throat = 0.59 + 0.4 * Math.sin(t * 2.95 + 3 * motion)
    this.growl(proximity * (0.035 + 0.04 * throat), 49 + throat * (hunt ? 19 : 8), 0.09)
    this.rasp(proximity * (0.21 + 0.24 * throat), 329 + 87 * Math.sin(t * 5.4), 0.09)
    this.teeth(proximity * 0.14 * throat, 1690 + 414 * Math.sin(t * 3.8), 0.066)
    if (t > this.nextAmbient && !s.quiet && !hunt) {
      const angle = rand(0, 2 * Math.PI),
        r = rand(4, 12)
      const roll = Math.random()
      this.play(
        roll < 0.42 ? 'drip' : roll < 0.7 ? 'static' : 'groan',
        x + r * Math.cos(angle),
        z + r * Math.sin(angle),
      )
      this.nextAmbient = t + rand(10, 25) - 6 * stress
    }
  }

  play(name, x, z, value = 1) {
    if (!this.ctx || this.paused) return
    const ctx = this.ctx
    // The simulation freezes on these screens. Let the cue and its tail play alone.
    if (name === 'death' || name === 'ending') {
      this.bed.gain.setTargetAtTime(0, ctx.currentTime, 0.19)
      for (const layer of [this.lungs, this.mouth, this.growl, this.rasp, this.teeth]) layer(0, 0, 0.083)
      this.nextTick = this.distance = 0
      this.prevX = this.prevZ = undefined
    }
    const at = ctx.currentTime + 0.006
    const spatial = Number.isFinite(x) && Number.isFinite(z)
    const foot = ['step', 'tread', 'echo', 'drip'].includes(name)
    let out = this.bus
    if (spatial) {
      const pan = this._pan(this.bus, x, foot ? 0.08 : name === 'crawl' || name === 'drop' ? 3.75 : 1.47, z)
      const distance = Math.hypot(x - ctx.listener.positionX.value, z - ctx.listener.positionZ.value)
      const damping = ctx.createBiquadFilter()
      damping.frequency.value = 13000 / (1 + 0.19 * distance)
      // Its footfalls arrive through the structure when it is out of sight.
      if (name === 'tread' && this.occluded) damping.frequency.value = Math.min(damping.frequency.value, 900)
      damping.connect(pan)
      out = damping
    } else if (name === 'step') {
      const pan = ctx.createStereoPanner()
      pan.pan.value = (this.alt *= -1) * 0.13
      pan.connect(out)
      out = pan
    }
    const level = name === 'tone' ? 1 : Math.min(2, Math.max(0, value))
    const channel = this._gain(out, level)
    const space = ['echo', 'impact', 'whisper', 'broadcast', 'ending', 'repel', 'rumble', 'groan', 'bang', 'alarm', 'drop'].includes(
      name,
    )
    // Feed the return after distance attenuation. Close foley gets less of the room.
    if (name !== 'heart' && name !== 'click') {
      const send = this._gain(this.room, space ? 1.35 : spatial ? 0.67 : 0.27)
      if (spatial) {
        const distance = Math.hypot(x - ctx.listener.positionX.value, z - ctx.listener.positionZ.value)
        send.gain.value /= 1 + 0.19 * Math.max(0, distance - 2)
      }
      channel.connect(send)
    }

    // Each voice specifies a starting pitch (or noise pass band), peak, duration,
    // attack, onset, final pitch and optional filter Q. Durations in seconds.
    const voice = (hz, peak, duration, rise, offset, end, type, q, hold) => {
      const env = this._gain(channel, 0)
      const [src, freq] = this._source(env, type, hz, q)
      const start = at + offset
      if (end !== hz) {
        freq.setValueAtTime(hz, start)
        freq.exponentialRampToValueAtTime(end, start + duration)
      }
      env.gain.setValueAtTime(0, start)
      env.gain.linearRampToValueAtTime(peak, start + rise)
      if (hold) env.gain.setValueAtTime(peak, start + rise + hold)
      env.gain.exponentialRampToValueAtTime(0.00008, start + duration)
      if (q) src.start(start, rand(0, 4))
      else src.start(start)
      src.stop(start + duration + 0.01)
    }
    const note = (hz, peak, d, a = 0.003, t = 0, end = hz, shape = 'sine', hold = 0) =>
      voice(hz, peak, d, a, t, end, shape, 0, hold)
    const air = (hz, peak, d, a = 0.003, t = 0, end = hz, q = 0.84) =>
      voice(hz, peak, d, a, t, end, 'bandpass', q, 0)
    const contact = (t, f = 1) => {
      air(2860 * f, 0.31, 0.066, 0.001, t, 860 * f)
      note(686 * f, 0.08, 0.064, 0.001, t, 229 * f, 'triangle')
    }
    const steel = (t, f = 1) => {
      note(117 * f, 0.24, 0.48, 0.005, t, 41 * f)
      air(316 * f, 0.72, 0.44, 0.002, t, 92)
      ;[218, 369, 789, 1655].forEach((hz, i) => note(hz * f, 0.066 / (i + 1), 1.21 - i * 0.21, 0.004, t))
    }
    const k = rand(0.9, 1.11)
    switch (name) {
      case 'step':
      case 'tread':
      case 'echo': {
        const player = name === 'step'
        const f = k * (player ? (value < 0.7 ? 0.84 : 1) : 0.7)
        const toe = rand(0.066, 0.124)
        note(109 * f, 0.13, 0.22, 0.006, 0, 46 * f)
        air(260 * f, 0.76, 0.28, 0.004, 0, 124)
        air(913 * f, 0.21, 0.134, 0.004, 0, 470 * f)
        air(623 * f, 0.33, 0.22, 0.015, toe, 285 * f)
        air(2455 * f, 0.097, 0.18, 0.018, toe + 0.022, 1474 * f)
        if (!player) {
          air(2020, 0.17, 0.58, 0.13, toe, 619, 1.83)
          note(88, 0.09, 0.68, 0.014, toe, 39)
        }
        break
      }
      case 'door':
        contact(0, 0.74)
        steel(0.072, 0.88)
        air(1865, 0.26, 1.22, 0.12, 0.08, 520)
        air(340, 0.62, 1.07, 0.37, 0.1, 138, 1.7)
        note(89, 0.065, 0.8, 0.24, 0.12, 151, 'triangle', 0.19)
        steel(0.83, 1.06)
        contact(0.91)
        break
      case 'locked':
        contact(0)
        note(108, 0.095, 0.36, 0.008, 0.04, 99, 'triangle', 0.16)
        air(431, 0.52, 0.19, 0.004, 0.075, 191)
        contact(0.24, 0.61)
        break
      case 'flash':
      case 'switch':
        contact(0, name === 'flash' ? 1.83 : 0.75)
        contact(0.053, name === 'flash' ? 1.15 : 0.45)
        if (name === 'switch') air(426, 0.67, 0.19, 0.004, 0.056, 162)
        break
      case 'pickup':
        air(1576, 0.21, 0.45, 0.068, 0, 482)
        contact(0.086, 1.43)
        note(603, 0.051, 0.53, 0.012, 0.144)
        note(904, 0.033, 0.91, 0.007, 0.238)
        break
      case 'paper':
        for (let i = 0; i < 5; i++) air(rand(1150, 3480), rand(0.079, 0.169), 0.24, 0.038, 0.033 * i, 778)
        break
      case 'click':
        air(2660, 0.142, 0.046, 0.002, 0, 839)
        note(1207, 0.037, 0.06)
        break
      case 'error':
        for (const t of [0, 0.147]) {
          note(174, 0.106, 0.16, 0.006, t, 159, 'triangle', 0.07)
          note(185, 0.067, 0.17, 0.005, t, 169)
        }
        break
      case 'success':
        contact(0)
        ;[402, 603, 804].forEach((hz, i) => note(hz, 0.058, 0.87, 0.009, 0.078 + 0.106 * i))
        break
      case 'terminal':
        contact(0)
        air(488, 0.26, 0.71, 0.091, 0.032, 3755)
        note(70, 0.097, 1.12, 0.14, 0.05, 149, 'triangle')
        note(1206, 0.039, 0.44, 0.007, 0.32, 1206, 'sine', 0.071)
        break
      case 'power':
        steel(0, 0.81)
        steel(0.23, 1.16)
        air(126, 0.84, 3.7, 0.51, 0.18, 1097)
        for (let i = 1; i <= 4; ++i) {
          note(30 * i, 0.143 / i, 4.7, 0.95, 0.23, 50 * i, 'triangle', 0.48)
          contact(0.33 * i, 0.52 + i * 0.33)
        }
        break
      case 'whisper':
        // Three shifting formants shape a breath into half-formed syllables.
        for (const [t, a, b, c] of [
          [0, 380, 2170, 2940],
          [0.34, 692, 1247, 2470],
          [0.68, 312, 961, 2210],
        ]) {
          air(a * k, 0.64, 0.75, 0.14, t, b / 3, 2.7)
          air(b * k, 0.35, 0.71, 0.08, t, b * 0.78, 5)
          air(c * k, 0.29, 0.62, 0.106, t, 1823, 6.2)
          note(89 * k, 0.031, 0.66, 0.13, t, 58, 'triangle')
        }
        air(5200, 0.096, 0.91, 0.24, 0.84, 997)
        break
      // Loose props. value is how hard it landed.
      case 'hit-card':
        note(96 * k, 0.16, 0.16, 0.003, 0, 52)
        air(420 * k, 0.5, 0.12, 0.002, 0, 160, 1.1)
        air(1900 * k, 0.07, 0.06, 0.001, 0.004, 900)
        break
      case 'hit-tin':
        contact(0, 1.3 * k)
        ;[540, 1210, 2330, 3710].forEach((hz, i) => note(hz * k, 0.05 / (i + 1), 0.32 - i * 0.05, 0.001, 0))
        air(2600 * k, 0.2, 0.09, 0.001, 0, 1400)
        break
      case 'hit-glass':
        ;[1870, 3120, 4460].forEach((hz, i) => note(hz * k, 0.05 / (i + 1), 0.45 - i * 0.08, 0.001, 0))
        air(5200, 0.11, 0.05, 0.001, 0, 3000)
        break
      case 'hit-plastic':
        air(1500 * k, 0.24, 0.05, 0.001, 0, 700)
        note(420 * k, 0.04, 0.07, 0.001, 0, 300, 'triangle')
        break
      case 'hit-heavy':
        note(70 * k, 0.3, 0.5, 0.004, 0, 38)
        steel(0, k * 0.9)
        air(300, 0.5, 0.3, 0.003, 0, 120)
        break
      case 'shatter':
        for (let i = 0; i < 9; i++) note(rand(2100, 5600), rand(0.02, 0.05), rand(0.2, 0.6), 0.001, rand(0, 0.12))
        for (let i = 0; i < 5; i++) air(rand(3000, 7000), rand(0.15, 0.3), rand(0.08, 0.25), 0.001, rand(0, 0.18), 1500)
        note(160, 0.08, 0.2, 0.002, 0, 90)
        break
      case 'drawer':
        contact(0, 0.6)
        air(700, 0.4, 0.34, 0.05, 0.02, 420, 2.4)
        air(2300, 0.08, 0.3, 0.05, 0.02, 1700, 3)
        contact(0.33, 0.5)
        break
      case 'cabinet':
        note(380 * k, 0.03, 0.55, 0.12, 0, 520, 'sawtooth')
        air(1100, 0.12, 0.45, 0.1, 0.02, 1600, 6)
        contact(0.5, 0.8)
        break
      case 'grab':
        air(900, 0.18, 0.12, 0.004, 0, 400)
        break
      case 'throw':
        air(600, 0.25, 0.22, 0.03, 0, 1800, 1.4)
        break
      case 'impact':
        steel(0, k * 0.71)
        air(805, 0.53, 0.94, 0.015, 0.01, 159)
        note(76, 0.29, 1.7, 0.017, 0.03, 31)
        contact(0.26, 0.76)
        break
      case 'flicker':
      case 'static':
        for (const t of [0, 0.09, 0.3, 0.365, 0.63]) {
          air(rand(1509, 3340), 0.24, rand(0.09, 0.24), 0.004, t, 792)
          note(rand(109, 131), 0.061, 0.116, 0.003, t, 80, 'triangle')
        }
        break
      case 'drip':
        note(892 * k, 0.055, 0.14, 0.002, 0, 2414 * k)
        air(1968, 0.17, 0.16, 0.005, 0, 720)
        note(1435 * k, 0.037, 0.48, 0.006, 0.024)
        break
      case 'repel':
        for (let i = 0; i < 8; ++i) contact(0.076 * i, rand(0.46, 1.85))
        air(1385, 0.64, 1.11, 0.061, 0.023, 4962, 1.96)
        note(831, 0.077, 0.93, 0.082, 0.033, 244, 'triangle')
        note(864, 0.062, 0.97, 0.095, 0.036, 574)
        break
      case 'screech':
        air(479, 0.93, 2.25, 0.163, 0, 1830, 1.09)
        air(758, 0.61, 1.97, 0.186, 0.06, 2073, 4.5)
        ;[192, 221, 313, 711, 755].forEach((f, i) =>
          note(f * k, 0.14 / (1 + i), 2.2, 0.127, i * 0.035, f * 1.75, 'triangle'),
        )
        break
      case 'stinger':
        note(122, 0.21, 1.86, 0.022, 0, 35)
        air(239, 0.97, 1.62, 0.045, 0, 72)
        ;[229, 241, 351, 694].forEach((f, i) =>
          note(f, 0.068 / (1 + i), 2.11, 0.096, 0.034 * i, f * 0.87, 'triangle'),
        )
        break
      case 'death':
        air(310, 1.1, 1.92, 0.046, 0, 83)
        air(1812, 0.48, 1.23, 0.07, 0.024, 162)
        for (const f of [103, 112, 298, 589]) note(f, 0.129, 1.72, 0.012, 0, f * 0.17, 'triangle', 0.27)
        note(54, 0.17, 3.36, 0.14, 0.41, 31)
        break
      case 'broadcast':
        air(2691, 0.17, 4.84, 0.41, 0, 757)
        for (let i = 0; i < 9; i++) {
          const long = i >= 3 && i < 6
          const t = 0.18 + (i < 3 ? i * 0.196 : i < 6 ? 0.86 + (i - 3) * 0.401 : 2.38 + (i - 6) * 0.196)
          note(603, 0.068, long ? 0.362 : 0.16, 0.012, t, 601, 'sine', long ? 0.256 : 0.077)
        }
        break
      case 'ending':
        // The terminal acknowledgement, greatly slowed down, slips out of tune.
        ;[75.375, 150.75, 201, 301.5, 402, 602, 608].forEach((f, i) => {
          note(f, 0.119 / (1 + i * 0.34), 10 - i * 0.58, 1.34, i * 0.47, f * (1 - i * 0.004))
        })
        air(499, 0.22, 9.8, 2.5, 0, 161)
        break
      case 'heart':
        note(82, 0.22, 0.29, 0.015, 0, 37)
        note(104, 0.135, 0.24, 0.012, 0.155, 48)
        air(135, 0.45, 0.28, 0.015, 0, 51)
        break
      case 'drop':
        // A grate swinging down, and something heavy landing on concrete under it.
        steel(0, 1.3 * k)
        for (let i = 0; i < 4; i++) contact(0.03 + i * 0.04, rand(0.8, 1.4))
        note(52 * k, 0.5, 0.9, 0.003, 0.32, 29)
        air(260 * k, 0.9, 0.5, 0.003, 0.32, 90, 1.2)
        air(1700, 0.3, 0.8, 0.05, 0.4, 600, 2)
        break
      case 'locker':
        // Sheet-steel door on a sprung hinge: latch, flex, clank.
        contact(0, 1.2)
        note(212 * k, 0.12, 0.5, 0.004, 0.02, 180, 'triangle')
        ;[340, 690, 1210].forEach((hz, i) => note(hz * k, 0.05 / (i + 1), 0.7 - i * 0.15, 0.004, 0.24))
        contact(0.25, 0.8)
        break
      case 'alarm':
        // Klaxon over the PA as a system comes back: the whole level hears it.
        for (let i = 0; i < 4; i++) {
          note(392, 0.16, 0.55, 0.03, i * 0.7, 330, 'sawtooth')
          note(196, 0.1, 0.55, 0.03, i * 0.7, 165, 'square')
        }
        break
      case 'bang':
        // A body thrown against a steel leaf: the boom, the frame chattering in its track.
        note(58 * k, 0.42, 0.62, 0.003, 0, 31)
        air(420 * k, 0.95, 0.4, 0.002, 0, 110, 1.1)
        steel(0.004, 0.62 * k)
        for (let i = 0; i < 6; i++) contact(0.05 + i * rand(0.025, 0.05), rand(0.4, 0.9))
        break
      case 'pop':
        // A tube dying: the tick of the filament, a ballast thump, a fading whine.
        air(4400, 0.34, 0.05, 0.001, 0, 2100, 2.2)
        note(100, 0.17, 0.28, 0.002, 0.008, 47, 'triangle')
        contact(0.02, 0.72)
        air(1200, 0.2, 0.32, 0.01, 0.03, 300, 1.5)
        note(7600, 0.011, 1.1, 0.02, 0.04, 5100)
        break
      case 'crawl':
        // Weight shifting on sheet-metal ducting: a dull boom, a flex, a drag.
        note(66 * k, 0.24, 0.34, 0.004, 0, 37, 'triangle')
        air(300 * k, 0.75, 0.28, 0.003, 0, 118, 1.4)
        ;[431, 868, 1312].forEach((hz, i) => note(hz * k, 0.04 / (i + 1), 0.55 - i * 0.12, 0.003, 0.012))
        air(1450 * k, 0.17, 0.46, 0.11, 0.06, 640, 2.3)
        break
      case 'rumble':
        // The rock moves a fraction. Long, low, felt more than heard.
        note(31, 0.34, 5.2, 0.9, 0, 24, 'triangle', 1.2)
        note(47, 0.14, 4.4, 0.6, 0.2, 33)
        air(90, 1.05, 5.6, 1.2, 0, 52, 0.9)
        air(260, 0.32, 3.4, 0.7, 0.4, 120, 1.2)
        for (let i = 0; i < 7; i++) contact(0.8 + i * rand(0.2, 0.55), rand(0.35, 0.7))
        steel(1.4, 0.5)
        break
      case 'groan':
        // Steel under load somewhere in the walls: a slow resonant bend.
        for (const [hz, to, peak] of [
          [143, 118, 0.07],
          [287, 229, 0.045],
          [431, 352, 0.028],
        ])
          note(hz * k, peak, 2.6, 0.7, 0, to * k, 'sawtooth', 0.8)
        air(210 * k, 0.5, 2.8, 0.9, 0, 160, 6)
        air(640 * k, 0.24, 2.4, 0.8, 0.2, 470, 8)
        break
      case 'blink':
        // A relay drops out and catches again. The mains hum dips with it.
        contact(0, 0.56)
        note(100, 0.12, 0.2, 0.003, 0, 47, 'triangle')
        air(3300, 0.15, 0.08, 0.002, 0.012, 1100, 2.4)
        contact(0.13, 0.82)
        note(150, 0.05, 0.26, 0.02, 0.13, 150, 'triangle')
        break
      case 'buzz': {
        // Arcing in a fluorescent ballast: irregular bursts locked to the 50 Hz mains.
        let t = 0
        for (let i = 0; i < 3 + Math.floor(rand(0, 4)); i++) {
          const d = rand(0.03, 0.11)
          air(rand(3600, 7000), 0.2, d, 0.002, t, 2100, 3.2)
          note(100, 0.045, d + 0.04, 0.003, t, 99, 'sawtooth')
          note(150, 0.022, d + 0.03, 0.003, t, 150, 'square')
          t += d + rand(0.01, 0.16)
        }
        break
      }
      case 'lift':
        // Motor spins up, the counterweight cable chatters past the guides.
        steel(0, 0.62)
        note(36, 0.21, 3.9, 0.7, 0.1, 71, 'triangle', 1.9)
        note(72, 0.06, 3.7, 0.9, 0.2, 140, 'sawtooth', 1.6)
        air(170, 0.55, 4, 0.9, 0, 460, 1.3)
        for (let i = 0; i < 10; i++) contact(0.62 + i * (0.44 - i * 0.026), 0.42 + i * 0.05)
        break
      case 'tone': {
        const f = Math.max(25, Math.min(6000, value))
        note(f, 0.088, 0.66, 0.014, 0, f, 'sine', 0.228)
        note(f * 2, 0.021, 0.46, 0.008)
        break
      }
    }
  }
}
