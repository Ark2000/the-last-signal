import * as T from 'three'
import { canvas, texture, tickSigns } from './surfaces.js'
import { tierOf } from './quality.js'
const V = T.Vector3
const vert = `varying vec2 uv0; void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}`
// Analytic integral of a lamp's Gaussian scattering volume along a depth-clipped ray.
// With 'cam' set, the picture is what a cheap camcorder would record: a wide
// lens that bows the edges, a rolling shutter that leans on fast pans, smear,
// edge sharpening, and sensor noise that climbs as the auto-gain digs into the dark.
const post = (lamps, aberration, cam) => `
#define LAMPS ${lamps}
#define CAM ${cam ? 1 : 0}
varying vec2 uv0;
uniform sampler2D film,zmap,glare;
uniform float time,stress,gain,beam,pulse,bloom,footage;
uniform vec2 pixel,pan;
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
 // Lens bow, and the rows of a rolling shutter read out while the camera turns.
 float k=.05*footage;
 uv=.5+(uv-.5)*(1.+k*r2)/(1.+k*1.6);
 uv.x+=footage*pan.x*(.5-uv.y)*.014;
 uv.y+=footage*pan.y*(.5-uv.x)*.006;
 vec4 p=invProj*vec4(uv*2.-1.,texture2D(zmap,uv).r*2.-1.,1.);
 vec3 pos=p.xyz/p.w;
 float dist=length(pos);vec3 ray=pos/max(.0001,dist);
 vec3 col=texture2D(film,uv).rgb;
#if CAM
 // Smear along the pan, then the camcorder's edge enhancement.
 vec2 sm=pan*vec2(-.0045,.0045)*footage;
 col=(col*2.+texture2D(film,uv+sm*.5).rgb+texture2D(film,uv+sm).rgb+texture2D(film,uv-sm*.5).rgb)/5.;
 vec3 nb=texture2D(film,uv+vec2(pixel.x*1.5,0.)).rgb+texture2D(film,uv-vec2(pixel.x*1.5,0.)).rgb
   +texture2D(film,uv+vec2(0.,pixel.y*1.5)).rgb+texture2D(film,uv-vec2(0.,pixel.y*1.5)).rgb;
 col=max(col+(col-nb*.25)*.55*footage,vec3(0.));
#endif
 ${
   aberration
     ? `vec2 offset=pixel*f*(.28+.74*r2+stress*1.4+tear*6.);
 col.r=texture2D(film,uv+offset).r;
 col.b=texture2D(film,uv-offset).b;`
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
 col+=texture2D(glare,uv).rgb*bloom;
 col*=gain*(1.-.29*r2);
 col=col/(.89+col);
 col=pow(max(col,vec3(0.)),vec3(.6));
 col=(col-.06)*1.07+.05;
 col+=vec3(-.006,.004,.009);
 // Camcorder rendition: a little desaturated, a cold cast in the shadows, hard
 // clipped whites; sensor noise refreshed at 30 frames a second, heavier and
 // blotchier in colour where the picture is dark.
 float luma=dot(col,vec3(.299,.587,.114));
 vec3 camcol=mix(vec3(luma),col,.82)+vec3(-.004,.006,.01)*(1.-luma);
 camcol=min(camcol*1.04,vec3(.97));
 float fr=floor(time*30.);
 vec2 cell=floor(gl_FragCoord.xy*.5);
 vec3 chroma=vec3(rand(cell+fr*7.1),rand(cell+fr*3.3+17.),rand(cell+fr*5.7+41.))-.5;
 float lum=rand(gl_FragCoord.xy+fr*13.)-.5;
 float dark=1.-smoothstep(.02,.5,luma);
 camcol+=(lum*(.03+.07*dark))+chroma*(.012+.05*dark);
 col=mix(col,camcol,footage);
 col*=1.-stress*r2*.23;
 col+=stress*vec3(.092,.006,0.)*r2*r2;
 col+=(gn-.5)*(.026*(1.-footage*.6)+.043*stress+tear*.6);
 gl_FragColor=vec4(col,1.);
}`
// Bloom: a chain of half-size targets. Downsampling uses a 13-tap filter with a
// soft threshold on the first step, upsampling a tent filter added back up the
// chain, so a small emitter spreads into a wide, smooth falloff.
const downFrag = `varying vec2 uv0; uniform sampler2D src; uniform vec2 texel; uniform float prefilter;
vec3 q(vec2 o){return texture2D(src,uv0+o*texel).rgb;}
void main(){
 vec3 a=q(vec2(-1.,-1.)),b=q(vec2(1.,-1.)),c=q(vec2(-1.,1.)),d=q(vec2(1.,1.));
 vec3 e=q(vec2(-2.,0.)),f=q(vec2(2.,0.)),g=q(vec2(0.,-2.)),h=q(vec2(0.,2.)),m=q(vec2(0.));
 vec3 col=(a+b+c+d)*.125+(e+f+g+h)*.0625+m*.25;
 if(prefilter>.5){
   col=min(col,vec3(24.));
   float br=max(col.r,max(col.g,col.b));
   float knee=.42,th=.62;
   float soft=clamp(br-th+knee,0.,2.*knee);
   soft=soft*soft/(4.*knee+1e-4);
   col*=max(soft,br-th)/max(br,1e-4);
   col+=m*.012;
 }
 gl_FragColor=vec4(col,1.);
}`
const upFrag = `varying vec2 uv0; uniform sampler2D src; uniform vec2 texel;
vec3 q(float x,float y){return texture2D(src,uv0+vec2(x,y)*texel).rgb;}
void main(){
 vec3 s=q(-1.,-1.)+q(1.,-1.)+q(-1.,1.)+q(1.,1.)+2.*(q(0.,-1.)+q(0.,1.)+q(-1.,0.)+q(1.,0.))+4.*q(0.,0.);
 gl_FragColor=vec4(s/16.,1.);
}`
// Airborne dust, anchored in the world. Each mote wraps around a box that
// follows the camera, so the cloud never slides with the view; it is only
// visible where the torch or a lamp catches it.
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
 // Forward scattering: motes between the eye and a light glow brightest.
 float ph1=.25+1.6*pow(max(0.,dot(V,Ld)),5.);
 vec3 c=vec3(1.,.93,.78)*torchOn*cone*ph1*1.7/(1.+dl*dl*.16);
 for(int i=0;i<LAMPS;i++){
   vec3 d=p-lampPos[i]; float k=dot(d,d);
   float ph2=.35+1.3*pow(max(0.,dot(V,normalize(d))),4.);
   c+=lampCol[i]*ph2*.3/(1.+k*1.4);
 }
 // A fleck only glints while it tumbles face-on to the light: most of the
 // cloud is a faint shimmer, with the odd brighter sparkle.
 float spin=.5+.5*sin(time*(.4+seed.w*1.3)+ph*7.);
 c*=.22+.78*pow(spin,7.);
 // Stay under the bloom threshold, so dust never turns into stars.
 c=min(c,vec3(.5));
 vec4 mv=modelViewMatrix*vec4(p,1.);
 float dist=-mv.z;
 float px=size*(.5+seed.w)*scale/max(dist,.01);
 // Close to the lens a fleck is out of focus: a wider, much dimmer disc
 // carrying the same light, never a bright ball.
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
export function view(container, prefs) {
  let tier = tierOf(prefs)
  let renderer = new T.WebGLRenderer({
    powerPreference: 'high-performance',
    antialias: false,
    alpha: false,
  })
  renderer.shadowMap.enabled = tier.shadows
  renderer.shadowMap.type = tier.soft ? T.PCFSoftShadowMap : T.PCFShadowMap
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
  flash.castShadow = tier.shadows
  flash.shadow.mapSize.set(tier.shadowSize, tier.shadowSize)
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
  const gl = renderer.getContext()
  const float =
    renderer.extensions.has('EXT_color_buffer_float') ||
    (renderer.capabilities.isWebGL2 && !!gl.getExtension('EXT_color_buffer_half_float'))
  const type = float ? T.HalfFloatType : T.UnsignedByteType
  const rt = new T.WebGLRenderTarget(1, 1, { type, depthTexture: new T.DepthTexture(1, 1) })
  const quad = new T.PlaneGeometry(2, 2),
    cam = new T.Camera()
  let U = {
    film: rt.texture,
    glare: null,
    zmap: rt.depthTexture,
    invProj: eye.projectionMatrixInverse,
    time: 0,
    stress: 0,
    gain: 1,
    beam: 1,
    pulse: 0,
    bloom: 0.5,
    footage: 1,
    pan: new T.Vector2(),
    pixel: new T.Vector2(),
    lamps: lights.map(() => new V()),
    tint: lights.map(() => new V()),
  }
  const uniforms = Object.fromEntries(Object.entries(U).map(([k, value]) => [k, { value }]))
  const material = (fragmentShader, u, blending = T.NoBlending) =>
    new T.ShaderMaterial({ uniforms: u, vertexShader: vert, fragmentShader, depthTest: false, depthWrite: false, blending })
  const screen = new T.Mesh(quad, material(post(tier.volumetric, tier.aberration, tier.camcorder), uniforms))
  screen.frustumCulled = false
  const D = { src: { value: null }, texel: { value: new T.Vector2() }, prefilter: { value: 0 } },
    Up = { src: { value: null }, texel: { value: new T.Vector2() } }
  const down = new T.Mesh(quad, material(downFrag, D)),
    up = new T.Mesh(quad, material(upFrag, Up, T.AdditiveBlending))
  down.frustumCulled = up.frustumCulled = false
  let mips = []
  function chain() {
    for (const m of mips) m.dispose()
    mips = Array.from(
      { length: tier.bloom },
      () => new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false, minFilter: T.LinearFilter }),
    )
    uniforms.glare.value = mips[0].texture
    uniforms.bloom.value = 1.15 / Math.sqrt(tier.bloom)
  }
  chain()
  let scale = 1,
    width = 1,
    height = 1
  function resize() {
    const s =
      Math.min(devicePixelRatio, tier.dpr, Math.min(tier.maxW / innerWidth, tier.maxH / innerHeight)) *
      prefs.res *
      scale
    let w = Math.max(2, Math.round(innerWidth * s)),
      h = Math.max(2, Math.round(innerHeight * s))
    width = w
    height = h
    renderer.setSize(w, h, false)
    rt.setSize(w, h)
    mips.forEach((m, i) => {
      const k = 2 ** (i + tier.bloomStart)
      m.setSize(Math.max(1, Math.ceil(w / k)), Math.max(1, Math.ceil(h / k)))
    })
    U.pixel.set(1 / w, 1 / h)
    eye.aspect = innerWidth / innerHeight
    eye.updateProjectionMatrix()
  }
  addEventListener('resize', resize)
  resize()
  function glare() {
    let src = rt
    for (let i = 0; i < mips.length; i++) {
      const ratio = i ? 1 : 2 ** (tier.bloomStart - 1)
      D.src.value = src.texture
      D.texel.value.set(ratio / src.width, ratio / src.height)
      D.prefilter.value = i ? 0 : 1
      renderer.setRenderTarget(mips[i])
      renderer.render(down, cam)
      src = mips[i]
    }
    renderer.autoClear = false
    for (let i = mips.length - 1; i > 0; i--) {
      Up.src.value = mips[i].texture
      Up.texel.value.set(1 / mips[i].width, 1 / mips[i].height)
      renderer.setRenderTarget(mips[i - 1])
      renderer.render(up, cam)
    }
    renderer.autoClear = true
  }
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
    const n = tier.motes,
      seeds = new Float32Array(n * 4)
    for (let i = 0; i < n * 4; i++) seeds[i] = Math.random()
    motes.geometry.dispose()
    motes.geometry = new T.BufferGeometry()
    motes.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3))
    motes.geometry.setAttribute('seed', new T.BufferAttribute(seeds, 4))
  }
  cloud()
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
  function particles(color, size, count, opacity, glow = 1) {
    const pos = new Float32Array(count * 3).fill(-99),
      vel = new Float32Array(count * 3),
      life = new Float32Array(count)
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(pos, 3))
    const mat = new T.PointsMaterial({
      color,
      size,
      opacity,
      map: dot,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    })
    mat.color.multiplyScalar(glow)
    const points = new T.Points(geo, mat)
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
  const sparks = particles(0xffc581, 0.045, 120, 1, 6),
    grit = particles(0xa9bcb5, 0.034, 320, 0.6),
    shards = particles(0xcfe8e0, 0.022, 160, 0.9, 2.5)
  function retier() {
    tier = tierOf(prefs)
    renderer.shadowMap.enabled = tier.shadows
    renderer.shadowMap.type = tier.soft ? T.PCFSoftShadowMap : T.PCFShadowMap
    flash.castShadow = tier.shadows
    if (flash.shadow.mapSize.x !== tier.shadowSize) {
      flash.shadow.mapSize.set(tier.shadowSize, tier.shadowSize)
      flash.shadow.map?.dispose()
      flash.shadow.map = null
    }
    lights.forEach((l, i) => (l.visible = i < tier.lights))
    screen.material.dispose()
    screen.material = material(post(tier.volumetric, tier.aberration, tier.camcorder), uniforms)
    chain()
    cloud()
    scale = 1
    resize()
  }
  lights.forEach((l, i) => (l.visible = i < tier.lights))
  let forward = new V(),
    right = new V(),
    tmp = new V(),
    now = 0,
    frames = 0
  // Hand-held camera: how fast the view is turning (for the shutter and the
  // smear), the jolt of each footfall, and the roll into a turn.
  let lastYaw = 0,
    lastPitch = 0,
    panX = 0,
    panY = 0,
    kick = 0,
    lean = 0
  // Smooth wander from a few incommensurate sines: no two seconds alike.
  const wander = (t, f, a, b) =>
    Math.sin(t * f + a) * 0.5 + Math.sin(t * f * 2.13 + b) * 0.3 + Math.sin(t * f * 4.71 + a + b) * 0.2
  function render(p, t, dt, world, fx) {
    let sway = p.sprint ? 1.7 : p.crouch ? 0.37 : 1,
      bob = p.bob * prefs.motion,
      pace = p.pace,
      run = p.sprint ? 1 : 0
    const camcorder = prefs.footage ? 1 : 0,
      held = camcorder * prefs.motion
    if (dt > 0) {
      let dy = p.yaw - lastYaw
      dy = Math.atan2(Math.sin(dy), Math.cos(dy))
      // A jump larger than any hand can turn in one frame is a cut, not a pan.
      if (Math.abs(dy) > 0.5 || Math.abs(p.pitch - lastPitch) > 0.5) {
        dy = 0
        lastPitch = p.pitch
      }
      const k = Math.min(1, dt * 14)
      panX += (Math.max(-8, Math.min(8, dy / dt)) - panX) * k
      panY += (Math.max(-8, Math.min(8, (p.pitch - lastPitch) / dt)) - panY) * k
      lean += (Math.max(-0.05, Math.min(0.05, -panX * 0.014)) - lean) * Math.min(1, dt * 5)
    }
    lastYaw = p.yaw
    lastPitch = p.pitch
    if (p.step) kick = p.sprint ? 1.5 : p.crouch ? 0.35 : 1
    kick *= Math.exp(-dt * 10)
    const shake = held * (0.0024 + 0.0035 * p.bob * sway + 0.006 * fx.stress)
    const quake = (fx.shake || 0) * prefs.motion * 0.014
    eye.position.set(
      p.x + (Math.random() - 0.5) * quake,
      p.y +
        Math.sin(pace * 2) * 0.026 * bob * sway +
        Math.sin(t * 1.8) * 0.008 * prefs.motion -
        kick * 0.014 * held +
        (Math.random() - 0.5) * quake,
      p.z + (Math.random() - 0.5) * quake,
    )
    eye.rotation.set(
      p.pitch + Math.sin(pace * 2 + 0.7) * 0.004 * bob + wander(t, 1.13, 4, 7) * shake + kick * 0.007 * held,
      p.yaw + wander(t, 0.91, 1, 2) * shake,
      Math.cos(pace) * 0.008 * bob * sway + fx.tilt + wander(t, 0.67, 3, 5) * shake * 1.5 + lean * held,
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
    renderer.shadowMap.autoUpdate = on && tier.shadows
    const powered = world.lights.some((l) => l.kind === 'mains' && l.on)
    hemi.intensity = fx.dark ? 0.012 : powered ? 0.075 : 0.042
    tickSigns(t, fx.dark ? 0.03 : powered ? 1 : 0.5, prefs.flashFX)
    adapt += ((on ? 1 : p.hidden ? 1.5 : 1.75) - adapt) * Math.min(1, dt * (on ? 2.5 : 0.35))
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
      l.glow.material.opacity = l.level * (l.kind === 'emergency' ? 0.22 : 0.12)
      // A dead or dark tube still shows its frosted glass, faintly.
      l.lit.color.copy(l.col).multiplyScalar(Math.max(0.006, l.level * (l.kind === 'emergency' ? 3.2 : 4.6)))
      if (l.spill) {
        l.spill.visible = l.glow.visible && l.level > 0.01
        l.spill.material.opacity = l.level * l.spill.userData.k
      }
      l.rank = l.level > 0.02 ? dist : dist + 1e6
    }
    // Only burning lamps get one of the five real lights.
    world.lights.sort((a, b) => a.rank - b.rank)
    for (let i = 0; i < 5; i++) {
      let l = world.lights[i],
        point = lights[i],
        live = i < tier.lights
      point.position.set(l.x, l.y, l.z)
      point.color.copy(l.col)
      point.intensity = (l.warm ? 19 : 24) * l.strength * l.level
      U.lamps[i].copy(point.position).applyMatrix4(eye.matrixWorldInverse)
      U.tint[i].set(l.col.r, l.col.g, l.col.b).multiplyScalar(live ? l.level * l.strength : 0)
      M.lampPos.value[i].copy(point.position)
      M.lampCol.value[i].set(l.col.r, l.col.g, l.col.b).multiplyScalar(live ? l.level * l.strength : 0)
    }
    // Lamps without a real light keep a painted pool of light under them.
    world.lights.forEach((l, i) => {
      if (!l.pool) return
      l.pool.visible = l.glow.visible && l.level > 0.01 && i >= tier.lights
      l.pool.material.opacity = l.level * l.strength * l.pool.userData.k
    })
    sparks.update(dt, 9.8, 0.9)
    grit.update(dt, 2.2, 2.6)
    shards.update(dt, 9.8, 0.4)
    M.origin.value.copy(eye.position)
    M.time.value = t
    M.scale.value = height / (2 * Math.tan((eye.fov * Math.PI) / 360))
    M.torchPos.value.copy(flash.position)
    M.torchDir.value.copy(flash.target.position).sub(flash.position).normalize()
    M.torchOn.value = on ? flash.intensity / 45 : 0
    uniforms.time.value = t
    uniforms.stress.value = fx.stress
    uniforms.beam.value = on ? 1 : 0
    uniforms.gain.value = prefs.gain * adapt
    uniforms.pulse.value = fx.pulse
    uniforms.footage.value = camcorder
    uniforms.pan.value.set(panX, panY).multiplyScalar(camcorder)
    renderer.setRenderTarget(rt)
    renderer.render(scene, eye)
    glare()
    renderer.setRenderTarget(null)
    renderer.render(screen, cam)
    if (prefs.auto && dt > 0) {
      frames++
      now += dt
      if (now > 2.2) {
        let fps = frames / now,
          next = Math.max(0.5, Math.min(1, scale + (fps < 34 ? -0.12 : fps > 56 ? 0.055 : 0)))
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
    get tier() {
      return tier
    },
    sparks: (x, y, z) => sparks.emit(x, y, z, 26, 0.9, 1.6, 2.6, 1.1),
    shatter: (x, y, z) => shards.emit(x, y, z, 34, 0.12, 2.4, 2.2, 1.6),
    dust: (x, z) => {
      grit.emit(x, 3.72, z, 120, 6, 0.1, 0.3, 3.8)
      // A denser sift where the player is looking.
      grit.emit(x - Math.sin(eye.rotation.y) * 2.2, 3.72, z - Math.cos(eye.rotation.y) * 2.2, 110, 1.8, 0.1, 0.2, 3.8)
    },
    quality() {
      retier()
    },
  }
}
