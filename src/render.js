import * as T from 'three/webgpu'
import {
  Fn,
  Loop,
  uniform,
  uniformArray,
  instancedBufferAttribute,
  uv,
  vec2,
  vec3,
  vec4,
  float,
  int,
  dot,
  fract,
  sin,
  cos,
  exp,
  pow,
  length,
  max,
  min,
  mix,
  clamp,
  smoothstep,
  step,
  floor,
  abs,
  mod,
  normalize,
  cameraPosition,
  cameraProjectionMatrixInverse,
  getViewPosition,
  screenCoordinate,
} from 'three/tsl'
import { Engine, RenderPipeline, ParticlePool, triangularDither } from 'web-fps-engine'
import { canvas, texture, tickSigns, restoreTextures } from './surfaces.js'
import { tierOf, TIERS as SIGNAL_TIERS } from './quality.js'

const V = T.Vector3

const rand2 = Fn(([p]) => fract(sin(dot(p, vec2(0.06711056, 0.00583715))).mul(52.982).fract().mul(43758.5453)))

/** Map Signal's quality tiers onto web-fps-engine v0.2 RenderPipeline tiers. */
function makeWfeTiers() {
  const out = {}
  for (const [name, t] of Object.entries(SIGNAL_TIERS)) {
    out[name] = {
      name,
      dpr: t.dpr,
      maxPixels: t.maxW * t.maxH,
      msaa: 0,
      aa: t.aberration ? 'fxaa' : 'none',
      bloomLevels: Math.min(t.bloom, 2),
      ao: 'off',
      shadowSize: t.shadowSize,
    }
  }
  return out
}

