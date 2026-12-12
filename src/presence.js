import * as THREE from 'three'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const random = (a, b) => a + Math.random() * (b - a)
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const point = ({ x, z }) => ({ x, z })
const difference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
const approach = (a, b, rate, dt) => b + (a - b) * Math.exp(-dt * rate)
const V = THREE.Vector3

// Tileable pores, branching stains, and vertical streaks. Sample in bind
// coordinates so the pigmentation travels with the skinned surface.
function tissue() {
  const n = 256,
    data = new Uint8Array(n * n * 4)
  const grain = new Float32Array(n * n)
  let seed = 134
  for (let i = 0; i < n * n; i++) grain[i] = (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296
  function noise(x, y, f) {
    const px = (x * f) / n,
      py = (y * f) / n
    const i = Math.floor(px),
      j = Math.floor(py)
    const a = px - i,
      b = py - j
    const x0 = i & (f - 1),
      x1 = (i + 1) & (f - 1),
      y0 = (j & (f - 1)) * n,
      y1 = ((j + 1) & (f - 1)) * n
    return (
      (grain[y0 + x0] * (1 - a) + grain[y0 + x1] * a) * (1 - b) +
      (grain[y1 + x0] * (1 - a) + grain[y1 + x1] * a) * b
    )
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = y * n + x
      const warp = noise(x, y, 8) * 19 + noise(x, y, 32) * 4.6
      const veins = Math.abs(noise(x + warp, y, 8) + 0.17 * noise(x, y, 32) - 0.55)
      const stain = clamp(0.17 - veins) * 3.3
      const fiber = noise(x + warp * 0.47, y * 0.25, 64)
      const value = clamp(0.45 + 0.34 * noise(x, y, 16) + 0.25 * grain[k] + 0.25 * fiber - stain)
      data[k * 4] = 255 * value
      data[k * 4 + 1] = 255 * value * (1 - stain * 0.54)
      data[k * 4 + 2] = 255 * value * (1 - stain * 0.7)
      data[k * 4 + 3] = 255
    }
  const tex = new THREE.DataTexture(data, n, n)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.generateMipmaps = tex.needsUpdate = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  return tex
}

// The Listener. Skin is lofted around a bind skeleton, including the long
// instrument leads that have grown back into its shoulders. One draw for
// the skin and a second unlit draw for the tiny glints inside its sockets.
function listener() {
  const root = new THREE.Group()
  const bones = [],
    bind = [],
    vertices = [],
    colors = [],
    faces = [],
    joints = [],
    weights = []
  function bone(parent, x, y, z) {
    const b = new THREE.Bone()
    b.idInRig = bones.length
    b.position.set(x, y, z)
    bind.push(b.position.clone())
    if (parent) {
      b.position.sub(bind[parent.idInRig])
      parent.add(b)
    }
    bones.push(b)
    return b
  }
  // Profiles are [x, y, z, width radius, depth radius, bone, blend bone, blend weight].
  function loft(rows, color, n = 10, ridge = 0.035) {
    const start = vertices.length / 3
    const centers = rows.map((row) => new V(...row.slice(0, 3)))
    const c = new THREE.Color(color)
    let axis = new V(1, 0, 0)
    for (let i = 0; i < rows.length; i++) {
      const [, , , w, h, b, other = b, f = 0] = rows[i]
      const tangent = centers[Math.min(i + 1, rows.length - 1)]
        .clone()
        .sub(centers[Math.max(i - 1, 0)])
        .normalize()
      if (Math.abs(axis.dot(tangent)) > 0.96) axis = new V(0, 1, 0)
      axis.addScaledVector(tangent, -axis.dot(tangent)).normalize()
      const across = tangent.clone().cross(axis)
      for (let j = 0; j < n; j++) {
        const a = (j * 2 * Math.PI) / n
        const wrinkle = Math.sin(a * 5 + i * 0.34) * 0.65 + Math.cos(a * 3 + i * 0.79) * 0.35
        const p = centers[i]
          .clone()
          .addScaledVector(axis, Math.cos(a) * w * (1 + wrinkle * ridge))
          .addScaledVector(across, Math.sin(a) * h * (1 + wrinkle * ridge))
        const l = 1 + wrinkle * 0.31
        vertices.push(p.x, p.y, p.z)
        colors.push(c.r * l, c.g * l, c.b * l)
        joints.push(b.idInRig, other.idInRig, 0, 0)
        weights.push(1 - f, f, 0, 0)
        if (i > 0) {
          const k = start + (i - 1) * n
          const u = k + j,
            v = k + ((j + 1) % n)
          faces.push(u, v, u + n, u + n, v, v + n)
        }
      }
    }
  }
  function cord(b, coords, r, color, tip = r, count = 8) {
    const curve = new THREE.CatmullRomCurve3(coords.map((v) => new V(...v)))
    const path = curve.getPoints(count)
    loft(
      path.map((v, i) => {
        const size = r + ((tip - r) * i) / count
        return [v.x, v.y, v.z, size, size, b]
      }),
      color,
      6,
    )
  }
  const skin = 0x332f2b,
    sinew = 0x655b4b,
    resin = 0x161917,
    boneTint = 0xaca895
  const hips = bone(null, 0, 1.085, -0.06)
  const spine = bone(hips, 0, 1.375, -0.077)
  const neck = bone(spine, 0, 1.997, 0.048)
  const head = bone(neck, 0, 2.172, 0.17)
  loft(
    [
      [0, 0.958, -0.052, 0.018, 0.012, hips],
      [0, 1.01, -0.075, 0.132, 0.081, hips],
      [0, 1.128, -0.093, 0.169, 0.101, hips],
      [0, 1.184, -0.099, 0.134, 0.082, hips],
      [0, 1.313, -0.09, 0.08, 0.068, hips, spine, 0.25],
      [0.009, 1.439, -0.083, 0.089, 0.075, spine, hips, 0.35],
      [0.012, 1.528, -0.055, 0.136, 0.096, spine],
      [0, 1.672, -0.037, 0.201, 0.11, spine],
      [0, 1.807, -0.033, 0.221, 0.131, spine],
      [0, 1.901, -0.04, 0.25, 0.114, spine],
      [0, 1.959, -0.048, 0.279, 0.105, spine],
      [0, 2.016, -0.044, 0.129, 0.085, spine],
      [0, 2.049, -0.037, 0.035, 0.045, spine],
    ],
    skin,
    18,
    0.09,
  )
  loft(
    [
      [0, 1.883, -0.04, 0.087, 0.06, spine],
      [0, 1.99, 0.018, 0.107, 0.08, neck, spine, 0.55],
      [0, 2.073, 0.096, 0.061, 0.061, neck],
      [0, 2.18, 0.161, 0.065, 0.056, head, neck, 0.25],
      [0, 2.228, 0.18, 0.024, 0.04, head],
    ],
    sinew,
    12,
  )
  // Stretched, porcelain-pale face. An open vertical cleft runs down to the underside.
  loft(
    [
      [0, 1.969, 0.226, 0.016, 0.016, head],
      [0, 2.016, 0.239, 0.048, 0.043, head],
      [0, 2.073, 0.213, 0.069, 0.081, head],
      [0, 2.122, 0.205, 0.078, 0.101, head],
      [0, 2.173, 0.201, 0.105, 0.111, head],
      [0, 2.212, 0.193, 0.107, 0.116, head],
      [0, 2.235, 0.197, 0.111, 0.123, head],
      [0, 2.302, 0.175, 0.109, 0.125, head],
      [0, 2.354, 0.162, 0.088, 0.099, head],
      [0, 2.385, 0.152, 0.043, 0.05, head],
      [0, 2.392, 0.15, 0.001, 0.001, head],
    ],
    boneTint,
    20,
    0.024,
  )
  loft(
    [
      [0, 1.983, 0.251, 0.004, 0.012, head],
      [0, 2.026, 0.277, 0.021, 0.014, head],
      [0, 2.086, 0.296, 0.033, 0.017, head],
      [0, 2.132, 0.303, 0.024, 0.01, head],
      [0, 2.172, 0.313, 0.003, 0.004, head],
    ],
    0x0b0808,
    10,
  )
  const limbs = []
  const glints = []
  for (const s of [-1, 1]) {
    const arm = bone(spine, s * 0.277, 1.918, -0.015)
    const elbow = bone(arm, s * 0.39, 1.338, -0.067)
    const wrist = bone(elbow, s * 0.406, 0.846, 0.112)
    const leg = bone(hips, s * 0.113, 1.041, -0.066)
    const knee = bone(leg, s * 0.139, 0.579, 0.082)
    const ankle = bone(knee, s * 0.163, 0.121, -0.044)
    limbs.push({ s, arm, elbow, wrist, leg, knee, ankle })
    const mirror = (rows) => rows.map(([x, ...tail]) => [x * s, ...tail])
    loft(
      mirror([
        [0.047, 2.153, 0.279, 0.002, 0.001, head],
        [0.047, 2.166, 0.29, 0.026, 0.017, head],
        [0.051, 2.185, 0.295, 0.037, 0.028, head],
        [0.056, 2.205, 0.293, 0.039, 0.027, head],
        [0.058, 2.22, 0.291, 0.031, 0.02, head],
        [0.061, 2.235, 0.281, 0.004, 0.002, head],
      ]),
      0x090a09,
      16,
    )
    cord(
      head,
      mirror([
        [0.018, 2.192, 0.305],
        [0.04, 2.14, 0.296],
        [0.057, 2.103, 0.264],
        [0.044, 2.023, 0.26],
      ]),
      0.007,
      0x3e322c,
      0.001,
    )
    cord(
      head,
      mirror([
        [0.037, 2.092, 0.285],
        [0.029, 2.061, 0.291],
        [0.018, 2.023, 0.281],
        [0.011, 1.977, 0.25],
      ]),
      0.007,
      sinew,
      0.002,
    )
    cord(
      head,
      mirror([
        [0.043, 2.199, 0.31],
        [0.023, 2.23, 0.321],
        [0.032, 2.269, 0.305],
        [0.031, 2.304, 0.291],
      ]),
      0.003,
      0x302922,
      0.0007,
    )
    cord(
      head,
      mirror([
        [0.078, 2.194, 0.294],
        [0.071, 2.147, 0.285],
        [0.059, 2.124, 0.275],
        [0.06, 2.064, 0.254],
      ]),
      0.005,
      0x171714,
      0.001,
    )
    for (let j = 0; j < 8; j++) {
      const y = 2.041 + j * 0.012 + s * 0.002,
        z = 0.288 + 0.038 * Math.sin((j + 1) * 0.226)
      const width = 0.026 + 0.008 * Math.sin(j * 0.45)
      cord(
        head,
        mirror([
          [width, y, z - 0.018],
          [width * 0.82, y + 0.003, z - 0.006],
          [0.014 + 0.005 * Math.sin(j * 2.4), y - 0.008, z - 0.002],
        ]),
        0.0035,
        0x998d75,
        0.0006,
        3,
      )
    }
    glints.push([s * 0.05, 0.024, 0.152])
    loft(
      mirror([
        [0.195, 1.96, -0.03, 0.04, 0.045, spine],
        [0.262, 1.961, -0.018, 0.081, 0.081, arm, spine, 0.61],
        [0.295, 1.892, -0.014, 0.088, 0.08, arm],
        [0.326, 1.795, -0.013, 0.071, 0.062, arm],
        [0.35, 1.681, -0.027, 0.052, 0.058, arm],
        [0.373, 1.469, -0.065, 0.035, 0.034, arm],
        [0.393, 1.34, -0.071, 0.046, 0.042, elbow, arm, 0.5],
        [0.408, 1.272, -0.049, 0.038, 0.04, elbow],
        [0.427, 1.165, -0.014, 0.051, 0.05, elbow],
        [0.421, 1.049, 0.041, 0.033, 0.039, elbow],
        [0.401, 0.848, 0.111, 0.023, 0.024, wrist, elbow, 0.55],
        [0.402, 0.797, 0.126, 0.051, 0.019, wrist],
        [0.4, 0.734, 0.137, 0.048, 0.02, wrist],
        [0.404, 0.721, 0.135, 0.005, 0.008, wrist],
      ]),
      skin,
      12,
      0.082,
    )
    // Five spindly phalanges separated by small, irregular gaps.
    for (let j = -2; j <= 2; j++) {
      const x = 0.401 + j * 0.021
      const end = 0.473 + 0.025 * j * j + (j === -2 ? 0.077 : 0.001)
      const top = j === -2 ? 0.79 : 0.756
      cord(
        wrist,
        mirror([
          [x, top, 0.128],
          [x + j * 0.006, top - 0.073, 0.112],
          [x + j * 0.012, end + 0.064, 0.17],
          [x + j * 0.019, end, 0.172],
          [x + j * 0.016, end - 0.029, 0.138],
        ]),
        0.012,
        0x494437,
        0.002,
        7,
      )
    }
    loft(
      mirror([
        [0.081, 1.159, -0.064, 0.048, 0.047, hips],
        [0.114, 1.075, -0.073, 0.086, 0.089, leg, hips, 0.59],
        [0.14, 1.008, -0.041, 0.08, 0.087, leg],
        [0.156, 0.894, 0.001, 0.073, 0.078, leg],
        [0.154, 0.763, 0.036, 0.051, 0.053, leg],
        [0.137, 0.639, 0.073, 0.033, 0.046, leg],
        [0.14, 0.581, 0.084, 0.046, 0.049, knee, leg, 0.5],
        [0.14, 0.536, 0.066, 0.037, 0.039, knee],
        [0.144, 0.461, 0.002, 0.051, 0.061, knee],
        [0.152, 0.376, -0.028, 0.047, 0.048, knee],
        [0.161, 0.194, -0.044, 0.025, 0.027, knee],
        [0.165, 0.107, -0.043, 0.029, 0.039, ankle, knee, 0.55],
        [0.166, 0.069, -0.037, 0.036, 0.058, ankle],
        [0.166, 0.044, 0.056, 0.052, 0.036, ankle],
        [0.166, 0.033, 0.19, 0.047, 0.019, ankle],
        [0.166, 0.028, 0.225, 0.001, 0.007, ankle],
      ]),
      resin,
      11,
      0.085,
    )
    cord(
      knee,
      mirror([
        [0.14, 0.562, 0.104],
        [0.15, 0.465, 0.062],
        [0.166, 0.279, -0.006],
        [0.163, 0.137, -0.011],
      ]),
      0.013,
      sinew,
      0.004,
    )
    cord(
      elbow,
      mirror([
        [0.404, 1.32, -0.031],
        [0.411, 1.106, 0.048],
        [0.4, 0.865, 0.129],
      ]),
      0.013,
      sinew,
      0.004,
    )
    cord(
      spine,
      mirror([
        [0.015, 1.884, 0.069],
        [0.103, 1.915, 0.083],
        [0.186, 1.945, 0.065],
        [0.276, 1.964, 0.024],
      ]),
      0.018,
      sinew,
      0.011,
    )
    for (let j = 0; j < 8; j++) {
      const y = 1.883 - j * 0.046
      const w = 1 - j * j * 0.007
      cord(
        spine,
        mirror([
          [0.008, y, 0.097 - j * 0.006],
          [0.104 * w, y + 0.016, 0.101 - j * 0.006],
          [0.194 * w, y + 0.009, 0.059 - j * 0.006],
          [0.221 * w, y - 0.018, -0.055],
          [0.135 * w, y - 0.074, -0.123],
        ]),
        0.007,
        sinew,
        0.013,
      )
    }
    // Loose black electrode leads, forming the broken outline of a receiver.
    for (let i = 0; i < 3; i++) {
      const w = 0.26 + i * 0.067,
        top = 2.16 + i * 0.087 + s * 0.091
      cord(
        spine,
        mirror([
          [0.094, 1.785, -0.136],
          [0.145, 2.075, -0.223],
          [w * 0.95, top, -0.118],
          [w, top - 0.07, -0.093],
          [0.337, 1.95, -0.126],
          [0.18, 1.657, -0.128],
        ]),
        0.009,
        resin,
        0.006,
        18,
      )
    }
    cord(
      spine,
      mirror([
        [0.261, 1.95, -0.032],
        [0.287, 1.565, -0.214],
        [0.178, 1.297, -0.169],
        [0.203, 1.093, -0.138],
        [0.104, 1.19, -0.103],
      ]),
      0.008,
      0x514032,
      0.004,
      14,
    )
  }
  cord(
    spine,
    [
      [0, 1.51, 0.035],
      [0, 1.753, 0.096],
      [0, 1.856, 0.091],
      [0, 1.928, 0.068],
    ],
    0.012,
    sinew,
    0.018,
  )
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  const uv = []
  for (let i = 0; i < vertices.length; i += 3)
    uv.push(
      (vertices[i] + 0.29 * vertices[i + 2]) * 2.35,
      (vertices[i + 1] - 0.34 * vertices[i + 2]) * 2.35,
    )
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4))
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
  geometry.setIndex(faces)
  geometry.computeVertexNormals()
  const map = tissue()
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map,
    bumpMap: map,
    bumpScale: 0.0014,
    roughness: 0.52,
    metalness: 0.09,
  })
  // A trace of subsurface glow lets the skull resolve before the beam finds it.
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(.047,.060,.061);',
    )
  }
  const mesh = new THREE.SkinnedMesh(geometry, mat)
  mesh.frustumCulled = false
  mesh.castShadow = true
  mesh.add(hips)
  mesh.bind(new THREE.Skeleton(bones))
  root.add(mesh)
  const eyeGeo = new THREE.BufferGeometry().setFromPoints(glints.map((v) => new V(...v)))
  const eyes = new THREE.Points(
    eyeGeo,
    new THREE.PointsMaterial({ color: 0xffefd1, size: 0.029, fog: true }),
  )
  eyes.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_particle_fragment>',
      '#include <map_particle_fragment>\n if(length(gl_PointCoord-vec2(.5))>.495) discard;',
    )
  }
  eyes.frustumCulled = false
  head.add(eyes)
  let gait = 0,
    speed = 0,
    tilt = 0.46,
    attack = 0,
    targetTilt = 0.46,
    nextTilt = 0
  const pose = (dt, t, mode, velocity, gaze, burn, crawl = 0) => {
    speed = approach(speed, velocity, 9, dt)
    gait += speed * dt * 3.54
    const walk = clamp(speed / 0.85),
      wave = Math.sin(gait)
    attack = approach(attack, mode === 'chase' ? 1 : 0, 6, dt)
    if (t >= nextTilt) {
      targetTilt = (Math.random() > 0.5 ? -1 : 1) * random(0.26, 0.83)
      nextTilt = t + random(2.2, 6.5)
    }
    tilt = approach(tilt, targetTilt, 19, dt)
    hips.position.y = 1.08 - 0.043 * walk * Math.abs(wave) - 0.094 * attack + 0.004 * Math.sin(t * 2)
    hips.rotation.y = 0.125 * wave * walk
    spine.rotation.y = -0.235 * wave * walk
    spine.rotation.x = 0.052 + 0.345 * attack + 0.055 * walk + 0.018 * Math.sin(t * 2.7) - burn * 0.28
    // Fold through the low shutter in Stores, keeping the face forward.
    hips.position.y = hips.position.y * (1 - crawl) + 0.53 * crawl
    spine.rotation.x = spine.rotation.x * (1 - crawl) + 1.51 * crawl
    spine.rotation.z = 0.045 * wave * walk + 0.034 * Math.sin(t * 1.41)
    neck.rotation.x = -spine.rotation.x * 0.78
    head.rotation.order = 'YXZ'
    head.rotation.y = clamp(gaze, -1.18, 1.18) + 0.028 * Math.cos(5 * t) + burn * 0.146 * Math.sin(35 * t)
    head.rotation.x = 0.24 - 0.09 * attack + 0.03 * Math.sin(4 * t) - burn * 0.33
    head.rotation.z = tilt * (1 - 0.75 * attack) + Math.sin(t * 23) * 0.013
    for (const { s, arm, elbow, wrist, leg, knee, ankle } of limbs) {
      const stride = s * wave * walk
      leg.rotation.x = -stride * (0.41 + 0.29 * attack) - 0.134 * attack
      knee.rotation.x = Math.max(0, Math.cos(gait) * s) * walk * (0.51 + 0.31 * attack)
      ankle.rotation.x = -0.58 * (knee.rotation.x + leg.rotation.x)
      arm.rotation.x = 0.335 * stride - 0.12 - 0.91 * attack - 0.35 * burn
      arm.rotation.z = s * (0.065 + 0.18 * attack + 0.06 * Math.sin(t * 1.64 + s) + burn * 0.48)
      elbow.rotation.x = -0.125 - 0.13 * Math.sin(t * 2.07 + s) - attack * 0.396
      wrist.rotation.z = -0.16 * s + 0.18 * Math.sin(t * 2 + s)
      wrist.rotation.y = Math.sin(t * 1.7 + s) * 0.43
      if (crawl) {
        const bend = (old, value) => old + (value - old) * crawl
        leg.rotation.x = bend(leg.rotation.x, -1.06 - 0.22 * stride)
        knee.rotation.x = bend(knee.rotation.x, 2.1 + 0.21 * stride)
        ankle.rotation.x = bend(ankle.rotation.x, -1.12)
        arm.rotation.x = bend(arm.rotation.x, -1.16 + 0.22 * stride)
        elbow.rotation.x = bend(elbow.rotation.x, -1.42 - 0.21 * stride)
        wrist.rotation.x = -0.29 * crawl
      } else wrist.rotation.x = 0
    }
  }
  return { root, pose }
}

