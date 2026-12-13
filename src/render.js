import * as T from 'three'
import {
  probeCaps,
  createHdrTarget,
  BloomPass,
  ParticlePool,
  Stats,
  DynamicResolution,
  ContextGuard,
  createFullscreenPass,
  WFE_COMMON_GLSL,
} from 'web-fps-engine'
import { canvas, texture, tickSigns, restoreTextures } from './surfaces.js'
import { tierOf } from './quality.js'

const V = T.Vector3

// Analytic integral of a lamp's Gaussian scattering volume along a depth-clipped ray,
// combined with FXAA (medium+), triangular dither, and camcorder look (zero view-turn warp).
const post = (lamps, aberration, cam) => `
#define LAMPS ${lamps}
#define CAM ${cam ? 1 : 0}
varying vec2 vUv;
${WFE_COMMON_GLSL}
uniform float stress,gain,beam,pulse,bloom,footage;
uniform vec3 lamps[5], tint[5];
float rand(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
 vec2 uv=vUv;
 vec2 f=(uv-.5)*2.;
 float r2=dot(f,f);
 float gn=rand(gl_FragCoord.xy+mod(uTime,16.)*100.);
 float tear=step(.932,rand(vec2(floor(uv.y*213.),floor(uTime*12.))))*pulse;
 uv.x+=tear*.023*(gn-.5);
 vec3 pos=wfe_viewPos(uv);
 float dist=length(pos);vec3 ray=pos/max(.0001,dist);
 vec3 col=wfe_fxaa(tScene,uv);
#if CAM
 // Subtle camcorder edge enhancement (2-tap horizontal unsharp mask after AA).
 if(footage>.01){
  vec3 nb=texture2D(tScene,uv+vec2(uPixel.x*1.5,0.)).rgb+texture2D(tScene,uv-vec2(uPixel.x*1.5,0.)).rgb;
  col=max(col+(col-nb*.5)*.42*footage,vec3(0.));
 }
#endif
 ${
   aberration
     ? `vec2 offset=uPixel*f*(.28+.74*r2+stress*1.4+tear*6.);
 col.r=texture2D(tScene,uv+offset).r;
 col.b=texture2D(tScene,uv-offset).b;`
     : ''
 }
 vec3 fog=vec3(.004,.009,.010)*(1.-exp(-.075*dist));
 for(int i=0;i<LAMPS;i++){
   vec3 l=lamps[i];float t=clamp(dot(ray,l),0.,dist);
   vec3 d=ray*t-l;
   float k=dot(d,d);
   fog+=tint[i]*(.028*exp(-k*.46)+.077*exp(-k*3.5))*smoothstep(0.,3.5,t);
 }
 fog+=vec3(.024,.027,.023)*beam*pow(max(0.,-ray.z),18.)*(1.-exp(-dist*.1));
 col=col*exp(-.033*dist)+fog;
 col+=texture2D(tBloom,uv).rgb*bloom;
 col*=gain*(1.-.29*r2);
 col=col/(.89+col);
 col=pow(max(col,vec3(0.)),vec3(.6));
 col=(col-.06)*1.07+.05;
 col+=vec3(-.006,.004,.009);
 float luma=dot(col,vec3(.299,.587,.114));
 vec3 camcol=mix(vec3(luma),col,.82)+vec3(-.004,.006,.01)*(1.-luma);
 camcol=min(camcol*1.04,vec3(.97));
 float fr=floor(uTime*30.);
 vec2 cell=floor(gl_FragCoord.xy*.5);
 vec3 chroma=vec3(rand(cell+fr*7.1),rand(cell+fr*3.3+17.),rand(cell+fr*5.7+41.))-.5;
 float lum=rand(gl_FragCoord.xy+fr*13.)-.5;
 float dark=1.-smoothstep(.02,.5,luma);
 camcol+=(lum*(.03+.07*dark))+chroma*(.012+.05*dark);
 col=mix(col,camcol,footage);
 col*=1.-stress*r2*.23;
 col+=stress*vec3(.092,.006,0.)*r2*r2;
 col+=(gn-.5)*(.026*(1.-footage*.6)+.043*stress+tear*.6);
 col=wfe_dither(col);
 gl_FragColor=vec4(col,1.);
}`

