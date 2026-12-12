// Level B6 as data. The floor is a grid of 3 m cells, each owned by a region.
// Walls, doors, collision, the navigation graph and the field-log map are all
// generated from this one description, so the layout can change without
// touching the builders.
export const CELL = 3
export const cx = (c) => (c - 12) * CELL
export const cz = (r) => (r - 26) * CELL

// theme: wall and floor tint. sound: acoustic preset in audio.js.
export const regions = {
  Ward: { name: 'Recovery ward', no: '00', theme: 'clinic', sound: 'Ward' },
  Plant: { name: 'Power plant', no: '01', theme: 'plant', sound: 'Plant' },
  Stores: { name: 'Stores', no: '02', theme: 'plant', sound: 'Stores' },
  Relay: { name: 'Radio relay', no: '03', theme: 'archive', sound: 'Relay' },
  Records: { name: 'Records', no: '04', theme: 'archive', sound: 'Records' },
  Lab: { name: 'Acoustics lab', no: '05', theme: 'clinic', sound: 'Lab' },
  Isolation: { name: 'Isolation', no: '06', theme: 'cold', sound: 'Isolation' },
  Receiver: { name: 'Deep receiver', no: '07', theme: 'deep', sound: 'Receiver' },
  Canteen: { name: 'Canteen', no: '08', theme: 'canteen', sound: 'Canteen' },
  Hub: { name: 'Central atrium', no: '09', theme: 'service', sound: 'Hub' },
  Dorm: { name: 'Staff quarters', no: '10', theme: 'canteen', sound: 'Records' },
  Morgue: { name: 'Cold storage', no: '11', theme: 'cold', sound: 'Isolation' },
  Pump: { name: 'Pump room', no: '12', theme: 'plant', sound: 'Pump' },
  Office: { name: 'Security office', no: '13', theme: 'archive', sound: 'Records' },
  Vault: { name: 'Receiver lock', no: '07', theme: 'deep', sound: 'Receiver' },
  South: { name: 'South corridor', no: 'C1', theme: 'service', sound: 'Spine', corridor: true },
  WestHall: { name: 'West concourse', no: 'C2', theme: 'service', sound: 'Spine', corridor: true },
  EastHall: { name: 'East concourse', no: 'C3', theme: 'service', sound: 'Spine', corridor: true },
  Stair: { name: 'North passage', no: 'C4', theme: 'service', sound: 'Spine', corridor: true },
  WestWing: { name: 'West wing', no: 'C5', theme: 'service', sound: 'Spine', corridor: true },
  EastWing: { name: 'East wing', no: 'C6', theme: 'service', sound: 'Spine', corridor: true },
  WestLink: { name: 'West service link', no: 'C7', theme: 'service', sound: 'Spine', corridor: true },
  EastLink: { name: 'East service link', no: 'C8', theme: 'service', sound: 'Spine', corridor: true },
  Stub: { name: 'Sealed annex', no: 'C9', theme: 'service', sound: 'Spine', corridor: true },
  Checkpoint: { name: 'Security checkpoint', no: 'C10', theme: 'deep', sound: 'Spine', corridor: true },
  Deep: { name: 'Deep corridor', no: 'C11', theme: 'deep', sound: 'Spine', corridor: true },
  TunnelW: { name: 'West crawlway', no: 'B6', theme: 'tunnel', sound: 'Tunnel', corridor: true, low: true },
  TunnelE: { name: 'East crawlway', no: 'B6', theme: 'tunnel', sound: 'Tunnel', corridor: true, low: true },
}

// [region, col0, row0, col1, row1], inclusive. Row 0 is the far north.
const fills = [
  ['Ward', 10, 26, 14, 28],
  ['South', 12, 21, 12, 25],
  ['WestHall', 0, 21, 11, 21],
  ['EastHall', 13, 21, 22, 21],
  ['Plant', 1, 22, 5, 26],
  ['Stores', 17, 22, 21, 25],
  ['Canteen', 6, 16, 10, 20],
  ['Stair', 13, 16, 13, 20],
  ['Hub', 9, 11, 15, 15],
  ['WestWing', 5, 13, 8, 13],
  ['Dorm', 5, 10, 8, 12],
  ['Relay', 1, 11, 4, 15],
  ['WestLink', 2, 16, 2, 20],
  ['EastWing', 16, 13, 18, 13],
  ['Stub', 17, 9, 17, 12],
  ['Records', 19, 11, 22, 15],
  ['EastLink', 21, 16, 21, 20],
  ['Checkpoint', 12, 6, 12, 10],
  ['Office', 13, 8, 14, 9],
  ['Deep', 3, 5, 21, 5],
  ['Lab', 2, 1, 7, 4],
  ['Isolation', 16, 1, 21, 4],
  ['Vault', 12, 4, 12, 4],
  ['Receiver', 10, 0, 14, 3],
  ['Morgue', 7, 6, 10, 8],
  ['Pump', 15, 6, 19, 8],
  ['TunnelW', 1, 5, 2, 5],
  ['TunnelW', 1, 6, 1, 10],
  ['TunnelE', 22, 5, 22, 10],
]

