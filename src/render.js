import * as T from 'three'
import { canvas, texture } from './surfaces.js'
const V = T.Vector3
const vert = `varying vec2 uv0; void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}`
// Analytic integral of a lamp's Gaussian scattering volume along a depth-clipped ray.
const frag = `
varying vec2 uv0;
uniform sampler2D film,zmap,glare;
uniform float time,stress,gain,beam,pulse;
uniform vec2 pixel;
uniform vec3 lamps[5], tint[5];
uniform mat4 invProj;
float rand(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
 vec2 uv=uv0;
 vec2 f=(uv-.5)*2.;
 float r2=dot(f,f);
 float gn=rand(gl_FragCoord.xy+mod(time,16.)*100.);
 float tear=step(.932,rand(vec2(floor(uv.y*213.),floor(time*12.))))*pulse;
 uv.x+=tear*.023*(gn-.5);
 vec4 p=invProj*vec4(uv*2.-1.,texture2D(zmap,uv).r*2.-1.,1.);
 vec3 pos=p.xyz/p.w;
 float dist=length(pos);vec3 ray=pos/max(.0001,dist);
 vec3 col=texture2D(film,uv).rgb;
 vec2 offset=pixel*f*(.28+.74*r2+stress*1.4+tear*6.);
 col.r=texture2D(film,uv+offset).r;
 col.b=texture2D(film,uv-offset).b;
 vec3 fog=vec3(.004,.009,.010)*(1.-exp(-.075*dist));
 for(int i=0;i<5;i++){
   vec3 l=lamps[i];float t=clamp(dot(ray,l),0.,dist);
   vec3 d=ray*t-l;
   float k=dot(d,d);
   fog+=tint[i]*(.028*exp(-k*.46)+.077*exp(-k*3.5))*smoothstep(0.,3.5,t);
 }
 fog+=vec3(.024,.027,.023)*beam*pow(max(0.,-ray.z),18.)*(1.-exp(-dist*.1));
 col=col*exp(-.033*dist)+fog;
 vec3 bloom=texture2D(glare,uv).rgb*.2;
 for(int i=0;i<8;i++){
 float a=float(i)*.785398;
 vec2 dir=vec2(cos(a),sin(a))*pixel;
 bloom+=texture2D(glare,uv+dir*7.).rgb*.066;
 bloom+=texture2D(glare,uv+dir*21.).rgb*.036;
 }
 col+=bloom*.26;
 col*=gain*(1.-.29*r2);
 col=col/(.89+col);
 col=pow(max(col,vec3(0.)),vec3(.6));
 col=(col-.06)*1.07+.05;
 col+=vec3(-.006,.004,.009);
 col*=1.-stress*r2*.23;
 col+=stress*vec3(.092,.006,0.)*r2*r2;
 col+=(gn-.5)*(.026+.043*stress+tear*.6);
 gl_FragColor=vec4(col,1.);
}`
export function view(container, prefs) {
  let renderer = new T.WebGLRenderer({
    powerPreference: 'high-performance',
    antialias: false,
    alpha: false,
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const c = renderer.domElement
  container.appendChild(c)
  const scene = new T.Scene(),
    eye = new T.PerspectiveCamera(69, 1, 0.055, 36)
  scene.background = new T.Color(0x020405)
  scene.fog = new T.FogExp2(0x050a0b, 0.06)
  let hemi = new T.HemisphereLight(0xa9c4cc, 0x4a4c48, 0.05)
  // Pupils open in the dark. Switching the torch off is blind for a moment.
  let adapt = 1
  scene.add(hemi)
  let lights = Array.from({ length: 5 }, () => new T.PointLight(0xffffff, 1, 10.6, 1.8))
  scene.add(...lights)
  let flash = new T.SpotLight(0xfff0cb, 45, 19, 0.55, 0.74, 1.52)
  flash.castShadow = true
  flash.shadow.mapSize.set(1024, 1024)
  flash.shadow.bias = -0.00028
  flash.shadow.normalBias = 0.024
  flash.shadow.camera.near = 0.12
  flash.shadow.camera.far = 19
  let cookie = canvas(256),
    g = cookie.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (let [v, col] of [
    [0, '#fff'],
    [0.26, '#eee'],
    [0.37, '#999'],
    [0.41, '#d2d2d2'],
    [0.51, '#929292'],
    [0.73, '#676767'],
    [1, '#393939'],
  ])
    g.addColorStop(v, col)
  cookie.fillStyle = g
  cookie.fillRect(0, 0, 256, 256)
  flash.map = texture(cookie, false, false)
  scene.add(flash, flash.target)
  const float = renderer.extensions.has('EXT_color_buffer_float')
  const rt = new T.WebGLRenderTarget(1, 1, {
    type: float ? T.HalfFloatType : T.UnsignedByteType,
    depthTexture: new T.DepthTexture(1, 1),
  })
  const small = new T.WebGLRenderTarget(1, 1, { type: rt.texture.type, depthBuffer: false })
  const quad = new T.PlaneGeometry(2, 2),
    cam = new T.Camera()
  let U = {
    film: rt.texture,
    glare: small.texture,
    zmap: rt.depthTexture,
    invProj: eye.projectionMatrixInverse,
    time: 0,
    stress: 0,
    gain: 1,
    beam: 1,
    pulse: 0,
    pixel: new T.Vector2(),
    lamps: lights.map(() => new V()),
    tint: lights.map(() => new V()),
  }
  const uniforms = Object.fromEntries(Object.entries(U).map(([k, value]) => [k, { value }]))
  const pass = (fragmentShader) =>
    new T.Mesh(
      quad,
      new T.ShaderMaterial({
        uniforms,
        vertexShader: vert,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      }),
    )
  const post = pass(frag),
    blur = pass(`varying vec2 uv0; uniform vec2 pixel; uniform sampler2D film;
 void main(){vec3 b=vec3(0.);
 for(int i=-1;i<=1;++i)for(int j=-1;j<=1;++j){
 vec3 c=texture2D(film,uv0+pixel*vec2(i,j)*1.7).rgb;
 b+=max(c-.49,vec3(0.));}gl_FragColor=vec4(min(b/9.,vec3(2.8)),1.);}`)
  let scale = 1
  function resize() {
    const s =
      Math.min(devicePixelRatio, Math.min(1920 / innerWidth, 1080 / innerHeight)) * prefs.res * scale
    let w = Math.round(innerWidth * s),
      h = Math.round(innerHeight * s)
    renderer.setSize(w, h, false)
    rt.setSize(w, h)
    small.setSize(Math.ceil(w / 5), Math.ceil(h / 5))
    U.pixel.set(1 / w, 1 / h)
    eye.aspect = innerWidth / innerHeight
    eye.updateProjectionMatrix()
  }
  addEventListener('resize', resize)
  resize()
  let dust = new T.BufferGeometry()
  dust.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      Array.from({ length: 4800 }, (_, i) => (Math.random() - 0.5) * [20, 5, 20][i % 3]),
      3,
    ),
  )
  const motes = new T.Points(
    dust,
    new T.PointsMaterial({
      color: 0xdaf3eb,
      transparent: true,
      opacity: 0.23,
      size: 0.012,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  scene.add(motes)
  // Short-lived particles: sparks from a failing tube, grit shaken out of the ceiling.
  const soft = canvas(32),
    fall = soft.createRadialGradient(16, 16, 0, 16, 16, 16)
  fall.addColorStop(0, '#fff')
  fall.addColorStop(0.35, '#ffffffa0')
  fall.addColorStop(1, '#fff0')
  soft.fillStyle = fall
  soft.fillRect(0, 0, 32, 32)
  const dot = texture(soft, false, false)
  function particles(color, size, count, opacity) {
    const pos = new Float32Array(count * 3).fill(-99),
      vel = new Float32Array(count * 3),
      life = new Float32Array(count)
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(pos, 3))
    const points = new T.Points(
      geo,
      new T.PointsMaterial({
        color,
        size,
        opacity,
        map: dot,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    )
    points.frustumCulled = false
    scene.add(points)
    let next = 0,
      alive = 0
    return {
      emit(x, y, z, n, spread, up, out, span) {
        for (let k = 0; k < n; k++) {
          const i = next++ % count
          pos.set([x + (Math.random() - 0.5) * spread, y, z + (Math.random() - 0.5) * spread], i * 3)
          vel.set([(Math.random() - 0.5) * out, (Math.random() - 0.3) * up, (Math.random() - 0.5) * out], i * 3)
          life[i] = span * (0.5 + Math.random() * 0.8)
        }
        alive = count
      },
      update(dt, gravity, drag) {
        if (!alive) return
        alive = 0
        const keep = Math.exp(-drag * dt)
        for (let i = 0; i < count; i++) {
          if (life[i] <= 0) continue
          alive++
          const j = i * 3
          life[i] -= dt
          vel[j + 1] -= gravity * dt
          for (let a = 0; a < 3; a++) {
            vel[j + a] *= keep
            pos[j + a] += vel[j + a] * dt
          }
          if (pos[j + 1] < 0.02) {
            pos[j + 1] = 0.02
            vel[j + 1] *= -0.3
            vel[j] *= 0.5
            vel[j + 2] *= 0.5
          }
          if (life[i] <= 0) pos[j + 1] = -99
        }
        geo.attributes.position.needsUpdate = true
      },
    }
  }
  const sparks = particles(0xffc581, 0.045, 120, 1),
    grit = particles(0xa9bcb5, 0.034, 320, 0.6)
  let forward = new V(),
    right = new V(),
    tmp = new V(),
    now = 0,
    frames = 0
  function render(p, t, dt, world, fx) {
    let sway = p.sprint ? 1.7 : p.crouch ? 0.37 : 1,
      bob = p.bob * prefs.motion,
      pace = p.pace,
      run = p.sprint ? 1 : 0
    const quake = (fx.shake || 0) * prefs.motion * 0.014
    eye.position.set(
      p.x + (Math.random() - 0.5) * quake,
      p.y +
        Math.sin(pace * 2) * 0.026 * bob * sway +
        Math.sin(t * 1.8) * 0.008 * prefs.motion +
        (Math.random() - 0.5) * quake,
      p.z + (Math.random() - 0.5) * quake,
    )
    eye.rotation.set(
      p.pitch + Math.sin(pace * 2 + 0.7) * 0.004 * bob,
      p.yaw,
      Math.cos(pace) * 0.008 * bob * sway + fx.tilt,
      'YXZ',
    )
    let fov = prefs.fov + run * 6 * prefs.motion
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
    // The torch is hand-held: it swings a little across each stride.
    tmp.addScaledVector(right, Math.sin(pace) * 0.16 * bob * sway)
    tmp.y += (Math.abs(Math.cos(pace)) - 0.5) * 0.09 * bob * sway
    if (!flash.target.position.lengthSq() || tmp.distanceTo(flash.target.position) > 5)
      flash.target.position.copy(tmp)
    flash.target.position.lerp(tmp, Math.min(1, dt * 17))
    let on = p.flash && !fx.off
    // A weak cell browns the beam out and makes it gutter.
    const cell = p.battery ?? 1,
      weak = Math.min(1, 0.3 + cell / 0.25),
      gutter = cell < 0.12 && Math.sin(t * 23) + Math.sin(t * 7.7) > 1.2 + cell * 6
    flash.intensity = on ? (fx.stutter || gutter ? 4 : 45 * weak) : 0
    flash.distance = 11 + 8 * weak
    flash.castShadow = true
    renderer.shadowMap.autoUpdate = on
    const powered = world.lights.some((l) => l.kind === 'mains' && l.on)
    hemi.intensity = fx.dark ? 0.012 : powered ? 0.075 : 0.042
    adapt += ((on ? 1 : p.hidden ? 1.5 : 1.75) - adapt) * Math.min(1, dt * (on ? 2.5 : 0.35))
    motes.position.set(
      p.x + Math.sin(t * 0.36),
      1.58 + Math.sin(t * 0.22) * 0.41,
      p.z + Math.cos(t * 0.2),
    )
    for (let l of world.lights) {
      let dist = (l.x - p.x) ** 2 + (l.z - p.z) ** 2
      l.dist = dist
      l.glow.visible = dist < 440
      l.level = !l.on
        ? 0
        : l.kind === 'emergency'
          ? 0.75 + 0.25 * Math.sin(t * 1.9 + l.x)
          : (p.finale && l.warm ? 1 + 0.6 * Math.sin(6 * t) : 1)
      if (fx.flick && dist < 100) l.level *= Math.sin(t * 38) > 0.14 ? 0.1 : 1
      // Ballasts fail as the night goes on. More of them each stage, never in the ward at first.
      l.fault ??= (Math.sin(l.x * 12.9898 + l.z * 78.233) * 43758.5453) % 1
      l.arcing = false
      if (Math.abs(l.fault) < 0.08 + 0.075 * p.stage && !(p.stage === 0 && l.z > 0)) {
        const phase = Math.sin(t * 1.3 + l.fault * 40) + Math.sin(t * 0.37 + l.fault * 9)
        l.arcing = phase > 1.5
        if (!prefs.flashFX) l.level *= 0.72
        else if (l.arcing) l.level *= Math.sin(t * 53 + l.fault * 7) > -0.25 ? 0.12 : 1
        else l.level *= 0.84 + 0.16 * Math.sin(t * 2.1 + l.fault * 30)
      }
      // A cascade has taken this tube. It stutters back on when it returns.
      if (l.cutFrom <= t && t < l.cutUntil) l.level = 0.01
      else if (prefs.flashFX && t >= l.cutUntil && t < l.cutUntil + 0.45)
        l.level *= Math.sin(t * 41 + l.x) > 0.15 ? 0.08 : 1
      // Ballasts within a few metres of the Listener sag and arc. Learn the pattern.
      let near = (l.x - (fx.ex ?? 1e4)) ** 2 + (l.z - (fx.ez ?? 1e4)) ** 2
      if (near < 30 && !fx.dark && l.on) {
        near = 1 - Math.sqrt(near) / 5.48
        const arc = Math.sin(t * 47 + l.x * 3.1) + Math.sin(t * 29.3 + l.z * 1.7) + Math.sin(t * 7.1)
        l.level *= prefs.flashFX && arc > 2.25 - near * 2.5 ? 0.05 : 1 - 0.55 * near
      }
      l.glow.material.opacity = l.level * 0.32
      l.lit.color.copy(l.col).multiplyScalar(Math.max(0.012, l.level) * 3.8)
      l.rank = l.level > 0.02 ? dist : dist + 1e6
    }
    // Only burning lamps get one of the five real lights.
    world.lights.sort((a, b) => a.rank - b.rank)
    for (let i = 0; i < 5; i++) {
      let l = world.lights[i],
        point = lights[i]
      point.position.set(l.x, l.y, l.z)
      point.color.copy(l.col)
      point.intensity = (l.warm ? 19 : 24) * l.strength * l.level
      U.lamps[i].copy(point.position).applyMatrix4(eye.matrixWorldInverse)
      U.tint[i].set(l.col.r, l.col.g, l.col.b).multiplyScalar(l.level * l.strength)
    }
    sparks.update(dt, 9.8, 0.9)
    grit.update(dt, 2.2, 2.6)
    uniforms.time.value = t
    uniforms.stress.value = fx.stress
    uniforms.beam.value = on ? 1 : 0
    uniforms.gain.value = prefs.gain * adapt
    uniforms.pulse.value = fx.pulse
    renderer.setRenderTarget(rt)
    renderer.render(scene, eye)
    renderer.setRenderTarget(small)
    renderer.render(blur, cam)
    renderer.setRenderTarget(null)
    renderer.render(post, cam)
    if (prefs.auto && dt > 0) {
      frames++
      now += dt
      if (now > 2.2) {
        let fps = frames / now,
          next = Math.max(0.55, Math.min(1, scale + (fps < 34 ? -0.12 : fps > 56 ? 0.055 : 0)))
        if (scale !== next) {
          scale = next
          resize()
        }
        frames = 0
        now = 0
      }
    }
  }
  return {
    renderer,
    scene,
    eye,
    render,
    resize,
    c,
    sparks: (x, y, z) => sparks.emit(x, y, z, 26, 0.9, 1.6, 2.6, 1.1),
    dust: (x, z) => {
      grit.emit(x, 3.72, z, 120, 6, 0.1, 0.3, 3.8)
      // A denser sift where the player is looking.
      grit.emit(x - Math.sin(eye.rotation.y) * 2.2, 3.72, z - Math.cos(eye.rotation.y) * 2.2, 110, 1.8, 0.1, 0.2, 3.8)
    },
    quality() {
      scale = 1
      resize()
    },
  }
}