// The nav graph stores geometry, never a patrol route. Doorways are retested
// while searching. The final movement probe also catches doors mid-swing.
const radius = 0.246
export class Navigator {
  constructor(world, r = radius) {
    this.world = world
    this.r = r
    this.nodes = world.nodes
    this.graph = this.nodes.map(() => [])
    for (let i = 0; i < this.nodes.length; i++) {
      for (let j = 0; j < i; j++) {
        const cost = distance(this.nodes[i], this.nodes[j])
        if (cost > 4.65 || cost < 0.01) continue
        const edge = { checked: -1, cost }
        this.graph[i].push({ index: j, edge })
        this.graph[j].push({ index: i, edge })
      }
    }
  }
  canWalk(a, b) {
    if (distance(a, b) < 0.005) return true
    // Actor collision uses an axis-aligned footprint. Test the two extreme
    // corners of its swept area, including when it cuts across a prop.
    const r = this.r,
      s = (a.z - b.z) * (a.x - b.x) > 0 ? -r : r
    return (
      this.world.clear(a.x, a.z, b.x, b.z) &&
      this.world.clear(a.x + r, a.z + s, b.x + r, b.z + s) &&
      this.world.clear(a.x - r, a.z - s, b.x - r, b.z - s)
    )
  }
  route(start, goal, t) {
    if (this.canWalk(start, goal)) return { path: [point(goal)], complete: true }
    const nodes = this.nodes
    const scores = new Float32Array(nodes.length).fill(Infinity)
    const parents = new Int32Array(nodes.length).fill(-1)
    const closed = new Uint8Array(nodes.length)
    const h = nodes.map((n) => distance(n, goal))
    const open = []
    for (let i = 0; i < nodes.length; i++) {
      const d = distance(start, nodes[i])
      if (d < 3.98 && this.canWalk(start, nodes[i]) && this.world.free(nodes[i].x, nodes[i].z, this.r)) {
        scores[i] = d
        open.push(i)
      }
    }
    let best = -1,
      complete = false
    while (open.length) {
      let k = 0
      for (let i = 1; i < open.length; i++) {
        if (scores[open[i]] + h[open[i]] < scores[open[k]] + h[open[k]]) k = i
      }
      const cur = open[k]
      open[k] = open[open.length - 1]
      open.pop()
      if (closed[cur]) continue
      closed[cur] = 1
      if (best < 0 || h[cur] < h[best]) best = cur
      if (h[cur] < 4 && this.canWalk(nodes[cur], goal)) {
        complete = true
        best = cur
        break
      }
      for (const { index, edge } of this.graph[cur]) {
        const d = scores[cur] + edge.cost
        if (closed[index] || scores[index] <= d + 0.001) continue
        if (edge.checked <= t) {
          edge.clear =
            this.world.free(nodes[index].x, nodes[index].z, this.r) &&
            this.canWalk(nodes[cur], nodes[index])
          edge.checked = t + (edge.clear ? 1.25 : 0.42)
        }
        if (!edge.clear) continue
        scores[index] = d
        parents[index] = cur
        open.push(index)
      }
    }
    const path = complete ? [point(goal)] : []
    for (let i = best; i >= 0; i = parents[i]) path.push(nodes[i])
    path.reverse()
    // String pulling stops the creature zigzagging along the navigation grid.
    let skip = 0
    for (let i = Math.min(path.length - 1, 7); i > 0; i--) {
      if (this.canWalk(start, path[i])) {
        skip = i
        break
      }
    }
    return { path: path.slice(skip), complete }
  }
}

