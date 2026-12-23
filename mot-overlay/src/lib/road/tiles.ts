import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import type { LngLat } from '../geo'
import type { OsmNet, OsmWay } from './network'

/**
 * Backup road source for when the Overpass servers are busy: the same OpenStreetMap streets, driveways and
 * paths, read from OpenFreeMap vector tiles. Tiles carry no lane counts, speeds or signals.
 */
const TILEJSON = 'https://tiles.openfreemap.org/planet'
const Z = 14
const EXTENT = 4096
const GRID = EXTENT * 2 ** Z
const HIGHWAY: Record<string, string> = { motorway: 'motorway', trunk: 'trunk', primary: 'primary', secondary: 'secondary', tertiary: 'tertiary', minor: 'residential', service: 'service' }

type Pt = [number, number]
interface Line { pts: Pt[]; tags: Record<string, string> }

const RAD = Math.PI / 180
const toGrid = ([lon, lat]: LngLat): Pt => [((lon + 180) / 360) * GRID, ((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2) * GRID]
const fromGrid = ([x, y]: Pt): LngLat => [(x / GRID) * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / GRID))) / RAD]

let template: Promise<string> | undefined
const tileUrl = () => (template ??= fetch(TILEJSON).then((r) => r.json()).then((j) => j.tiles[0] as string).catch((e) => {
  template = undefined
  throw e
}))

/** Tiles overlap by a small buffer. Cutting at the tile edge lets neighbouring pieces meet at one point. */
function clip(pts: Pt[]): Pt[][] {
  const out: Pt[][] = []
  let run: Pt[] = []
  const flush = () => {
    if (run.length > 1) out.push(run)
    run = []
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]]
    let t0 = 0
    let t1 = 1
    for (const k of [0, 1] as const) {
      const d = b[k] - a[k]
      if (d === 0) {
        if (a[k] < 0 || a[k] > EXTENT) t1 = -1
        continue
      }
      const [p, q] = [(0 - a[k]) / d, (EXTENT - a[k]) / d]
      t0 = Math.max(t0, Math.min(p, q))
      t1 = Math.min(t1, Math.max(p, q))
    }
    if (t0 >= t1) {
      flush()
      continue
    }
    const at = (t: number): Pt => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t)]
    if (!run.length) run.push(at(t0))
    run.push(at(t1))
    if (t1 < 1) flush()
  }
  flush()
  return out
}

const segDist = (p: Pt, a: Pt, b: Pt) => {
  const [vx, vy] = [b[0] - a[0], b[1] - a[1]]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1)))
  return Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vy * t)
}

interface Name { pts: Pt[]; name?: string; ref?: string; cls?: string }