const moteVert = `
#define LAMPS 5
attribute vec4 seed;
uniform vec3 origin, box, torchPos, torchDir, lampPos[5], lampCol[5];
uniform float time, scale, size, torchCos, torchOn;
varying vec3 vCol;
varying float vAlpha;
void main(){
 vec3 p=seed.xyz*box;
 float ph=seed.w*6.2832;
 p+=vec3(sin(time*.13+ph)*.55+time*.031, sin(time*.071+ph*1.7)*.22-time*.009, cos(time*.11+ph*1.3)*.55+time*.018);
 vec3 lo=vec3(origin.x-box.x*.5,.04,origin.z-box.z*.5);
 p=lo+mod(p-lo,box);
 vec2 rel=abs(p.xz-origin.xz)/(box.xz*.5);
 float edge=1.-smoothstep(.62,1.,max(rel.x,rel.y));
 vec3 L=p-torchPos; float dl=max(length(L),.05);
 vec3 Ld=L/dl;
 float cone=smoothstep(torchCos,mix(torchCos,1.,.45),dot(Ld,torchDir));
 vec3 V=normalize(p-cameraPosition);
 float ph1=.25+1.6*pow(max(0.,dot(V,Ld)),5.);
 vec3 c=vec3(1.,.93,.78)*torchOn*cone*ph1*1.7/(1.+dl*dl*.16);
 for(int i=0;i<LAMPS;i++){
   vec3 d=p-lampPos[i]; float k=dot(d,d);
   float ph2=.35+1.3*pow(max(0.,dot(V,normalize(d))),4.);
   c+=lampCol[i]*ph2*.3/(1.+k*1.4);
 }
 float spin=.5+.5*sin(time*(.4+seed.w*1.3)+ph*7.);
 c*=.22+.78*pow(spin,7.);
 c=min(c,vec3(.5));
 vec4 mv=modelViewMatrix*vec4(p,1.);
 float dist=-mv.z;
 float px=size*(.5+seed.w)*scale/max(dist,.01);
 float blur=scale*.009*max(0.,1.1-dist)/max(dist,.05);
 float drawn=max(max(px,blur),2.);
 vAlpha=edge*smoothstep(.2,.7,dist)*(1.-smoothstep(5.,9.,dist))*min(1.,(px*px+.6)/(drawn*drawn));
 vCol=c;
 gl_PointSize=drawn;
 gl_Position=projectionMatrix*mv;
}`

const moteFrag = `varying vec3 vCol; varying float vAlpha;
void main(){
 vec2 d=gl_PointCoord-.5; float r=dot(d,d)*4.;
 if(r>1.) discard;
 float a=(1.-r); a*=a;
 gl_FragColor=vec4(vCol*vAlpha*a,1.);
}`