const lookDot = (p, n) =>
  (Math.sin(p.yaw) * (p.x - n.x) + Math.cos(p.yaw) * (p.z - n.z)) / Math.max(0.01, distance(p, n))
const inSight = (w, p, n) => w.clear(p.x, p.z, n.x, n.z)

// Environmental events and the physical stalker share a tension curve and
// recovery period, so an encounter consumes the director's next scare.
export class Presence {
  constructor(scene, world, emit) {
    this.world = world
    this.emit = emit
    this.actor = listener()
    scene.add(this.actor.root)
    this.nav = new Navigator(world)
    this.reset({})
  }
  reset(p = {}) {
    this.mode = 'dormant'
    this.elapsed = 0
    this.time = 0
    this.actor.root.visible = false
    this.x = this.z = 1000
    this.yaw = 0
    this.distance = Infinity
    this.visible = this.chasing = this.quiet = this.dead = false
    this.zone = p.zone
    this.visits = new Map()
    this.visits.set(p.zone, 1)
    this.tension = 0.07
    this.familiarity =
      this.dwell =
      this.still =
      this.hurry =
      this.movement =
      this.scanning =
      this.recent =
        0
    this.lastYaw = p.yaw || 0
    this.trail = []
    this.stepCount = 0
    this.echoes = 0
    this.echoQueue = []
    this.lastEvents = []
    this.phase = 'build'
    this.phaseTime = random(18, 32)
    this.eventTime = random(10, 17)
    this.silence = 0
    this.spawnIn = random(8, 15)
    this.stage = p.stage || 0
    this.finale = false
    this.launching = false
    this.exposure = this.burn = this.contact = this.crawl = 0
    this.memory = null
    this.goal = null
    this.repath =
      this.remember =
      this.grace =
      this.noiseMemory =
      this.beamCooldown =
      this.revealCooldown =
        0
    this.path = []
    this.nextTurn = this.nextPick = 0
    this.lastRetreat = null
    this.ghost = null
    this.ghosts = 0
    this.nextGhost = random(16, 30)
    this.nextMimic = random(30, 50)
    this.bangAt = 0
    for (const edges of this.nav.graph) for (const { edge } of edges) edge.checked = -1
  }
  change(mode) {
    this.ghost = null
    this.elapsed = this.repath = 0
    this.nextPick = 0
    this.path = []
    this.goal = null
    this.mode = mode
    this.chasing = mode === 'chase'
    if (mode === 'chase') {
      this.scare(1)
      this.emit('screech', this.x, this.z)
      this.grace = Math.max(this.grace, 1.35)
      this.pursuit = random(9, 15)
    } else if (mode === 'watch') {
      this.patience = random(1.35, 2.7)
      this.silence = random(0.7, 1.5)
    } else if (mode === 'retreat') {
      this.rest = random(7, 14)
      this.memory = null
      this.remember = this.exposure = this.noiseMemory = this.contact = 0
    } else if (mode === 'dormant') {
      this.spawnIn = random(14, 29)
      this.actor.root.visible = this.visible = false
      this.x = this.z = 1000
      this.distance = Infinity
      this.memory = null
      this.remember = this.contact = this.exposure = this.burn = this.noiseMemory = 0
    }
  }
  scare(strength) {
    this.recent = Math.max(strength, this.recent)
    this.eventTime = Math.max(this.eventTime, 8 + 12 * strength)
    this.echoes = 0
    this.echoQueue.length = 0
  }
  direct(dt, p) {
    this.dwell += dt
    if (this.zone !== p.zone) {
      this.zone = p.zone
      this.dwell = 0
      const count = this.visits.get(p.zone) || 0
      this.familiarity = clamp(count * 0.36)
      this.visits.set(p.zone, count + 1)
    }
    this.still = p.moving ? 0 : this.still + dt
    this.hurry = approach(this.hurry, p.moving && p.sprint ? 1 : 0, 0.13, dt)
    this.movement = approach(this.movement, p.moving ? 1 : 0, 0.18, dt)
    this.scanning = approach(
      this.scanning,
      clamp(Math.abs(difference(p.yaw, this.lastYaw)) / Math.max(0.001, dt) / 2),
      0.91,
      dt,
    )
    this.lastYaw = p.yaw
    this.recent = Math.max(0, this.recent - dt * 0.064)
    this.phaseTime -= dt
    this.silence -= dt
    if (this.phaseTime <= 0) {
      if (this.phase === 'build') {
        this.phase = 'anticipation'
        this.phaseTime = random(10, 17)
        this.silence = random(1.2, 3.2)
      } else if (this.phase === 'anticipation') {
        this.phase = 'release'
        this.phaseTime = random(10, 21)
      } else {
        this.phase = 'build'
        this.phaseTime = random(24, 44)
      }
    }
    const closeness = clamp(1 - this.distance / 18)
    const estimate =
      0.052 +
      0.04 * p.stage +
      0.06 * this.hurry +
      0.12 * this.scanning +
      0.067 * clamp(this.still / 9) +
      0.17 * this.recent +
      (this.phase === 'anticipation' ? 0.17 : this.phase === 'release' ? -0.155 : 0) +
      0.46 * closeness +
      (this.visible ? 0.14 : 0)
    const target = this.chasing ? 0.97 : this.finale ? 0.82 : clamp(estimate, 0.032, 0.91)
    this.tension = approach(this.tension, target, target > this.tension ? 2.24 : 0.37, dt)
    this.quiet = this.silence > 0 && !this.chasing
    if (p.step) {
      this.stepCount++
      this.trail.unshift(point(p))
      if (this.trail.length > 22) this.trail.pop()
      if (this.echoes > 0) {
        this.echoQueue.push({
          pos: this.trail[6] || this.trail.at(-1),
          when: this.time + random(0.22, 0.55),
        })
        this.echoes--
      }
    }
    while (this.echoQueue.length && this.echoQueue[0].when < this.time) {
      const { pos } = this.echoQueue.shift()
      this.emit('echo', pos.x, pos.z, 0.65)
    }
    this.eventTime -= dt
    if (
      this.eventTime > 0 ||
      this.chasing ||
      this.mode === 'watch' ||
      this.phase === 'release' ||
      this.finale
    )
      return
    const familiar = clamp(this.familiarity + this.dwell / 54)
    const choices = [
      ['echo', this.movement * 3.7],
      ['whisper', 0.62 + clamp(this.still / 6) * 3.3],
      ['impact', 1.45 - this.movement],
      ['flicker', 0.95 + this.hurry * 1.3],
      ['shift', p.stage > 0 ? 0.48 + familiar * 3 + this.scanning : 0],
      ['slam', p.stage > 1 ? 0.28 + this.hurry + this.familiarity * 0.8 : 0],
      ['blackout', p.stage > 1 && this.distance > 10 ? this.tension * 1.45 : 0],
      ['cascade', p.stage > 1 && this.mode === 'dormant' ? 0.3 + this.tension * 1.2 : 0],
      ['vent', p.stage > 0 ? 0.35 + this.movement * 0.8 + familiar * 0.4 : 0],
      ['rumble', p.stage > 0 ? 0.45 + this.still / 20 : 0],
      // The first sighting is all but guaranteed. Later ones grow with tension.
      [
        'glimpse',
        p.stage > 0 && this.mode === 'dormant' && !this.ghost && this.time > this.nextGhost
          ? this.ghosts
            ? 0.55 + this.tension * 1.7 + familiar * 0.6
            : 5
          : 0,
      ],
    ].filter(([type, w]) => w > 0 && !this.lastEvents.includes(type))
    let roll = Math.random() * choices.reduce((total, [, w]) => total + w, 0)
    let type = choices.find(([, w]) => (roll -= w) <= 0)?.[0] || 'impact'
    if (type === 'glimpse' && !this.apparition(p)) {
      this.nextGhost = this.time + random(4, 9)
      type = 'impact'
    }
    this.lastEvents = [type, this.lastEvents[0]]
    if (type === 'glimpse') {
      this.eventTime = random(14, 24)
      this.recent = 0.34
      return
    }
    const angle = p.yaw + (Math.random() < 0.5 ? -1 : 1) * random(0.35, 1.44)
    const dist = type === 'whisper' ? random(1.25, 2.9) : random(5, 10)
    if (type === 'echo') this.echoes = 2 + Math.floor(Math.random() * 4)
    else if (['flicker', 'blackout', 'cascade', 'vent', 'rumble'].includes(type)) this.emit(type, p.x, p.z)
    else this.emit(type, p.x + Math.sin(angle) * dist, p.z + Math.cos(angle) * dist)
    // When the lights have gone out toward you, it is usually not far behind.
    if (type === 'cascade') this.spawnIn = Math.min(this.spawnIn, random(5, 9))
    this.eventTime = random(11, 23) - Math.min(p.stage, 5) * 0.7 + (type === 'blackout' ? 6 : 0)
    this.recent = type === 'blackout' ? 0.63 : 0.26
  }
  // A sighting at the edge of the frame: under a lamp, in the open, never in
  // the beam. It is gone the moment the player looks straight at it, taking
  // the lights with it for a fraction of a second.
  apparition(p) {
    const edge = p.edge || 0.64,
      far = Math.min(0.9, edge + 0.21)
    const options = []
    for (const n of this.world.nodes) {
      const d = distance(p, n)
      if (d < 6.5 || d > 16.5) continue
      const dot = lookDot(p, n)
      if (dot < edge + 0.035 || dot > far) continue
      let lamp = Infinity
      for (const l of this.world.lights) lamp = Math.min(lamp, Math.hypot(l.x - n.x, l.z - n.z))
      if (lamp > 4.2) continue
      options.push({ n, score: Math.abs(d - 10) * 0.24 + lamp * 0.55 + random(0, 1.7) })
    }
    options.sort((a, b) => a.score - b.score)
    for (const { n } of options.slice(0, 12)) {
      if (!this.world.free(n.x, n.z, 0.34) || !inSight(this.world, p, n)) continue
      const yaw = Math.atan2(p.x - n.x, p.z - n.z)
      this.ghost = { x: n.x, z: n.z, yaw, age: 0, life: random(1.5, 2.7) }
      const root = this.actor.root
      root.position.set(n.x, 0, n.z)
      root.rotation.y = yaw
      root.visible = true
      this.actor.pose(0.016, this.time, 'watch', 0, 0, 0, 0)
      this.ghosts++
      this.nextGhost = this.time + random(70, 125)
      this.spawnIn = Math.max(this.spawnIn, 10)
      this.scare(0.32)
      return true
    }
    return false
  }
  haunt(dt, p) {
    const g = this.ghost
    g.age += dt
    const d = distance(p, g),
      dot = lookDot(p, g),
      los = inSight(this.world, p, g),
      stared = los && dot > 0.93
    const gone =
      stared ||
      d < 4.4 ||
      g.age > 7 ||
      (!los && g.age > 0.35) ||
      (g.age > g.life && dot < (p.edge || 0.64) - 0.03)
    if (gone) {
      this.ghost = null
      this.actor.root.visible = false
      if (los && (stared || d < 4.4 || g.age > 7)) {
        this.emit('blink', g.x, g.z)
        this.scare(0.55)
      }
      return
    }
    const gaze = difference(Math.atan2(p.x - g.x, p.z - g.z), g.yaw)
    this.actor.pose(dt, this.time, 'watch', 0, gaze, 0, 0)
  }
  // Scripted beats after the simulation has stopped: the lunge before a
  // capture, or the pursuit up to the lift doors.
  pursue(dt, p, stop) {
    if (!this.actor.root.visible || this.ghost) return
    this.time += dt
    const d = (this.distance = distance(this, p))
    const velocity = d > stop ? this.move(dt, p, 3.6) : 0
    const bearing = Math.atan2(p.x - this.x, p.z - this.z)
    this.yaw += difference(bearing, this.yaw) * clamp(dt * 10)
    this.actor.root.position.set(this.x, 0, this.z)
    this.actor.root.rotation.y = this.yaw
    this.actor.pose(dt, this.time, 'chase', velocity, difference(bearing, this.yaw), 0, 0)
  }
  // Rank corners by occlusion, proximity, last search and the player's
  // habitual speed. An apparition can only enter an unobserved location.
  destination(p, kind) {
    const spawn = kind === 'spawn',
      evade = kind === 'evade'
    const options = []
    const range = spawn ? (this.finale ? 11 : 15) : evade ? 16 : 8 - this.hurry * 2
    for (const n of this.world.nodes) {
      const d = distance(p, n)
      if (d < (spawn ? 8 : evade ? 9 : 3.85) || d > (spawn ? 30 : 23)) continue
      const travel = spawn ? 0 : distance(this, n)
      if (!spawn && (travel < 2 || travel > 25)) continue
      const dot = lookDot(p, n)
      if (
        evade &&
        (n.x - this.x) * (p.x - this.x) + (n.z - this.z) * (p.z - this.z) > 0 &&
        this.distance < 6
      )
        continue
      let score = Math.abs(d - range) * 0.67 + travel * 0.25 + random(0, 3.6)
      if (spawn) score += dot * (this.finale ? 3 : 1.2)
      if (!evade && this.lastRetreat && distance(n, this.lastRetreat) < 5) score += 4
      if (kind === 'stalk') score += Math.abs(dot - 0.36) * 1.75
      options.push({ score, n, dot })
    }
    options.sort((a, b) => a.score - b.score)
    let tries = 0
    for (const { n, dot } of options) {
      if (!this.world.free(n.x, n.z, 0.34)) continue
      const exposed = inSight(this.world, p, n)
      if (spawn && dot > 0 && exposed) continue
      if (evade && exposed && tries < 1 && Math.random() < 0.74) continue
      const route = this.nav.route(spawn ? p : this, n, this.time)
      if (route.complete) return n
      if (++tries >= 7) break
    }
    return null
  }
  materialize(p) {
    let spot
    // The final console is on the north wall. Approach from its left or
    // right in the darkness, leaving the southern exit open.
    if (this.launching && p.z < -63) {
      const side = Math.random() < 0.5 ? -1 : 1
      for (const x of [side * 1.55, -side * 1.55, side * 2.25, -side * 2.25]) {
        const candidate = { x, z: -75.28 }
        if (
          this.world.free(x, candidate.z, 0.4) &&
          lookDot(p, candidate) < 0.14 &&
          this.nav.route(candidate, p, this.time).complete
        ) {
          spot = candidate
          break
        }
      }
    }
    spot ||= this.destination(p, 'spawn')
    if (!spot) {
      this.spawnIn = this.finale ? 0.47 : 2.7
      return false
    }
    this.x = spot.x
    this.z = spot.z
    this.yaw = Math.atan2(p.x - this.x, p.z - this.z)
    this.memory = point(p)
    this.remember = 3
    this.change(this.finale ? 'chase' : 'stalk')
    this.grace = this.finale ? 2.8 : 4
    this.launching = false
    this.actor.root.visible = true
    return true
  }
  move(dt, goal, speed) {
    if (!goal || speed <= 0) return 0
    this.repath -= dt
    if (this.repath <= 0 || !this.goal || distance(this.goal, goal) > 1.4) {
      this.goal = point(goal)
      this.path = this.nav.route(this, goal, this.time).path
      this.repath = this.chasing ? 0.28 : 0.87
    }
    while (this.path.length && distance(this, this.path[0]) < 0.005) this.path.shift()
    if (!this.path.length) return 0
    const n = this.path[0]
    const aim = Math.atan2(n.x - this.x, n.z - this.z)
    const amount = Math.min(speed * dt, distance(this, n))
    this.yaw += difference(aim, this.yaw) * clamp(dt * (this.chasing ? 13 : 7))
    const x = this.x + Math.sin(aim) * amount,
      z = this.z + Math.cos(aim) * amount
    if (this.world.free(x, z, radius)) {
      this.x = x
      this.z = z
      return amount / Math.max(0.001, dt)
    }
    this.repath = 0
    return 0
  }
  update(dt, p) {
    if (this.dead || dt <= 0) return
    this.time += dt
    this.elapsed += dt
    this.grace -= dt
    this.remember -= dt
    this.beamCooldown -= dt
    this.revealCooldown -= dt
    this.noiseMemory = Math.max(0, this.noiseMemory - dt * 0.28)
    if (p.stage !== this.stage) {
      this.stage = p.stage
      this.spawnIn = Math.min(this.spawnIn, random(6, 10))
    }
    if ((p.finale || p.stage >= 6) && !this.finale) {
      this.finale = true
      this.change('dormant')
      this.launching = true
      this.spawnIn = 0.62
    }
    this.direct(dt, p)
    if (this.mode === 'dormant') {
      if (this.ghost) return this.haunt(dt, p)
      if (!p.stage || (!this.finale && this.phase === 'release')) return
      this.spawnIn -= dt
      if (this.spawnIn > 0 || !this.materialize(p)) return
    }
    const d = (this.distance = distance(this, p))
    const dot = lookDot(p, this)
    const bearing = Math.atan2(p.x - this.x, p.z - this.z)
    const los = d < 39 && inSight(this.world, p, this)
    const facing = Math.cos(bearing - this.yaw)
    const attention = Math.abs(
      (p.pitch || 0) - Math.atan2((p.crouch ? 0.89 : 0.39) - 1.11 * this.crawl, d),
    )
    const seen = los && dot > 0.53 && attention < 0.85
    const beam =
      p.flash && los && dot > (d < 2 ? 0.822 : 0.951) && d < 13.8 && attention < (d < 2 ? 0.76 : 0.43)
    this.burn = clamp(
      this.burn + dt * (beam && this.beamCooldown <= 0 && this.mode !== 'retreat' ? 1 : -2.8),
      0,
      1.7,
    )
    const visibleRange = p.flash ? 19 : p.crouch ? (p.moving ? 4.8 : 2.9) : p.moving ? 13 : 8
    const sees = los && (d < 1.8 || (d < visibleRange && (facing > 0.19 || beam)))
    const loud = Math.max(p.noise || 0, p.step ? (p.sprint ? 0.94 : p.crouch ? 0.082 : 0.43) : 0)
    const heard = loud > 0 && d < (los ? 24 : 11.5) * loud
    if (this.mode !== 'retreat' && (sees || heard || this.finale)) {
      this.memory = point(p)
      this.remember = sees ? 4.85 : 3.5
      if (heard) this.noiseMemory = clamp(this.noiseMemory + loud, 0, 2)
    }
    this.exposure = clamp(this.exposure + dt * (sees ? 1 : -1.2), 0, 8)
    if (
      seen &&
      !this.visible &&
      d < 12 &&
      this.revealCooldown <= 0 &&
      !this.chasing &&
      this.mode !== 'retreat'
    ) {
      this.emit('stinger', this.x, this.z)
      this.revealCooldown = 20
      this.scare(0.68)
    }
    this.visible = seen
    const repelTime = this.chasing ? (this.finale ? 1.18 : 1.03) : 0.72
    if (this.burn >= repelTime && this.mode !== 'retreat') {
      this.emit('repel', this.x, this.z)
      this.beamCooldown = this.finale ? 4.35 : 7
      this.scare(0.73)
      this.change('retreat')
      if (this.finale) this.rest = 2.45
    }
    const eligible =
      p.stage >= 2 && this.grace <= 0 && (this.phase !== 'release' || d < 3.8 || this.noiseMemory > 1.5)
    if (this.mode === 'stalk' || this.mode === 'investigate') {
      if ((seen && d < 14) || (sees && (d < 6.6 || this.noiseMemory > 0.9))) {
        this.change('watch')
      } else if ((heard || sees) && this.mode === 'stalk') this.change('investigate')
      else if (this.mode === 'investigate' && this.remember <= 0) this.change('stalk')
      else if (!seen && (d > 33 || this.elapsed > 31)) this.change('dormant')
    } else if (this.mode === 'watch') {
      if (
        eligible &&
        sees &&
        this.elapsed > 0.65 &&
        (d < 4.85 || this.noiseMemory > 1.18 || this.exposure > this.patience + 1.26)
      ) {
        this.change('chase')
      } else if (
        this.elapsed > this.patience &&
        (!eligible || !sees || (p.crouch && !p.flash && d > 3))
      ) {
        this.change('retreat')
      } else if (!los && this.elapsed > 1.1) this.change('investigate')
    } else if (this.chasing) {
      if (!this.finale && (this.remember <= 0 || this.elapsed > this.pursuit || d > 23))
        this.change('retreat')
      else if (this.finale && !los && d > 25) {
        this.change('dormant')
        this.spawnIn = 0.5
      } else if (los && d < 1.09 && this.grace <= 0 && !beam) {
        this.contact += dt
        if (this.contact > 0.21) {
          this.dead = true
          this.emit('death', this.x, this.z)
          return
        }
      } else this.contact = 0
    } else if (this.mode === 'retreat') {
      if (this.finale && this.elapsed > this.rest) this.change('chase')
      else if (!this.finale && ((!seen && this.elapsed > this.rest) || (!los && this.elapsed > 2.65))) {
        this.lastRetreat = point(this)
        this.change('dormant')
      }
    }
    if (this.mode === 'dormant') return
    let speed = 0,
      goal = null
    if (this.mode === 'watch') {
      this.yaw += difference(bearing, this.yaw) * clamp(dt * 4.5)
    } else if (this.mode === 'stalk' || this.mode === 'retreat') {
      const retreat = this.mode === 'retreat'
      if (
        this.time >= this.nextPick &&
        (!this.goal || distance(this, this.goal) < 0.46 || this.time > this.nextTurn)
      ) {
        goal =
          this.destination(p, retreat ? 'evade' : 'stalk') ||
          (!retreat && this.remember > 0 && this.memory)
        this.goal = null
        this.nextTurn = this.time + random(3.2, 6.1)
        this.nextPick = this.time + 1.2
      } else goal = this.goal
      speed = retreat ? 3.5 : 1.32 + 0.34 * this.hurry
    } else {
      goal = this.memory
      speed = this.chasing ? (this.finale ? 3.42 : 3.69 + 0.054 * p.stage) : 1.99
      if (this.chasing && this.elapsed < (this.finale ? 1.17 : 0.55)) speed *= 0.21
      if (beam && this.beamCooldown <= 0) speed *= 0.39
      if (this.chasing && d < 0.88 && los) speed = 0
    }
    const velocity = this.move(dt, goal, speed)
    this.actor.root.position.set(this.x, 0, this.z)
    this.actor.root.rotation.y = this.yaw
    const gaze =
      los && this.mode !== 'retreat' ? difference(bearing, this.yaw) : Math.sin(this.time * 2.1) * 0.46
    let crawl = 0
    for (const b of this.world.low || []) {
      const gap = Math.hypot(this.x - clamp(this.x, b.l, b.r), this.z - clamp(this.z, b.t, b.b))
      crawl = Math.max(crawl, clamp((2.2 - gap) / 0.87))
    }
    this.crawl = crawl
    this.actor.pose(dt, this.time, this.mode, velocity, gaze, this.burn, crawl)
    // It has learned voices. Close and unseen, it tries them on.
    if (
      (this.mode === 'stalk' || this.mode === 'investigate') &&
      p.stage >= 2 &&
      !this.quiet &&
      !seen &&
      d > 4.5 &&
      d < 17 &&
      this.time > this.nextMimic
    ) {
      this.nextMimic = this.time + random(26, 52)
      this.emit('mimic', this.x, this.z, los ? 1 : 0)
    }
    // A closed door stands between it and where it last placed you: it tries the door.
    if ((this.mode === 'investigate' || this.chasing) && this.memory && this.time > this.bangAt) {
      const door = this.blocking(this.memory)
      if (door) {
        this.bangAt = this.time + random(0.8, 1.35)
        this.emit('bang', door.x, door.z, this.world.doors.indexOf(door))
      }
    }
  }
  blocking(t) {
    for (const door of this.world.doors) {
      if (door.f > 0.5 || distance(this, door) > 2.4) continue
      const nx = Math.sin(door.ry),
        nz = Math.cos(door.ry)
      const a = (this.x - door.x) * nx + (this.z - door.z) * nz,
        b = (t.x - door.x) * nx + (t.z - door.z) * nz
      if (a * b < 0 && Math.abs(a) > 0.2) return door
    }
    return null
  }
}