export async function view(container, prefs, onContext = {}) {
  let tier = tierOf(prefs)
  const wfeTiers = makeWfeTiers()
  const tierName = Object.entries(SIGNAL_TIERS).find(([, v]) => v === tier)?.[0] ?? 'medium'

  const c = document.createElement('canvas')
  container.appendChild(c)

  const engine = await Engine.create({
    canvas: c,
    tiers: wfeTiers,
    tier: tierName,
    pauseOnHidden: false,
    powerPreference: 'high-performance',
    antialias: false,
  })
  // Signal runs its own main rAF loop; keep Engine's internal loop paused.
  engine.pause('signal')

  const renderer = engine.renderer
  const caps = engine.caps
  renderer.shadowMap.enabled = tier.shadows
  renderer.shadowMap.type = T.PCFShadowMap

  const scene = new T.Scene()
  const eye = new T.PerspectiveCamera(69, 1, 0.055, 36)
  scene.background = new T.Color(0x020405)
  scene.fog = new T.FogExp2(0x050a0b, 0.06)

  const hemi = new T.HemisphereLight(0xa9c4cc, 0x4a4c48, 0.05)
  let adapt = 1
  scene.add(hemi)
  const lights = Array.from({ length: 5 }, () => new T.PointLight(0xffffff, 1, 10.6, 1.8))
  scene.add(...lights)

  const flash = new T.SpotLight(0xfff0cb, 45, 19, 0.55, 0.74, 1.52)
  flash.castShadow = tier.shadows
  flash.shadow.mapSize.set(tier.shadowSize, tier.shadowSize)
  flash.shadow.bias = -0.00028
  flash.shadow.normalBias = 0.024
  flash.shadow.camera.near = 0.12
  flash.shadow.camera.far = 19
  const cookie = canvas(256)
  const g = cookie.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (const [v, col] of [
    [0, '#fff'],
    [0.26, '#eee'],
    [0.37, '#999'],
    [0.41, '#d2d2d2'],
    [0.51, '#929292'],
    [0.73, '#676767'],
    [1, '#393939'],
  ]) {
    g.addColorStop(v, col)
  }
  cookie.fillStyle = g
  cookie.fillRect(0, 0, 256, 256)
  flash.map = texture(cookie, false, false)
  scene.add(flash, flash.target)

  // Signal post-processing uniforms (native TSL, zero GLSL!)
  const lampViewArr = lights.map(() => new V(0, 0, -99))
  const lampTintArr = lights.map(() => new V(0, 0, 0))
  const uLamps = uniformArray(lampViewArr, 'vec3')
  const uTint = uniformArray(lampTintArr, 'vec3')
  const uStress = uniform(0)
  const uGain = uniform(1)
  const uBeam = uniform(1)
  const uPulse = uniform(0)
  const uFootage = uniform(1)
  const uAberration = uniform(tier.aberration ? 1 : 0)
  const uCamcorder = uniform(tier.camcorder ? 1 : 0)
  const uVolumetric = uniform(tier.volumetric)

  // Analytic integral of a lamp's Gaussian scattering volume along a depth-clipped ray,
  // plus camcorder look, chromatic aberration, stress pulse, and triangular dither — pure TSL.
  const gradeNode = (ctx) =>
    Fn(() => {
      const uv0 = ctx.uv
      const f = uv0.sub(0.5).mul(2.0)
      const r2 = dot(f, f)
      const gn = rand2(screenCoordinate.xy.add(mod(ctx.time, 16.0).mul(100.0)))
      const tear = step(0.932, rand2(vec2(floor(uv0.y.mul(213.0)), floor(ctx.time.mul(12.0))))).mul(uPulse)
      const uvT = vec2(clamp(uv0.x.add(tear.mul(0.023).mul(gn.sub(0.5))), 0.0, 1.0), uv0.y)

      // View-space ray & distance from depth buffer (WebGPU + WebGL2 safe)
      const viewPos = getViewPosition(uvT, ctx.depth.sample(uvT).r, cameraProjectionMatrixInverse)
      const dist = length(viewPos)
      const ray = viewPos.div(max(float(0.0001), dist))

      let col = ctx.color.sample(uvT).rgb

      // Subtle camcorder horizontal unsharp mask
      const camAmt = uFootage.mul(uCamcorder)
      const dx = vec2(ctx.pixel.x.mul(1.5), 0.0)
      const nb = ctx.color.sample(uvT.add(dx)).rgb.add(ctx.color.sample(uvT.sub(dx)).rgb)
      const sharp = max(col.add(col.sub(nb.mul(0.5)).mul(0.42).mul(camAmt)), vec3(0.0))
      col = mix(col, sharp, step(0.01, camAmt))

      // Radial + stress + tear chromatic aberration
      const abOff = ctx.pixel.mul(f).mul(float(0.28).add(r2.mul(0.74)).add(uStress.mul(1.4)).add(tear.mul(6.0)))
      const abR = ctx.color.sample(clamp(uvT.add(abOff), 0.0, 1.0)).r
      const abB = ctx.color.sample(clamp(uvT.sub(abOff), 0.0, 1.0)).b
      col = mix(col, vec3(abR, col.g, abB), uAberration)

      // Analytical volumetric fog + 5-lamp Gaussian scattering + torch cone
      const fog = vec3(0.004, 0.009, 0.01).mul(float(1.0).sub(exp(dist.mul(-0.075)))).toVar()
      Loop(5, ({ i }) => {
        const active = step(float(i).add(0.5), uVolumetric)
        const l = uLamps.element(i)
        const tt = clamp(dot(ray, l), 0.0, dist)
        const d = ray.mul(tt).sub(l)
        const k = dot(d, d)
        const scatter = exp(k.mul(-0.46)).mul(0.028).add(exp(k.mul(-3.5)).mul(0.077)).mul(smoothstep(0.0, 3.5, tt))
        fog.addAssign(uTint.element(i).mul(scatter).mul(active))
      })
      const torchScatter = vec3(0.024, 0.027, 0.023)
        .mul(uBeam)
        .mul(pow(max(float(0.0), ray.z.negate()), float(18.0)))
        .mul(float(1.0).sub(exp(dist.mul(-0.1))))
      fog.addAssign(torchScatter)

      col = col.mul(exp(dist.mul(-0.033))).add(fog)
      col = col.add(ctx.bloom.rgb.mul(ctx.bloomStrength))

      // Exposure, vignette, filmic shoulder, Signal color balance
      col = col.mul(uGain).mul(float(1.0).sub(r2.mul(0.29)))
      col = col.div(col.add(0.89))
      col = pow(max(col, vec3(0.0)), vec3(0.6))
      col = col.sub(0.06).mul(1.07).add(0.05).add(vec3(-0.006, 0.004, 0.009))

      // 30fps DV camcorder chroma/luma noise + slight desaturation
      const luma = dot(col, vec3(0.299, 0.587, 0.114))
      const fr = floor(ctx.time.mul(30.0))
      const cell = floor(screenCoordinate.xy.mul(0.5))
      const chroma = vec3(
        rand2(cell.add(fr.mul(7.1))),
        rand2(cell.add(fr.mul(3.3).add(17.0))),
        rand2(cell.add(fr.mul(5.7).add(41.0))),
      ).sub(0.5)
      const lumN = rand2(screenCoordinate.xy.add(fr.mul(13.0))).sub(0.5)
      const dark = float(1.0).sub(smoothstep(0.02, 0.5, luma))
      const camCol = min(
        mix(vec3(luma), col, 0.82).add(vec3(-0.004, 0.006, 0.01).mul(float(1.0).sub(luma))).mul(1.04),
        vec3(0.97),
      )
        .add(lumN.mul(float(0.03).add(dark.mul(0.07))))
        .add(chroma.mul(float(0.012).add(dark.mul(0.05))))
      col = mix(col, camCol, uFootage)

      // Stress blood-rim & analog grain + anti-banding dither
      col = col.mul(float(1.0).sub(uStress.mul(r2).mul(0.23)))
      col = col.add(vec3(0.092, 0.006, 0.0).mul(uStress).mul(r2).mul(r2))
      col = col.add(gn.sub(0.5).mul(float(0.026).mul(float(1.0).sub(uFootage.mul(0.6))).add(uStress.mul(0.043)).add(tear.mul(0.6))))
      col = clamp(col.add(triangularDither(uv0, ctx.time)), 0.0, 1.0)
      return vec4(col, float(1.0))
    })()

  const pipe = new RenderPipeline(engine, {
    scene,
    camera: eye,
    gradeNode,
    bloom: { strength: 0.42, radius: 0.5, threshold: 0.62, smoothWidth: 0.35 },
    ao: false,
    dynamicResolution: {
      enabled: !!prefs.auto,
      targetMs: 16.7,
      steps: [0.5, 0.625, 0.75, 0.875, 1.0],
      window: 120,
      hysteresisSec: 2.0,
    },
  })
  pipe.setUserScale(prefs.res ?? 1)
  engine.add(pipe)

  const resize = () => {
    pipe.setUserScale(prefs.res ?? 1)
    pipe.resize(Math.max(1, innerWidth), Math.max(1, innerHeight))
  }
  addEventListener('resize', resize)
  resize()

  // Unified WebGPU device-loss & WebGL2 context-loss recovery guard
  engine.onContext({
    lost() {
      onContext.lost?.()
    },
    async restored() {
      restoreTextures()
      flash.map.needsUpdate = true
      resize()
      await onContext.restored?.()
    },
  })

  // ---- World-anchored GPU dust motes (WebGPU-native billboarded InstancedMesh, zero 1px point bug!) ----
  const uMoteOrigin = uniform(new V())
  const uMoteBox = uniform(new V(15, 3.8, 15))
  const uMoteTime = uniform(0)
  const uTorchPos = uniform(new V())
  const uTorchDir = uniform(new V(0, 0, -1))
  const uTorchCos = uniform(Math.cos(0.55))
  const uTorchOn = uniform(1)
  const moteLampPosArr = lights.map(() => new V(0, -99, 0))
  const moteLampColArr = lights.map(() => new V())
  const uMoteLampPos = uniformArray(moteLampPosArr, 'vec3')
  const uMoteLampCol = uniformArray(moteLampColArr, 'vec3')

  const moteGeo = new T.PlaneGeometry(1, 1)
  let moteMesh = null

  function buildMotes() {
    if (moteMesh) {
      scene.remove(moteMesh)
      moteMesh.material.dispose()
      moteMesh.dispose()
    }
    const n = Math.max(1, tier.motes)
    const seeds = new Float32Array(n * 4)
    for (let i = 0; i < n * 4; i++) seeds[i] = Math.random()
    const seedAttr = new T.InstancedBufferAttribute(seeds, 4)
    const seedNode = instancedBufferAttribute(seedAttr)

    const moteWorldPos = Fn(() => {
      const ph = seedNode.w.mul(6.2832)
      const drift = vec3(
        sin(uMoteTime.mul(0.13).add(ph)).mul(0.55).add(uMoteTime.mul(0.031)),
        sin(uMoteTime.mul(0.071).add(ph.mul(1.7))).mul(0.22).sub(uMoteTime.mul(0.009)),
        cos(uMoteTime.mul(0.11).add(ph.mul(1.3))).mul(0.55).add(uMoteTime.mul(0.018)),
      )
      const p0 = seedNode.xyz.mul(uMoteBox).add(drift)
      const lo = vec3(uMoteOrigin.x.sub(uMoteBox.x.mul(0.5)), 0.04, uMoteOrigin.z.sub(uMoteBox.z.mul(0.5)))
      return lo.add(mod(p0.sub(lo), uMoteBox))
    })

    const moteColor = Fn(() => {
      const p = moteWorldPos()
      const ph = seedNode.w.mul(6.2832)
      const rel = abs(p.xz.sub(uMoteOrigin.xz)).div(uMoteBox.xz.mul(0.5))
      const edge = float(1.0).sub(smoothstep(0.62, 1.0, max(rel.x, rel.y)))

      const L = p.sub(uTorchPos)
      const dl = max(length(L), float(0.05))
      const Ld = L.div(dl)
      const cone = smoothstep(uTorchCos, mix(uTorchCos, float(1.0), 0.45), dot(Ld, uTorchDir))
      const viewDir = normalize(p.sub(cameraPosition))
      const ph1 = float(0.25).add(pow(max(float(0.0), dot(viewDir, Ld)), float(5.0)).mul(1.6))
      const col = vec3(1.0, 0.93, 0.78).mul(uTorchOn).mul(cone).mul(ph1).mul(1.7).div(dl.mul(dl).mul(0.16).add(1.0)).toVar()

      Loop(5, ({ i }) => {
        const d = p.sub(uMoteLampPos.element(i))
        const k = dot(d, d)
        const ph2 = float(0.35).add(pow(max(float(0.0), dot(viewDir, normalize(d))), float(4.0)).mul(1.3))
        col.addAssign(uMoteLampCol.element(i).mul(ph2).mul(0.3).div(k.mul(1.4).add(1.0)))
      })

      const spin = float(0.5).add(sin(uMoteTime.mul(float(0.4).add(seedNode.w.mul(1.3))).add(ph.mul(7.0))).mul(0.5))
      col.mulAssign(float(0.22).add(pow(spin, float(7.0)).mul(0.78)))
      col.assign(min(col, vec3(0.5)))

      const dist = length(p.sub(cameraPosition))
      const fade = edge.mul(smoothstep(0.2, 0.7, dist)).mul(float(1.0).sub(smoothstep(5.0, 9.0, dist)))
      const d2 = dot(uv().sub(0.5), uv().sub(0.5)).mul(4.0)
      const disc = max(float(0.0), float(1.0).sub(d2))
      const alpha = disc.mul(disc).mul(fade)
      return vec4(col.mul(alpha), alpha)
    })

    const mat = new T.SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    })
    mat.positionNode = moteWorldPos()
    mat.scaleNode = seedNode.w.mul(0.014).add(0.009)
    mat.colorNode = moteColor()

    moteMesh = new T.InstancedMesh(moteGeo, mat, n)
    moteMesh.count = n
    moteMesh.frustumCulled = false
    const id = new T.Matrix4()
    for (let i = 0; i < n; i++) moteMesh.setMatrixAt(i, id)
    moteMesh.instanceMatrix.needsUpdate = true
    scene.add(moteMesh)
  }
  buildMotes()

  const soft = canvas(32)
  const fall = soft.createRadialGradient(16, 16, 0, 16, 16, 16)
  fall.addColorStop(0, '#fff')
  fall.addColorStop(0.35, '#ffffffa0')
  fall.addColorStop(1, '#fff0')
  soft.fillStyle = fall
  soft.fillRect(0, 0, 32, 32)
  const dotTex = texture(soft, false, false)

  const sparks = new ParticlePool({ color: 0xffc581, size: 0.045, count: 120, opacity: 1, glow: 6, map: dotTex })
  const grit = new ParticlePool({ color: 0xa9bcb5, size: 0.034, count: 320, opacity: 0.6, glow: 1, map: dotTex })
  const shards = new ParticlePool({ color: 0xcfe8e0, size: 0.022, count: 160, opacity: 0.9, glow: 2.5, map: dotTex })
  scene.add(sparks.points, grit.points, shards.points)

  function retier() {
    tier = tierOf(prefs)
    const nextName = Object.entries(SIGNAL_TIERS).find(([, v]) => v === tier)?.[0] ?? 'medium'
    renderer.shadowMap.enabled = tier.shadows
    flash.castShadow = tier.shadows
    if (flash.shadow.mapSize.x !== tier.shadowSize) {
      flash.shadow.mapSize.set(tier.shadowSize, tier.shadowSize)
      flash.shadow.map?.dispose()
      flash.shadow.map = null
    }
    lights.forEach((l, i) => (l.visible = i < tier.lights))
    uAberration.value = tier.aberration ? 1 : 0
    uCamcorder.value = tier.camcorder ? 1 : 0
    uVolumetric.value = tier.volumetric
    engine.setTier(nextName)
    buildMotes()
    resize()
  }
  lights.forEach((l, i) => (l.visible = i < tier.lights))

  const forward = new V()
  const right = new V()
  const tmp = new V()
  const top5 = [null, null, null, null, null]
  let kick = 0
  let lastRenderTs = performance.now()

  function render(p, t, dt, world, fx) {
    if (engine.contextGuard.isLost) return
    const nowTs = performance.now()
    const rawDtMs = Math.max(0.01, nowTs - lastRenderTs)
    lastRenderTs = nowTs
    const cpuStart = nowTs

    const sway = p.sprint ? 1.7 : p.crouch ? 0.37 : 1
    const bob = p.bob * prefs.motion
    const pace = p.pace
    const run = p.sprint ? 1 : 0
    const held = (prefs.footage ? 1 : 0) * prefs.motion
    if (p.step) kick = p.sprint ? 1.3 : p.crouch ? 0.3 : 1
    kick *= Math.exp(-dt * 10)
    const quake = (fx.shake || 0) * prefs.motion * 0.014
    eye.position.set(
      p.x + (Math.random() - 0.5) * quake,
      p.y +
        Math.sin(pace * 2) * 0.026 * bob * sway +
        Math.sin(t * 1.8) * 0.008 * prefs.motion -
        kick * 0.008 * held +
        (Math.random() - 0.5) * quake,
      p.z + (Math.random() - 0.5) * quake,
    )
    eye.rotation.set(
      p.pitch + Math.sin(pace * 2 + 0.7) * 0.004 * bob,
      p.yaw,
      Math.cos(pace) * 0.008 * bob * sway + fx.tilt,
      'YXZ',
    )
    const fov = prefs.fov + run * 6 * prefs.motion
    if (Math.abs(eye.fov - fov) > 0.01) {
      eye.fov += (fov - eye.fov) * Math.min(1, dt * 7)
      eye.updateProjectionMatrix()
    }
    eye.updateMatrixWorld()
    eye.getWorldDirection(forward)
    right.set(1, 0, 0).applyQuaternion(eye.quaternion)
    flash.position.copy(eye.position).addScaledVector(right, 0.15)
    flash.position.y -= 0.105
    tmp.copy(eye.position).addScaledVector(forward, 5)
    tmp.addScaledVector(right, Math.sin(pace) * 0.16 * bob * sway)
    tmp.y += (Math.abs(Math.cos(pace)) - 0.5) * 0.09 * bob * sway
    if (!flash.target.position.lengthSq() || tmp.distanceTo(flash.target.position) > 5)
      flash.target.position.copy(tmp)
    flash.target.position.lerp(tmp, Math.min(1, dt * 17))
    flash.target.updateMatrixWorld()

    const on = p.flash && !fx.off
    const cell = p.battery ?? 1
    const weak = Math.min(1, 0.3 + cell / 0.25)
    const gutter = cell < 0.12 && Math.sin(t * 23) + Math.sin(t * 7.7) > 1.2 + cell * 6
    flash.intensity = on ? (fx.stutter || gutter ? 4 : 45 * weak) : 0
    flash.distance = 11 + 8 * weak
    const shadowActive = !!(on && tier.shadows)
    flash.shadow.autoUpdate = shadowActive
    if (shadowActive) flash.shadow.needsUpdate = true

    const wLights = world.lights
    let powered = false
    for (let i = 0; i < wLights.length; i++) {
      if (wLights[i].kind === 'mains' && wLights[i].on) {
        powered = true
        break
      }
    }
    hemi.intensity = fx.dark ? 0.012 : powered ? 0.075 : 0.042
    tickSigns(t, fx.dark ? 0.03 : powered ? 1 : 0.5, prefs.flashFX)
    adapt += ((on ? 1 : p.hidden ? 1.5 : 1.75) - adapt) * Math.min(1, dt * (on ? 2.5 : 0.35))

    top5[0] = top5[1] = top5[2] = top5[3] = top5[4] = null
    const ex = fx.ex ?? 1e4
    const ez = fx.ez ?? 1e4
    for (let idx = 0; idx < wLights.length; idx++) {
      const l = wLights[idx]
      const dist = (l.x - p.x) * (l.x - p.x) + (l.z - p.z) * (l.z - p.z)
      l.dist = dist
      l.glow.visible = dist < 440
      l.level = !l.on
        ? 0
        : l.kind === 'emergency'
          ? 0.75 + 0.25 * Math.sin(t * 1.9 + l.x)
          : p.finale && l.warm
            ? 1 + 0.6 * Math.sin(6 * t)
            : 1
      if (fx.flick && dist < 100) l.level *= Math.sin(t * 38) > 0.14 ? 0.1 : 1
      if (l.fault === undefined) l.fault = (Math.sin(l.x * 12.9898 + l.z * 78.233) * 43758.5453) % 1
      l.arcing = false
      if (Math.abs(l.fault) < 0.08 + 0.075 * p.stage && !(p.stage === 0 && l.z > 0)) {
        const phase = Math.sin(t * 1.3 + l.fault * 40) + Math.sin(t * 0.37 + l.fault * 9)
        l.arcing = phase > 1.5
        if (!prefs.flashFX) l.level *= 0.72
        else if (l.arcing) l.level *= Math.sin(t * 53 + l.fault * 7) > -0.25 ? 0.12 : 1
        else l.level *= 0.84 + 0.16 * Math.sin(t * 2.1 + l.fault * 30)
      }
      if (l.cutFrom <= t && t < l.cutUntil) l.level = 0.01
      else if (prefs.flashFX && t >= l.cutUntil && t < l.cutUntil + 0.45)
        l.level *= Math.sin(t * 41 + l.x) > 0.15 ? 0.08 : 1
      let near = (l.x - ex) * (l.x - ex) + (l.z - ez) * (l.z - ez)
      if (near < 30 && !fx.dark && l.on) {
        near = 1 - Math.sqrt(near) / 5.48
        const arc = Math.sin(t * 47 + l.x * 3.1) + Math.sin(t * 29.3 + l.z * 1.7) + Math.sin(t * 7.1)
        l.level *= prefs.flashFX && arc > 2.25 - near * 2.5 ? 0.05 : 1 - 0.55 * near
      }
      l.glow.material.opacity = l.level * (l.kind === 'emergency' ? 0.22 : 0.12)
      l.lit.color.copy(l.col).multiplyScalar(Math.max(0.006, l.level * (l.kind === 'emergency' ? 3.2 : 4.6)))
      if (l.spill) {
        l.spill.visible = l.glow.visible && l.level > 0.01
        l.spill.material.opacity = l.level * l.spill.userData.k
      }
      l.rank = l.level > 0.02 ? dist : dist + 1e6
      l._top = false
      if (!top5[4] || l.rank < top5[4].rank) {
        let pos = 4
        while (pos > 0 && (!top5[pos - 1] || l.rank < top5[pos - 1].rank)) {
          top5[pos] = top5[pos - 1]
          pos--
        }
        top5[pos] = l
      }
    }

    for (let i = 0; i < 5; i++) {
      const l = top5[i]
      if (!l) continue
      const point = lights[i]
      const live = i < tier.lights
      if (live) l._top = true
      point.position.set(l.x, l.y, l.z)
      point.color.copy(l.col)
      point.intensity = (l.warm ? 19 : 24) * l.strength * l.level
      lampViewArr[i].copy(point.position).applyMatrix4(eye.matrixWorldInverse)
      lampTintArr[i].set(l.col.r, l.col.g, l.col.b).multiplyScalar(live ? l.level * l.strength : 0)
      moteLampPosArr[i].copy(point.position)
      moteLampColArr[i].set(l.col.r, l.col.g, l.col.b).multiplyScalar(live ? l.level * l.strength : 0)
    }
    for (let i = 0; i < wLights.length; i++) {
      const l = wLights[i]
      if (!l.pool) continue
      l.pool.visible = l.glow.visible && l.level > 0.01 && !l._top
      l.pool.material.opacity = l.level * l.strength * l.pool.userData.k
    }

    world.cullPools?.(eye, shadowActive ? flash.shadow.camera : null, shadowActive)

    sparks.update(dt, 9.8, 0.9)
    grit.update(dt, 2.2, 2.6)
    shards.update(dt, 9.8, 0.4)

    uMoteOrigin.value.copy(eye.position)
    uMoteTime.value = t
    uTorchPos.value.copy(flash.position)
    uTorchDir.value.copy(flash.target.position).sub(flash.position).normalize()
    uTorchOn.value = on ? flash.intensity / 45 : 0

    uStress.value = fx.stress
    uBeam.value = on ? 1 : 0
    uGain.value = prefs.gain * adapt
    uPulse.value = fx.pulse
    uFootage.value = prefs.footage ? 1 : 0

    if (pipe.dynRes) pipe.dynRes.enabled = !!prefs.auto
    renderer.info.reset()
    pipe.render(dt, t)

    const cpuMs = performance.now() - cpuStart
    const ri = renderer.info.render
    engine.stats.record(rawDtMs, cpuMs, ri.drawCalls ?? ri.calls ?? 0, ri.triangles ?? 0)
  }

  return {
    engine,
    renderer,
    scene,
    eye,
    caps,
    backend: engine.backend,
    stats: engine.stats,
    render,
    resize,
    c,
    get tier() {
      return tier
    },
    compile: () => engine.compile(scene, eye),
    sparks: (x, y, z) => sparks.emit(x, y, z, 26, 0.9, 1.6, 2.6, 1.1),
    shatter: (x, y, z) => shards.emit(x, y, z, 34, 0.12, 2.4, 2.2, 1.6),
    dust: (x, z) => {
      grit.emit(x, 3.72, z, 120, 6, 0.1, 0.3, 3.8)
      grit.emit(x - Math.sin(eye.rotation.y) * 2.2, 3.72, z - Math.cos(eye.rotation.y) * 2.2, 110, 1.8, 0.1, 0.2, 3.8)
    },
    quality() {
      retier()
    },
  }
}
