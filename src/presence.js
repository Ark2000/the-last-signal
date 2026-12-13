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
    const line = this.world.path || this.world.clear
    return (
      line(a.x, a.z, b.x, b.z) &&
      line(a.x + r, a.z + s, b.x + r, b.z + s) &&
      line(a.x - r, a.z - s, b.x - r, b.z - s)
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

// Every number that decides how dangerous the Listener is. The headless
// harness overrides these to search for a fair difficulty.
export const TUNE = {
  roamSpeed: 1.45,
  investigateSpeed: 2.3,
  searchSpeed: 1.25,
  chaseSpeed: 5,
  chaseStage: 0.06,
  finaleSpeed: 3.55,
  crawlFactor: 0.62,
  // Sight ranges in metres for each way the player can be lit or moving.
  visLight: 26,
  visLamp: 10,
  visWalk: 6.5,
  visSprint: 11,
  visStill: 4.2,
  visCrouch: 2.6,
  visCrouchStill: 1.6,
  fovCos: 0.38,
  beamCos: 0.93,
  hearLos: 26,
  hearWall: 14,
  hearVent: 16,
  alertRate: 2.4,
  chaseNear: 5,
  loseTime: 3,
  searchTime: 13,
  lockerCheck: 0.3,
  roamNear: 8,
  roamFar: 17,
  menaceRate: 0.011,
  respite: 34,
  ventSpeed: 3.2,
  firstEmerge: 55,
  // Seconds of quiet after a checkpoint reload before it can come out.
  respawn: [16, 24],
  // Heat: sprinting and the torch draw it in over time, even unheard.
  heatSprint: 0.1,
  heatLight: 0.025,
  heatDecay: 0.02,
}
const T = TUNE
// Stage scales: how hard the director pushes the creature toward the player.
const pressure = [0, 0.45, 0.85, 1, 1.1, 1.2, 1.3]

// The Listener is one physical body. It never appears or disappears where the
// player can see: it travels between rooms on foot or through the ceiling
// ducts, entering and leaving them by hatches.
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
    this.time = 0
    this.elapsed = 0
    this.distance = Infinity
    this.visible = this.chasing = this.quiet = this.dead = false
    this.ghost = null
    this.zone = p.zone
    this.visits = new Map()
    this.visits.set(p.zone, 1)
    this.tension = 0.07
    this.familiarity = this.dwell = this.still = this.hurry = this.movement = this.scanning = this.recent = 0
    this.lastYaw = p.yaw || 0
    this.trail = []
    this.echoes = 0
    this.echoQueue = []
    this.lastEvents = []
    this.phase = 'build'
    this.phaseTime = random(18, 32)
    this.eventTime = random(10, 17)
    this.silence = 0
    this.stage = p.stage || 0
    this.finale = false
    this.alert = this.menace = this.crawl = this.burn = this.contact = this.heat = 0
    this.memory = null
    this.goal = null
    this.path = []
    this.repath = this.grace = this.lost = this.nextPick = 0
    this.nextMimic = random(30, 50)
    this.bangAt = 0
    this.knownLocker = null
    this.checked = new Set()
    this.lastSeenAt = -99
    this.seenAt = { x: 0, z: 0 }
    this.lit = 0
    this.hatch = null
    // Start inside the ducts, far from the ward.
    const far = this.world.hatches.slice().sort((a, b) => b.z - a.z)
    this.enterVent(far[far.length - 1] || { x: 0, z: -60 }, true)
    this.ventTimer = p.stage ? random(T.respawn[0], T.respawn[1]) : T.firstEmerge + random(0, 25)
    for (const edges of this.nav.graph) for (const { edge } of edges) edge.checked = -1
  }
  get mode() {
    return this.state
  }
  get inVent() {
    return this.state === 'vent'
  }
  change(state) {
    this.prev = this.state
    this.state = state
    this.elapsed = this.repath = this.nextPick = 0
    this.path = []
    this.goal = null
    const was = this.chasing
    this.chasing = state === 'chase'
    if (this.chasing && !was) {
      this.scare(1)
      this.emit('screech', this.x, this.z)
      this.chaseFor = 0
    }
    if (state === 'search') this.searchLeft = T.searchTime * random(0.75, 1.25)
  }
  scare(strength) {
    this.recent = Math.max(strength, this.recent)
    this.eventTime = Math.max(this.eventTime, 8 + 12 * strength)
    this.echoes = 0
    this.echoQueue.length = 0
  }
  // ---- Ducts ----
  enterVent(h, silent = false) {
    this.state = 'vent'
    this.chasing = false
    this.visible = false
    this.actor.root.visible = false
    this.x = h.x
    this.z = h.z
    this.hatch = h
    this.alert = 0
    this.memory = null
    this.knownLocker = null
    if (!silent) {
      h.open = 1
      this.emit('crawl', h.x, h.z, 1.2)
    }
    this.crawlNext = this.time + random(0.3, 0.8)
  }
  // Pick the hatch to come out of. Close enough to matter, rarely in plain view.
  exitHatch(p, near) {
    const options = []
    for (const h of this.world.hatches) {
      const d = distance(h, p)
      const aim = 12 - 6 * this.heat
      const want = near ? (d < 3 ? 99 : Math.abs(d - aim) + (d > 24 ? 20 : 0)) : d > 30 ? 0 : 40 - d
      const seen = inSight(this.world, p, h) && d < 18
      options.push({ h, s: want + (seen ? 6 : 0) + random(0, 5) })
    }
    options.sort((a, b) => a.s - b.s)
    return options[0]?.h
  }
  ventTravel(dt, p) {
    const tgt = this.ventTarget
    if (tgt) {
      const d = distance(this, tgt),
        step = Math.min(d, T.ventSpeed * dt)
      if (d > 0.01) {
        this.x += ((tgt.x - this.x) / d) * step
        this.z += ((tgt.z - this.z) / d) * step
      }
      // The crawl overhead is the creature itself, moving through the ducts.
      if (this.time > this.crawlNext && distance(this, p) < 26) {
        this.emit('crawl', this.x, this.z, 0.95)
        this.crawlNext = this.time + random(0.25, 0.55) + (Math.random() < 0.15 ? 0.8 : 0)
      }
    }
    this.ventTimer -= dt
    if (!p.stage) return
    if (!tgt || this.ventTimer <= 0) {
      if (!this.ventTarget) {
        this.ventTarget = this.forced || this.exitHatch(p, !this.respite)
        this.forced = null
      }
    }
    if (this.ventTarget && distance(this, this.ventTarget) < 0.05 && this.ventTimer <= 0) this.emerge(p)
  }
  emerge(p) {
    const h = this.ventTarget
    this.ventTarget = null
    this.forced = null
    this.respite = false
    // Drop to the floor under the grate, or the nearest open floor.
    let spot = this.world.free(h.x, h.z, 0.36) ? h : null
    if (!spot) {
      let best = Infinity
      for (const n of this.world.nodes) {
        const d = distance(n, h)
        if (d < best && d < 3) {
          best = d
          spot = n
        }
      }
    }
    if (!spot) {
      this.ventTimer = 1
      this.ventTarget = this.exitHatch(p, true)
      return
    }
    h.open = 1
    this.x = spot.x
    this.z = spot.z
    this.yaw = Math.atan2(p.x - this.x, p.z - this.z) + random(-1.2, 1.2)
    this.actor.root.visible = true
    this.emit('drop', h.x, h.z)
    this.change('emerge')
    this.grace = 1
    this.roamUntil = this.time + random(45, 80)
  }
  // ---- The director ----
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
    this.heat = clamp(
      this.heat + dt * ((p.sprint && p.moving ? T.heatSprint : 0) + (p.flash ? T.heatLight : 0) - T.heatDecay),
    )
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
    const near = this.inVent ? 0 : clamp(1 - this.distance / 18)
    // Menace: time spent close without contact. Too much and it backs off.
    if (!this.inVent && !this.chasing && this.distance < 14) this.menace += dt * T.menaceRate * (1 + near)
    else this.menace = Math.max(0, this.menace - dt * 0.004)
    const estimate =
      0.06 +
      0.04 * p.stage +
      0.06 * this.hurry +
      0.1 * this.scanning +
      0.17 * this.recent +
      (this.phase === 'anticipation' ? 0.15 : this.phase === 'release' ? -0.12 : 0) +
      0.5 * near +
      0.25 * this.alert +
      (this.visible ? 0.14 : 0) +
      (this.inVent && this.distance < 12 ? 0.15 : 0)
    const target = this.chasing ? 0.97 : this.finale ? 0.85 : clamp(estimate, 0.032, 0.92)
    this.tension = approach(this.tension, target, target > this.tension ? 2.24 : 0.37, dt)
    this.quiet = this.silence > 0 && !this.chasing
    if (p.step) {
      this.trail.unshift(point(p))
      if (this.trail.length > 22) this.trail.pop()
      if (this.echoes > 0) {
        this.echoQueue.push({ pos: this.trail[6] || this.trail.at(-1), when: this.time + random(0.22, 0.55) })
        this.echoes--
      }
    }
    while (this.echoQueue.length && this.echoQueue[0].when < this.time) {
      const { pos } = this.echoQueue.shift()
      this.emit('echo', pos.x, pos.z, 0.65)
    }
    this.eventTime -= dt
    if (this.eventTime > 0 || this.chasing || this.phase === 'release' || this.finale || !p.stage) return
    const familiar = clamp(this.familiarity + this.dwell / 54)
    const choices = [
      ['echo', this.movement * 3.2],
      ['whisper', 0.5 + clamp(this.still / 6) * 3],
      ['impact', 1.3 - this.movement],
      ['flicker', 0.9 + this.hurry * 1.3],
      ['shift', 0.4 + familiar * 2.6 + this.scanning],
      ['slam', p.stage > 1 ? 0.28 + this.hurry + this.familiarity * 0.8 : 0],
      ['blackout', p.stage > 1 && this.distance > 10 ? this.tension * 1.45 : 0],
      ['cascade', p.stage > 1 ? 0.3 + this.tension * 1.2 : 0],
      ['rumble', 0.45 + this.still / 20],
    ].filter(([type, w]) => w > 0 && !this.lastEvents.includes(type))
    let roll = Math.random() * choices.reduce((total, [, w]) => total + w, 0)
    let type = choices.find(([, w]) => (roll -= w) <= 0)?.[0] || 'impact'
    this.lastEvents = [type, this.lastEvents[0]]
    const angle = p.yaw + (Math.random() < 0.5 ? -1 : 1) * random(0.35, 1.44)
    const dist = type === 'whisper' ? random(1.25, 2.9) : random(5, 10)
    if (type === 'echo') this.echoes = 2 + Math.floor(Math.random() * 4)
    else if (['flicker', 'blackout', 'cascade', 'rumble'].includes(type)) this.emit(type, p.x, p.z)
    else this.emit(type, p.x + Math.sin(angle) * dist, p.z + Math.cos(angle) * dist)
    this.eventTime = random(13, 26) - Math.min(p.stage, 5) * 0.7 + (type === 'blackout' ? 6 : 0)
    this.recent = type === 'blackout' ? 0.63 : 0.26
  }
  // A loud event somewhere (an alarm, a broadcast). It comes to look.
  alarm(x, z, strength = 1) {
    if (this.finale || this.dead) return
    if (this.inVent) {
      let best = null,
        bd = Infinity
      for (const h of this.world.hatches) {
        const d = Math.hypot(h.x - x, h.z - z)
        if (d > 4 && d < bd) {
          bd = d
          best = h
        }
      }
      this.forced = best
      this.ventTarget = best
      this.respite = false
      this.ventTimer = Math.min(this.ventTimer, random(4, 8) / strength)
    } else if (!this.chasing) {
      this.memory = { x, z }
      this.change('investigate')
    }
  }
  // Scripted beats after the simulation has stopped: the lunge before a
  // capture, or the pursuit up to the lift doors.
  pursue(dt, p, stop) {
    if (!this.actor.root.visible) return
    this.time += dt
    const d = (this.distance = distance(this, p))
    const velocity = d > stop ? this.move(dt, p, 3.6) : 0
    const bearing = Math.atan2(p.x - this.x, p.z - this.z)
    this.yaw += difference(bearing, this.yaw) * clamp(dt * 10)
    this.actor.root.position.set(this.x, 0, this.z)
    this.actor.root.rotation.y = this.yaw
    this.actor.pose(dt, this.time, 'chase', velocity, difference(bearing, this.yaw), 0, 0)
  }
  move(dt, goal, speed) {
    if (!goal || speed <= 0) return 0
    this.repath -= dt
    if (this.repath <= 0 || !this.goal || distance(this.goal, goal) > 1.4) {
      this.goal = point(goal)
      this.path = this.nav.route(this, goal, this.time).path
      this.repath = this.chasing ? 0.3 : 0.9
    }
    while (this.path.length && distance(this, this.path[0]) < 0.005) this.path.shift()
    if (!this.path.length) return 0
    const n = this.path[0]
    const aim = Math.atan2(n.x - this.x, n.z - this.z)
    const amount = Math.min(speed * (1 - this.crawl * (1 - T.crawlFactor)) * dt, distance(this, n))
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
  // Somewhere to walk to near the player, out of their line of sight.
  prowl(p) {
    const push = pressure[Math.min(6, p.stage)] || 0
    const near = T.roamNear / Math.max(0.5, push) / (1 + this.heat),
      far = T.roamFar / Math.max(0.5, push) / (1 + this.heat)
    const options = []
    for (const n of this.world.nodes) {
      const d = distance(n, p)
      if (d < near * 0.6 || d > far * 1.4) continue
      const travel = distance(this, n)
      if (travel < 3 || travel > 30) continue
      let s = Math.abs(d - (near + far) / 2) * 0.5 + travel * 0.15 + random(0, 4)
      if (inSight(this.world, p, n)) s += 2.5
      options.push({ n, s })
    }
    options.sort((a, b) => a.s - b.s)
    // Unaware, it does not walk straight over the player on the way.
    for (const { n } of options.slice(0, 8)) {
      const r = this.nav.route(this, n, this.time)
      let close = false,
        prev = this
      for (const q of r.path) {
        const dx = q.x - prev.x,
          dz = q.z - prev.z,
          L = dx * dx + dz * dz || 1e-6,
          u = clamp(((p.x - prev.x) * dx + (p.z - prev.z) * dz) / L)
        if (Math.hypot(prev.x + dx * u - p.x, prev.z + dz * u - p.z) < 4) close = true
        prev = q
      }
      if (r.complete && !close) return n
    }
    return options[0]?.n || null
  }
  // The nearest hatch it can reach. Used to leave, out of sight.
  exitTo(p) {
    const list = this.world.hatches
      .filter((h) => !this.bad?.has(h))
      .map((h) => [distance(h, this), h])
      .filter(([d]) => d < 40)
      .sort((a, b) => a[0] - b[0])
    for (const [, h] of list.slice(0, 4)) {
      const r = this.nav.route(this, h, this.time)
      if (r.complete || (r.path.length && distance(r.path.at(-1), h) < 1.4)) return h
    }
    return list[0]?.[1] || null
  }
  update(dt, p) {
    if (this.dead || dt <= 0) return
    this.time += dt
    this.elapsed += dt
    this.grace -= dt
    if (p.stage !== this.stage) {
      this.stage = p.stage
      if (this.inVent) this.ventTimer = Math.min(this.ventTimer, random(8, 16))
    }
    if ((p.finale || p.stage >= 6) && !this.finale) {
      // The receiver wakes it. It comes out of the duct over the console.
      this.finale = true
      if (!this.inVent) this.enterVent({ x: this.x, z: this.z }, true)
      let near = null,
        bd = Infinity
      for (const h of this.world.hatches) {
        const d = distance(h, p)
        if (d < bd) {
          bd = d
          near = h
        }
      }
      this.ventTarget = near
      this.x = near.x
      this.z = near.z
      this.ventTimer = 2.4
    }
    this.direct(dt, p)
    this.distance = distance(this, p)
    if (this.inVent) {
      this.visible = false
      // Running footsteps carry up into the ducts. It drops toward them.
      const loud = Math.max(p.noise || 0, p.step ? (p.sprint ? 1 : p.crouch ? 0.07 : 0.4) : 0)
      if (p.stage >= 1 && !this.finale && !p.hidden && loud > 0 && this.distance < T.hearVent * loud && !this.forced) {
        this.alarm(p.x, p.z, 0.8)
      }
      this.ventTravel(dt, p)
      return
    }
    const d = this.distance
    const bearing = Math.atan2(p.x - this.x, p.z - this.z)
    const los = !p.hidden && d < 40 && inSight(this.world, p, this)
    const facing = Math.cos(bearing - this.yaw)
    const dot = lookDot(p, this)
    // What the player can see of it: in their view, and lit or close.
    this.visible = los && dot > (p.edge || 0.6) && (this.lit > 0.25 || d < 3.2 || (p.flash && dot > 0.9 && d < 16))
    // What it can see of the player.
    const range = p.flash
      ? T.visLight
      : p.ambient > 0.45
        ? T.visLamp
        : p.crouch
          ? p.moving
            ? T.visCrouch
            : T.visCrouchStill
          : p.moving
            ? p.sprint
              ? T.visSprint
              : T.visWalk
            : T.visStill
    const beam = p.flash && los && dot > T.beamCos && d < 17
    // Right on top of it, it notices anyone, unless they are crouched and still.
    const touch = p.crouch && !p.moving ? 0.8 : 1.3
    const sees = los && (d < touch || beam || (d < range && facing > T.fovCos))
    const loud = Math.max(p.noise || 0, p.step ? (p.sprint ? 1 : p.crouch ? 0.07 : 0.4) : 0)
    const heard = !p.hidden && loud > 0 && d < (los ? T.hearLos : T.hearWall) * loud
    if (sees) {
      this.alert = Math.min(1.5, this.alert + dt * T.alertRate * (1 + 8 / (d + 2)) * (beam ? 2 : 1))
      this.lastSeenAt = this.time
      this.seenAt = point(p)
    } else this.alert = Math.max(0, this.alert - dt * 0.25)
    const canChase = p.stage >= 1 && this.grace <= 0
    // It saw the player climb into a locker.
    if (p.hidden && !this.knownLocker && this.time - this.lastSeenAt < 0.9 && distance(this, p) < 15 && (this.chasing || this.alert > 0.6))
      this.knownLocker = p.hidden
    if (this.knownLocker && this.state !== 'kill') {
      if (this.state !== 'take') this.change('take')
    } else if (this.state !== 'chase' && canChase && sees && (this.alert >= 1 || (d < T.chaseNear && this.alert > 0.25))) {
      this.memory = point(p)
      this.change('chase')
    } else if (this.state === 'chase') {
      this.chaseFor += dt
      if (sees || (los && d < 8)) {
        this.memory = point(p)
        this.lost = 0
      } else this.lost += dt
      if (this.lost > T.loseTime && (!this.memory || distance(this, this.memory) < 1.2)) {
        this.memory = this.memory || this.seenAt
        this.change('search')
      }
      if (!this.finale && this.chaseFor > 30 && this.lost > 1) this.change('search')
    } else if (heard && !['chase', 'take'].includes(this.state)) {
      this.memory = point(p)
      if (this.state !== 'investigate') this.change('investigate')
      this.alert = Math.min(1, this.alert + loud * 0.35)
    } else if (sees && this.alert > 0.3 && ['roam', 'search', 'emerge', 'leave'].includes(this.state)) {
      this.memory = point(p)
      this.change('investigate')
    }
    if (this.finale && this.state !== 'take' && this.state !== 'chase' && this.elapsed > 0.8) {
      this.memory = point(p)
      this.change('chase')
    }
    let goal = null,
      speed = 0
    switch (this.state) {
      case 'emerge':
        // Unfold from the drop before doing anything else.
        if (this.elapsed > 1.1) this.change('roam')
        break
      case 'roam':
        if (this.time > this.roamUntil || this.menace > 1) {
          this.respite = this.menace > 1
          this.menace = 0
          this.change('leave')
          break
        }
        if (!this.goal || distance(this, this.goal) < 0.6 || this.time > this.nextPick || this.stall > 2) {
          this.stall = 0
          this.goal = this.prowl(p)
          this.nextPick = this.time + random(5, 9)
        }
        goal = this.goal
        speed = T.roamSpeed * (1 + 0.5 * this.heat)
        // Hot enough and it simply heads for where you are, give or take.
        if (this.heat > 0.6 && Math.random() < dt * 0.12) {
          this.memory = { x: p.x + random(-4, 4), z: p.z + random(-4, 4) }
          this.change('investigate')
        }
        break
      case 'investigate':
        goal = this.memory
        speed = T.investigateSpeed
        if (!goal || distance(this, goal) < 0.9 || this.elapsed > 20 || this.stall > 3) this.change('search')
        break
      case 'search': {
        this.searchLeft -= dt
        if (this.searchLeft <= 0) {
          this.change('roam')
          break
        }
        // Look around the last place it knew. Lockers within reach get opened.
        if (!this.goal || distance(this, this.goal) < 0.6 || this.time > this.nextPick) {
          const c = this.memory || this
          const locker = this.world.lockers.find(
            (L) => !this.checked.has(L) && Math.hypot(L.x - c.x, L.z - c.z) < 4.5,
          )
          if (locker && Math.random() < T.lockerCheck * (p.hidden === locker ? 1.6 : 1)) {
            this.checked.add(locker)
            this.target = locker
            this.goal = { x: locker.x + Math.sin(locker.a) * 0.95, z: locker.z + Math.cos(locker.a) * 0.95 }
          } else {
            if (locker) this.checked.add(locker)
            this.target = null
            const around = this.world.nodes.filter((n) => Math.hypot(n.x - c.x, n.z - c.z) < 7 && !n.low)
            this.goal = around[Math.floor(Math.random() * around.length)] || null
          }
          this.nextPick = this.time + random(3.5, 6)
        }
        goal = this.goal
        speed = T.searchSpeed
        if (this.target && this.goal && distance(this, this.goal) < 0.7) {
          const L = this.target
          this.target = null
          L.open = 1
          this.emit('locker', L.x, L.z)
          if (p.hidden === L) {
            this.knownLocker = L
            this.change('take')
          }
          this.closeLocker = { L, at: this.time + 1.2 }
        }
        break
      }
      case 'leave': {
        // Walk to a hatch and climb in, but only where the player cannot see.
        if (this.elapsed > 40) {
          // Taking too long to reach this hatch: try another one.
          ;(this.bad ||= new Set()).add(this.hatch)
          this.goal = null
          this.elapsed = 0
        }
        if (!this.goal) {
          this.hatch = this.exitTo(p)
          this.goal = this.hatch ? point(this.hatch) : null
          if (!this.goal) {
            // Every hatch nearby has been marked unreachable. Forget them and
            // prowl for a while instead of flipping between states each frame.
            this.bad?.clear()
            this.menace = 0
            this.roamUntil = this.time + random(12, 20)
            this.change('roam')
            break
          }
        }
        goal = this.goal
        speed = 2.2
        if (this.hatch && distance(this, this.hatch) < 1.5) {
          // Only out of sight, or well behind the player: a quick turn must never catch it.
          const watched = inSight(this.world, p, this) && dot > -0.25 && d < 40
          // Someone peering out of a locker cannot make it wait forever.
          if (!watched || (p.hidden && this.elapsed > 10)) {
            this.enterVent(this.hatch)
            this.ventTimer = this.respite ? T.respite * random(0.8, 1.3) : random(3, 9) * (1 - 0.6 * this.heat)
            this.ventTarget = null
            return
          }
          if (this.elapsed > 12) {
            // Watched from a hiding place: use a different hatch rather than
            // waiting here forever for the player to look away.
            ;(this.bad ||= new Set()).add(this.hatch)
            this.goal = null
            this.elapsed = 0
          }
        } else if (this.stall > 3) {
          ;(this.bad ||= new Set()).add(this.hatch)
          this.goal = null
          this.stall = 0
          if (this.elapsed > 25) this.change('roam')
        }
        break
      }
      case 'chase':
        goal = this.memory
        speed = this.finale ? T.finaleSpeed : T.chaseSpeed + T.chaseStage * p.stage
        if (this.chaseFor < 0.5) speed *= 0.35
        if (d < 0.9 && los) speed = 0
        if (los && d < 1.05 && this.grace <= 0) {
          this.contact += dt
          if (this.contact > 0.2) return this.kill()
        } else this.contact = 0
        break
      case 'take': {
        // It knows exactly which locker. It walks up and opens it.
        const L = this.knownLocker
        goal = { x: L.x + Math.sin(L.a) * 0.9, z: L.z + Math.cos(L.a) * 0.9 }
        speed = T.investigateSpeed + 0.6
        if (p.hidden !== L || this.stall > 6) {
          this.knownLocker = null
          this.memory = point(p)
          this.change(sees ? 'chase' : 'search')
        } else if (distance(this, goal) < 0.5) {
          L.open = 1
          this.emit('locker', L.x, L.z)
          return this.kill()
        }
        break
      }
    }
    if (this.closeLocker && this.time > this.closeLocker.at) {
      this.closeLocker.L.open = 0
      this.closeLocker = null
    }
    const velocity = this.move(dt, goal, speed)
    // Going nowhere toward a goal it cannot reach.
    this.stall = goal && speed > 0 && velocity < 0.05 ? (this.stall || 0) + dt : 0
    if (this.state === 'emerge' || (!goal && this.state !== 'chase')) {
      this.yaw += difference(bearing, this.yaw) * clamp(dt * 1.5)
    }
    this.actor.root.position.set(this.x, 0, this.z)
    this.actor.root.rotation.y = this.yaw
    const gaze = los ? difference(bearing, this.yaw) : Math.sin(this.time * 2.1) * 0.46
    let crawl = 0
    for (const b of this.world.low || []) {
      const gap = Math.hypot(this.x - clamp(this.x, b.l, b.r), this.z - clamp(this.z, b.t, b.b))
      crawl = Math.max(crawl, clamp((1.4 - gap) / 0.87))
    }
    if (this.state === 'emerge') crawl = Math.max(crawl, clamp(1 - this.elapsed / 1.1))
    this.crawl = crawl
    this.actor.pose(dt, this.time, this.chasing ? 'chase' : 'stalk', velocity, gaze, 0, crawl)
    // It has learned voices. Close and unseen, it tries them on.
    if (
      ['roam', 'search', 'investigate'].includes(this.state) &&
      p.stage >= 2 &&
      !this.quiet &&
      !this.visible &&
      d > 4.5 &&
      d < 17 &&
      this.time > this.nextMimic
    ) {
      this.nextMimic = this.time + random(26, 52)
      this.emit('mimic', this.x, this.z, los ? 1 : 0)
    }
    // A closed door stands between it and where it last placed you: it tries the door.
    if ((this.state === 'investigate' || this.chasing) && this.memory && this.time > this.bangAt) {
      const door = this.blocking(this.memory)
      if (door) {
        this.bangAt = this.time + random(0.8, 1.35)
        this.emit('bang', door.x, door.z, this.world.doors.indexOf(door))
      }
    }
  }
  kill() {
    this.dead = true
    this.emit('death', this.x, this.z)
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