// Doors sit on the edge between cell (c, r) and its neighbour in direction dir.
// lock names the flag that keeps it shut; see locked() in main.js.
export const doorways = [
  { c: 12, r: 25, dir: 'S', id: 'ward', lock: 'card', label: 'WARD   /   00' },
  { c: 3, r: 21, dir: 'S', id: 'Plant', label: '01   /   POWER PLANT' },
  { c: 19, r: 21, dir: 'S', id: 'Stores', label: '02   /   STORES' },
  { c: 8, r: 21, dir: 'N', id: 'Canteen', label: '08   /   CANTEEN' },
  { c: 10, r: 16, dir: 'N', id: 'Canteen2', label: '09   /   ATRIUM' },
  { c: 6, r: 13, dir: 'N', id: 'Dorm', label: '10   /   QUARTERS' },
  { c: 13, r: 16, dir: 'N', id: 'atrium', label: '09   /   ATRIUM' },
  { c: 9, r: 13, dir: 'W', id: 'atrium', label: '10   /   QUARTERS' },
  { c: 15, r: 13, dir: 'E', id: 'atrium', label: '04   /   RECORDS' },
  { c: 5, r: 13, dir: 'W', id: 'bus', lock: 'power', label: '03   /   RADIO RELAY' },
  { c: 2, r: 16, dir: 'N', id: 'bus', lock: 'power', label: '03   /   RADIO RELAY' },
  { c: 18, r: 13, dir: 'E', id: 'bus', lock: 'power', label: '04   /   RECORDS' },
  { c: 21, r: 16, dir: 'N', id: 'bus', lock: 'power', label: '04   /   RECORDS' },
  { c: 12, r: 11, dir: 'N', id: 'gate', lock: 'gate', gate: true, label: '05 – 07   /   DEEP LEVEL' },
  { c: 12, r: 8, dir: 'E', id: 'Office', label: '13   /   SECURITY' },
  { c: 1, r: 10, dir: 'S', id: 'bypass', lock: 'gate', label: 'CRAWLWAY   /   B6' },
  { c: 22, r: 10, dir: 'S', id: 'bypass', lock: 'gate', label: 'CRAWLWAY   /   B6' },
  { c: 5, r: 5, dir: 'N', id: 'Lab', label: '05   /   ACOUSTICS' },
  { c: 18, r: 5, dir: 'N', id: 'Isolation', label: '06   /   ISOLATION' },
  { c: 9, r: 5, dir: 'S', id: 'Morgue', label: '11   /   COLD STORAGE' },
  { c: 16, r: 5, dir: 'S', id: 'Pump', label: '12   /   PUMPS' },
  { c: 12, r: 5, dir: 'N', id: 'vault', lock: 'bed', gate: true, label: '07   /   RECEIVER' },
  { c: 12, r: 4, dir: 'N', id: 'inner', lock: 'bed', gate: true, label: 'DEEP   RECEIVER' },
]

const step = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }
export const owner = new Map()
for (const [id, c0, r0, c1, r1] of fills)
  for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) owner.set(c + ',' + r, id)
export const regionAt = (c, r) => owner.get(c + ',' + r)

// Corridors open freely into one another. Everything else needs a doorway.
const doorKey = (c, r, dir) => {
  const [dc, dr] = step[dir]
  return dir === 'N' || dir === 'W' ? c + ',' + r + ',' + dir : c + dc + ',' + (r + dr) + ',' + (dir === 'S' ? 'N' : 'W')
}
const doorAt = new Map(doorways.map((d) => [doorKey(d.c, d.r, d.dir), d]))
export function edge(c, r, dir) {
  const a = regionAt(c, r),
    [dc, dr] = step[dir],
    b = regionAt(c + dc, r + dr)
  if (!a) return null
  if (!b) return { kind: 'wall' }
  if (a === b) return { kind: 'open' }
  const door = doorAt.get(doorKey(c, r, dir))
  if (door) return { kind: 'door', door }
  if (regions[a].corridor && regions[b].corridor) return { kind: 'open' }
  return { kind: 'partition', other: b }
}

// Greedy rectangles per region: the walkable area as axis-aligned boxes.
export const rooms = []
for (const id of Object.keys(regions)) {
  const left = new Set([...owner].filter(([, v]) => v === id).map(([k]) => k))
  while (left.size) {
    const [c0, r0] = [...left]
      .map((k) => k.split(',').map(Number))
      .sort((a, b) => a[1] - b[1] || a[0] - b[0])[0]
    let c1 = c0
    while (left.has(c1 + 1 + ',' + r0)) c1++
    let r1 = r0
    const row = (r) => {
      for (let c = c0; c <= c1; c++) if (!left.has(c + ',' + r)) return false
      return true
    }
    while (row(r1 + 1)) r1++
    for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) left.delete(c + ',' + r)
    const R = regions[id]
    rooms.push({
      id,
      ...R,
      c0,
      r0,
      c1,
      r1,
      x: (cx(c0) + cx(c1)) / 2,
      z: (cz(r0) + cz(r1)) / 2,
      w: (c1 - c0 + 1) * CELL,
      d: (r1 - r0 + 1) * CELL,
    })
  }
}
export const roomAt = (x, z) => {
  const c = Math.round(x / CELL) + 12,
    r = Math.round(z / CELL) + 26
  const id = regionAt(c, r)
  return (id && rooms.find((b) => b.id === id)) || rooms.find((b) => Math.abs(x - b.x) <= b.w / 2 + 0.01 && Math.abs(z - b.z) <= b.d / 2 + 0.01) || rooms[0]
}
export const center = (id) => {
  const list = rooms.filter((b) => b.id === id)
  let area = 0,
    x = 0,
    z = 0
  for (const b of list) {
    area += b.w * b.d
    x += b.x * b.w * b.d
    z += b.z * b.w * b.d
  }
  return { x: x / area, z: z / area }
}