export function view(container, prefs, onContext = {}) {
  let tier = tierOf(prefs)
  const renderer = new T.WebGLRenderer({
    powerPreference: 'high-performance',
    antialias: false,
    alpha: false,
    stencil: false,
  })
  renderer.outputColorSpace = T.LinearSRGBColorSpace
  renderer.toneMapping = T.NoToneMapping
  renderer.info.autoReset = false
  const caps = probeCaps(renderer)
  renderer.shadowMap.enabled = tier.shadows
  renderer.shadowMap.type = T.PCFShadowMap
  const c = renderer.domElement
  container.appendChild(c)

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

  // Probed HDR render target (R11F_G11F_B10F half-bandwidth where supported, else RGBA16F / RGBA8)
  const rt = createHdrTarget(16, 16, { depth: true, format: caps.hdrFormat })
  const bloomPass = new BloomPass({
    levels: Math.min(tier.bloom, 2), // Quarter-res 2-level dual-Kawase bloom (3 FBO binds vs 10 originally)
    start: 2,
    threshold: 0.62,
    knee: 0.42,
    format: caps.hdrFormat,
  })
  const stats = new Stats(180)
  const dynRes = new DynamicResolution({
    enabled: !!prefs.auto,
    targetMs: 16.7,
    steps: [0.5, 0.625, 0.75, 0.875, 1.0],
    window: 120,
    hysteresisSec: 2.0,
  })

  const U = {
    tScene: rt.texture,
    tDepth: rt.depthTexture,
    tBloom: bloomPass.texture,
    tAO: null,
    uPixel: new T.Vector2(),
    uNearFar: new T.Vector2(eye.near, eye.far),
    uInvProj: eye.projectionMatrixInverse,
    uTime: 0,
    uFxaa: tier.aberration ? 1 : 0,
    uBloomStrength: bloomPass.strength,
    uAOStrength: 0,
    stress: 0,
    gain: 1,
    beam: 1,
    pulse: 0,
    bloom: bloomPass.strength,
    footage: 1,
    lamps: lights.map(() => new V()),
    tint: lights.map(() => new V()),
  }
  const uniforms = Object.fromEntries(Object.entries(U).map(([k, value]) => [k, { value }]))
  let screenPass = createFullscreenPass(post(tier.volumetric, tier.aberration, tier.camcorder), uniforms)

  let width = 1
  let height = 1
  function resize() {
    const s =
      Math.min(devicePixelRatio, tier.dpr, Math.min(tier.maxW / innerWidth, tier.maxH / innerHeight)) *
      prefs.res *
      dynRes.scale
    const w = Math.max(2, Math.round(innerWidth * s))
    const h = Math.max(2, Math.round(innerHeight * s))
    width = w
    height = h
    renderer.setSize(w, h, false)
    rt.setSize(w, h)
    bloomPass.resize(w, h)
    U.uPixel.set(1 / w, 1 / h)
    eye.aspect = innerWidth / innerHeight
    eye.updateProjectionMatrix()
  }
  addEventListener('resize', resize)
  resize()

  // Context loss guard (previously completely missing in Signal!)
  const contextGuard = new ContextGuard(
    c,
    () => {
      onContext.lost?.()
    },
    async () => {
      restoreTextures()
      flash.map.needsUpdate = true
      resize()
      await onContext.restored?.()
    },
  )

  // ---- World-anchored dust ----
  const M = {
    origin: { value: new V() },
    box: { value: new V(15, 3.8, 15) },
    time: { value: 0 },
    scale: { value: 500 },
    size: { value: 0.0035 },
    torchPos: { value: new V() },
    torchDir: { value: new V(0, 0, -1) },
    torchCos: { value: Math.cos(0.55) },
    torchOn: { value: 1 },
    lampPos: { value: lights.map(() => new V(0, -99, 0)) },
    lampCol: { value: lights.map(() => new V()) },
  }
  const motes = new T.Points(
    new T.BufferGeometry(),
    new T.ShaderMaterial({
      uniforms: M,
      vertexShader: moteVert,
      fragmentShader: moteFrag,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  motes.frustumCulled = false
  function cloud() {
    const n = tier.motes
    const seeds = new Float32Array(n * 4)
    for (let i = 0; i < n * 4; i++) seeds[i] = Math.random()
    motes.geometry.dispose()
    motes.geometry = new T.BufferGeometry()
    motes.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3))
    motes.geometry.setAttribute('seed', new T.BufferAttribute(seeds, 4))
  }
  cloud()
  scene.add(motes)

  const soft = canvas(32)
  const fall = soft.createRadialGradient(16, 16, 0, 16, 16, 16)
  fall.addColorStop(0, '#fff')
  fall.addColorStop(0.35, '#ffffffa0')
  fall.addColorStop(1, '#fff0')
  soft.fillStyle = fall
  soft.fillRect(0, 0, 32, 32)
  const dot = texture(soft, false, false)

  const sparks = new ParticlePool({ color: 0xffc581, size: 0.045, count: 120, opacity: 1, glow: 6, map: dot })
  const grit = new ParticlePool({ color: 0xa9bcb5, size: 0.034, count: 320, opacity: 0.6, glow: 1, map: dot })
  const shards = new ParticlePool({ color: 0xcfe8e0, size: 0.022, count: 160, opacity: 0.9, glow: 2.5, map: dot })
  scene.add(sparks.points, grit.points, shards.points)

  function retier() {
    tier = tierOf(prefs)
    renderer.shadowMap.enabled = tier.shadows
    flash.castShadow = tier.shadows
    if (flash.shadow.mapSize.x !== tier.shadowSize) {
      flash.shadow.mapSize.set(tier.shadowSize, tier.shadowSize)
      flash.shadow.map?.dispose()
      flash.shadow.map = null
    }
    lights.forEach((l, i) => (l.visible = i < tier.lights))
    screenPass.dispose()
    uniforms.uFxaa.value = tier.aberration ? 1 : 0
    screenPass = createFullscreenPass(post(tier.volumetric, tier.aberration, tier.camcorder), uniforms)
    bloomPass.configure(Math.min(tier.bloom, 2), 2, width, height, caps.hdrFormat)
    uniforms.tBloom.value = bloomPass.texture
    uniforms.bloom.value = bloomPass.strength
    cloud()
    dynRes.reset()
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
    if (contextGuard.isLost) return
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
    renderer.shadowMap.autoUpdate = shadowActive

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

    // Zero-alloc O(N) top-5 nearest active lamp selection (replaces full sort every frame)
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
      // Insert into top5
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
      U.lamps[i].copy(point.position).applyMatrix4(eye.matrixWorldInverse)
      U.tint[i].set(l.col.r, l.col.g, l.col.b).multiplyScalar(live ? l.level * l.strength : 0)
      M.lampPos.value[i].copy(point.position)
      M.lampCol.value[i].set(l.col.r, l.col.g, l.col.b).multiplyScalar(live ? l.level * l.strength : 0)
    }
    for (let i = 0; i < wLights.length; i++) {
      const l = wLights[i]
      if (!l.pool) continue
      l.pool.visible = l.glow.visible && l.level > 0.01 && !l._top
      l.pool.material.opacity = l.level * l.strength * l.pool.userData.k
    }

    // Union frustum cull all clutter InstancePools (camera + torch shadow frustum)
    world.cullPools?.(eye, shadowActive ? flash.shadow.camera : null, shadowActive)

    sparks.update(dt, 9.8, 0.9)
    grit.update(dt, 2.2, 2.6)
    shards.update(dt, 9.8, 0.4)

    M.origin.value.copy(eye.position)
    M.time.value = t
    M.scale.value = height / (2 * Math.tan((eye.fov * Math.PI) / 360))
    M.torchPos.value.copy(flash.position)
    M.torchDir.value.copy(flash.target.position).sub(flash.position).normalize()
    M.torchOn.value = on ? flash.intensity / 45 : 0

    uniforms.uTime.value = t
    uniforms.stress.value = fx.stress
    uniforms.beam.value = on ? 1 : 0
    uniforms.gain.value = prefs.gain * adapt
    uniforms.pulse.value = fx.pulse
    uniforms.footage.value = prefs.footage ? 1 : 0

    renderer.info.reset()
    renderer.setRenderTarget(rt)
    renderer.clear()
    renderer.render(scene, eye)
    bloomPass.render(renderer, rt)
    screenPass.render(renderer, null)

    const cpuMs = performance.now() - cpuStart
    stats.record(rawDtMs, cpuMs, renderer.info.render.calls, renderer.info.render.triangles)
    dynRes.enabled = !!prefs.auto
    if (dynRes.update(dt, stats)) resize()
  }

  return {
    renderer,
    scene,
    eye,
    caps,
    stats,
    render,
    resize,
    c,
    get tier() {
      return tier
    },
    compile: () =>
      typeof renderer.compileAsync === 'function'
        ? renderer.compileAsync(scene, eye)
        : Promise.resolve(renderer.compile(scene, eye)),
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