/** Tiles join streets of one class into long lines and keep names in a separate layer, so names are matched segment by segment. */
function splitByName(pts: Pt[], named: Name[], cls: string): { pts: Pt[]; label?: Name }[] {
  const match = (a: Pt, b: Pt) => {
    // Probe inside the segment: its ends sit on crossings, where another street's name is just as close.
    const probes = [1 / 3, 2 / 3].map((t): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    const near = named.filter((n) => probes.every((q) => n.pts.some((v, k) => k > 0 && segDist(q, n.pts[k - 1], v) < 2)))
    return near.find((n) => n.cls === cls) ?? near[0]
  }
  const labels = pts.slice(1).map((b, i) => match(pts[i], b))
  const known = labels.findIndex((l) => l)
  labels.forEach((l, i) => { labels[i] = l ?? (i > 0 ? labels[i - 1] : labels[known]) })
  const out: { pts: Pt[]; label?: Name }[] = []
  labels.forEach((label, i) => {
    const last = out[out.length - 1]
    if (last && last.label?.name === label?.name && last.label?.ref === label?.ref) last.pts.push(pts[i + 1])
    else out.push({ pts: [pts[i], pts[i + 1]], label })
  })
  return out
}

interface Layer { length: number; feature(i: number): { type: number; properties: Record<string, string | number | boolean>; loadGeometry(): { x: number; y: number }[][] } }

const readTile = (data: ArrayBuffer) => readLayers(new VectorTile(new PbfReader(new Uint8Array(data))).layers)

export function readLayers(layers: Record<string, Layer | undefined>): Line[] {
  const named: Name[] = []
  const names = layers.transportation_name
  for (let i = 0; names && i < names.length; i++) {
    const f = names.feature(i)
    for (const g of f.loadGeometry()) named.push({ pts: g.map((p) => [p.x, p.y]), name: f.properties.name as string, ref: f.properties.ref as string, cls: f.properties.class as string })
  }
  const lines: Line[] = []
  const roads = layers.transportation
  for (let i = 0; roads && i < roads.length; i++) {
    const f = roads.feature(i)
    if (f.type !== 2) continue
    const p = f.properties
    const cls = String(p.class)
    const tags: Record<string, string> = {}
    if (HIGHWAY[cls]) tags.highway = p.ramp && cls !== 'service' && cls !== 'minor' ? `${HIGHWAY[cls]}_link` : HIGHWAY[cls]
    else if (cls === 'path' && !p.brunnel) Object.assign(tags, { highway: 'footway', footway: 'crossing' })
    else if (cls === 'rail' && !p.brunnel) tags.railway = 'rail'
    else continue
    if (p.service) tags.service = String(p.service)
    const flow = Number(p.oneway ?? 0)
    if (flow) tags.oneway = 'yes'
    for (const g of f.loadGeometry()) {
      const pts = g.map((q): Pt => [q.x, q.y])
      if (flow === -1) pts.reverse()
      const wants = !!tags.highway && tags.highway !== 'footway' && tags.highway !== 'service'
      for (const part of wants ? splitByName(pts, named, cls) : [{ pts, label: undefined }]) {
        const own = { ...tags, ...(part.label?.name && { name: part.label.name }), ...(part.label?.ref && { ref: part.label.ref }) }
        for (const piece of clip(part.pts)) lines.push({ pts: piece, tags: own })
      }
    }
  }
  return node(lines)
}

/** Puts a shared vertex wherever a line ends on another, since tiles may drop vertices on straight runs. */
function node(lines: Line[]): Line[] {
  const boxes = lines.map(({ pts }) => {
    const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])]
    return [Math.min(...xs) - 2, Math.min(...ys) - 2, Math.max(...xs) + 2, Math.max(...ys) + 2]
  })
  for (const l of lines) {
    if (l.tags.footway || l.tags.railway) continue
    for (const end of [0, l.pts.length - 1]) {
      const p = l.pts[end]
      for (const [i, m] of lines.entries()) {
        const [x0, y0, x1, y1] = boxes[i]
        if (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) continue
        if (m === l || m.tags.footway || m.pts.some((q) => q[0] === p[0] && q[1] === p[1])) continue
        const k = m.pts.findIndex((q, i) => i > 0 && segDist(p, m.pts[i - 1], q) <= 1.5)
        if (k > 0) m.pts.splice(k, 0, [...p])
      }
    }
  }
  return lines
}

export async function fetchTileNet(center: LngLat, reachM: number, keep: (tags: Record<string, string>) => boolean = () => true, signal?: AbortSignal): Promise<OsmNet> {
  const url = await tileUrl()
  const span = (reachM / (40075017 * Math.cos(center[1] * RAD))) * 2 ** Z
  const [cx, cy] = toGrid(center).map((v) => v / EXTENT)
  const jobs: Promise<{ x: number; y: number; lines: Line[] }>[] = []
  for (let x = Math.floor(cx - span); x <= cx + span; x++) {
    for (let y = Math.floor(cy - span); y <= cy + span; y++) {
      jobs.push(fetch(url.replace('{z}', String(Z)).replace('{x}', String(x)).replace('{y}', String(y)), { signal })
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`Street tiles answered ${r.status}`))))
        .then((data) => ({ x, y, lines: readTile(data).filter((l) => keep(l.tags)) })))
    }
  }
  const ids = new Map<string, number>()
  const nodeAt = (gx: number, gy: number): number => {
    const key = `${gx},${gy}`
    let id = ids.get(key)
    // Rounding can put the two halves of a line one grid step apart where tiles meet.
    if (id === undefined && (gx % EXTENT === 0 || gy % EXTENT === 0))
      for (const [dx, dy] of gx % EXTENT === 0 ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]]) id ??= ids.get(`${gx + dx},${gy + dy}`)
    id ??= ids.size + 1
    ids.set(key, id)
    return id
  }
  const ways: OsmWay[] = []
  for (const { x, y, lines } of await Promise.all(jobs)) {
    for (const l of lines) {
      const grid = l.pts.map(([px, py]): Pt => [x * EXTENT + px, y * EXTENT + py])
      const nodes = grid.map(([gx, gy]) => nodeAt(gx, gy))
      const own = grid.filter((_, i) => i === 0 || nodes[i] !== nodes[i - 1])
      if (own.length > 1) ways.push({ id: ways.length + 1, nodes: nodes.filter((n, i) => i === 0 || n !== nodes[i - 1]), coords: own.map(fromGrid), tags: l.tags })
    }
  }
  return { ways, nodes: {}, center, radiusM: reachM, source: 'tiles' }
}
