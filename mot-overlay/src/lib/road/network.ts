import { lineIntersect, lineString } from '@turf/turf'
import { Alignment, angleDiff, dist, LocalFrame, type LngLat, type XY } from '../geo'

export interface OsmWay { id: number; nodes: number[]; coords: LngLat[]; tags: Record<string, string> }
export interface OsmNet { ways: OsmWay[]; nodes: Record<number, Record<string, string>>; center: LngLat; radiusM: number; source?: 'tiles' }

interface OverpassElement {
  type: 'node' | 'way' | 'relation'
  id: number
  nodes?: number[]
  geometry?: { lat: number; lon: number }[]
  tags?: Record<string, string>
}

export function parseOverpass(json: { elements: OverpassElement[] }, center: LngLat, radiusM: number): OsmNet {
  const ways = new Map<number, OsmWay>()
  const nodes: OsmNet['nodes'] = {}
  for (const e of json.elements) {
    if (e.type === 'node' && e.tags) nodes[e.id] = e.tags
    if (e.type === 'way' && e.nodes && e.geometry && e.geometry.length > 1) {
      const way: OsmWay = { id: e.id, nodes: [...e.nodes], coords: e.geometry.map((g) => [g.lon, g.lat]), tags: { ...e.tags } }
      if (way.tags.oneway === '-1') {
        way.nodes.reverse()
        way.coords.reverse()
        way.tags.oneway = 'yes'
      }
      ways.set(way.id, way)
    }
  }
  return { ways: [...ways.values()], nodes, center, radiusM }
}

const DRIVE = /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|road)$/
const LINK = /_link$/
const PATH = /^(footway|path|cycleway|pedestrian)$/
export const isMainRoad = (w: OsmWay) => DRIVE.test(w.tags.highway ?? '')
export const isOneway = (w: OsmWay) => w.tags.oneway === 'yes' || w.tags.oneway === '1' || w.tags.highway === 'motorway' || w.tags.junction === 'roundabout'
const sameRoad = (a: OsmWay, b: OsmWay) =>
  (!!a.tags.name && a.tags.name === b.tags.name) || (!!a.tags.ref && a.tags.ref === b.tags.ref)

/** A continuous path along one road in the direction of travel. */
export interface Chain {
  coords: LngLat[]
  nodes: number[]
  wayIds: Set<number>
  /** The way the user picked, used for tags. */
  seed: OsmWay
}

export function nearestWay(net: OsmNet, p: LngLat, filter: (w: OsmWay) => boolean = isMainRoad): { way: OsmWay; distance: number; bearing: number } | null {
  const frame = new LocalFrame(p)
  let best: { way: OsmWay; distance: number; bearing: number } | null = null
  for (const way of net.ways) {
    if (!filter(way)) continue
    for (let i = 0; i < way.coords.length - 1; i++) {
      const a = frame.toXY(way.coords[i])
      const b = frame.toXY(way.coords[i + 1])
      const vx = b[0] - a[0]
      const vy = b[1] - a[1]
      const len2 = vx * vx + vy * vy || 1
      const t = Math.max(0, Math.min(1, -(a[0] * vx + a[1] * vy) / len2))
      const d = Math.hypot(a[0] + vx * t, a[1] + vy * t)
      if (!best || d < best.distance) best = { way, distance: d, bearing: (Math.atan2(vx, vy) * 180) / Math.PI }
    }
  }
  return best
}

const headingAt = (coords: LngLat[], fromEnd: boolean): number => {
  const f = new LocalFrame(coords[0])
  const [a, b] = fromEnd ? [coords[coords.length - 2], coords[coords.length - 1]] : [coords[0], coords[1]]
  const p = f.toXY(a)
  const q = f.toXY(b)
  return (Math.atan2(q[0] - p[0], q[1] - p[1]) * 180) / Math.PI
}

/** Follows a road from the seed way both ways, keeping to the same name or ref through splits. */
export function buildChain(net: OsmNet, seed: OsmWay, reverse: boolean): Chain {
  const flip = reverse && !isOneway(seed)
  let coords = flip ? [...seed.coords].reverse() : [...seed.coords]
  let nodes = flip ? [...seed.nodes].reverse() : [...seed.nodes]
  const used = new Set([seed.id])
  const byNode = new Map<number, OsmWay[]>()
  for (const w of net.ways) {
    if (!isMainRoad(w) && !(LINK.test(w.tags.highway ?? '') && sameRoad(w, seed))) continue
    for (const n of w.nodes) byNode.set(n, [...(byNode.get(n) ?? []), w])
  }

  const step = (forward: boolean): boolean => {
    const node = forward ? nodes[nodes.length - 1] : nodes[0]
    const travel = headingAt(coords, forward)
    let best: { score: number; coords: LngLat[]; nodes: number[]; id: number } | null = null
    for (const w of byNode.get(node) ?? []) {
      if (used.has(w.id)) continue
      const i = w.nodes.indexOf(node)
      const pieces: { c: LngLat[]; n: number[]; along: boolean }[] = []
      if (i < w.nodes.length - 1) pieces.push({ c: w.coords.slice(i), n: w.nodes.slice(i), along: true })
      if (i > 0) pieces.push({ c: w.coords.slice(0, i + 1).reverse(), n: w.nodes.slice(0, i + 1).reverse(), along: false })
      for (const piece of pieces) {
        // Going upstream the piece is walked backwards, so a one-way street must point back at the node.
        if (isOneway(w) && piece.along !== forward) continue
        const out = headingAt(piece.c, false)
        const turn = angleDiff(out, forward ? travel : travel + 180)
        const same = sameRoad(w, seed)
        if (turn > (same ? 75 : 30)) continue
        const score = turn + (same ? 0 : 60)
        if (!best || score < best.score) best = { score, coords: piece.c, nodes: piece.n, id: w.id }
      }
    }
    if (!best) return false
    used.add(best.id)
    if (forward) {
      coords = coords.concat(best.coords.slice(1))
      nodes = nodes.concat(best.nodes.slice(1))
    } else {
      coords = best.coords.slice(1).reverse().concat(coords)
      nodes = best.nodes.slice(1).reverse().concat(nodes)
    }
    return true
  }
  for (let i = 0; i < 400 && step(true); i++);
  for (let i = 0; i < 400 && step(false); i++);
  return { coords, nodes, wayIds: used, seed }
}

/** The carriageway of the same road running the other way, near a point. */
export function findOpposing(net: OsmNet, chain: Chain, p: LngLat, bearing: number): { way: OsmWay; gapFt: number } | null {
  const hit = nearestWay(net, p, (w) => {
    if (!isMainRoad(w) || !isOneway(w) || chain.wayIds.has(w.id) || !sameRoad(w, chain.seed)) return false
    return angleDiff(headingAt([w.coords[0], w.coords[w.coords.length - 1]], false), bearing) > 120
  })
  return hit && hit.distance < 300 ? { way: hit.way, gapFt: hit.distance } : null
}

export type FeatureKind = 'driveway' | 'side_street' | 'median_opening' | 'ramp' | 'crosswalk' | 'railroad'

export interface Approach {
  /** Path from the main road outward. */
  path: LngLat[]
  name: string
}

export interface RoadFeature {
  id: string
  kind: FeatureKind
  name: string
  coord: LngLat
  side: 'right' | 'left' | 'both'
  signalized: boolean
  /** Side-street legs that bring traffic into the work zone. */
  approaches: Approach[]
  source: 'osm' | 'user'
}

const MAX_APPROACH_FT = 900

const nodeIndex = new WeakMap<OsmNet, Map<number, OsmWay[]>>()
function waysAt(net: OsmNet, node: number): OsmWay[] {
  let index = nodeIndex.get(net)
  if (!index) {
    index = new Map()
    for (const w of net.ways) for (const n of w.nodes) {
      const list = index.get(n)
      if (!list) index.set(n, [w])
      else if (!list.includes(w)) list.push(w)
    }
    nodeIndex.set(net, index)
  }
  return index.get(node) ?? []
}

function traceLeg(net: OsmNet, start: OsmWay, i: number, dir: 1 | -1, skip: Set<number>, frame: LocalFrame): { path: LngLat[]; length: number; inbound: boolean; name: string } {
  const path: LngLat[] = [start.coords[i]]
  let way = start
  let at = i
  let length = 0
  let inbound = !isOneway(start) || dir === -1
  let name = start.tags.name ?? ''
  const used = new Set([start.id])
  while (length < MAX_APPROACH_FT) {
    for (let j = at + dir; j >= 0 && j < way.coords.length; j += dir) {
      length += dist(frame.toXY(path[path.length - 1]), frame.toXY(way.coords[j]))
      path.push(way.coords[j])
      at = j
    }
    const end = way.nodes[at]
    const heading = path.length > 1 ? headingAt(path.slice(-2), false) : 0
    let next: { way: OsmWay; at: number; dir: 1 | -1; turn: number } | null = null
    for (const w of waysAt(net, end)) {
      if (used.has(w.id) || skip.has(w.id) || !(isMainRoad(w) || LINK.test(w.tags.highway ?? ''))) continue
      const k = w.nodes.indexOf(end)
      if (k < 0) continue
      for (const d of [1, -1] as const) {
        const q = w.coords[k + d]
        if (!q) continue
        const turn = angleDiff(headingAt([w.coords[k], q], false), heading)
        if (turn < 40 && (!next || turn < next.turn)) next = { way: w, at: k, dir: d, turn }
      }
    }
    if (!next) break
    way = next.way
    at = next.at
    dir = next.dir
    used.add(way.id)
    if (isOneway(way) && dir === 1) inbound = false
    name ||= way.tags.name ?? ''
  }
  return { path, length, inbound, name }
}

/** Everything that meets the carriageway: driveways, streets, median openings, crosswalks, rail. */
export function findFeatures(net: OsmNet, chain: Chain, alignment: Alignment, divided: boolean): RoadFeature[] {
  const { frame } = alignment
  const mainIds = new Set(net.ways.filter((w) => chain.wayIds.has(w.id) || (isMainRoad(w) && sameRoad(w, chain.seed))).map((w) => w.id))

  const out: RoadFeature[] = []
  const signalChs = chain.nodes.flatMap((n, i) => (net.nodes[n]?.highway === 'traffic_signals' ? [alignment.project(chain.coords[i]).ch] : []))
  const nearSignal = (ch: number) => signalChs.some((s) => Math.abs(s - ch) < 90)

  chain.nodes.forEach((node, i) => {
    const coord = chain.coords[i]
    const ways = waysAt(net, node).filter((w) => !mainIds.has(w.id))
    const { ch } = alignment.project(coord)
    const tags = net.nodes[node] ?? {}
    if (tags.highway === 'crossing' || ways.some((w) => PATH.test(w.tags.highway ?? '') && w.tags.footway === 'crossing'))
      out.push({ id: `x${node}`, kind: 'crosswalk', name: 'Pedestrian crosswalk', coord, side: 'both', signalized: nearSignal(ch), approaches: [], source: 'osm' })
    if (tags.railway === 'level_crossing' || ways.some((w) => w.tags.railway === 'rail'))
      out.push({ id: `rr${node}`, kind: 'railroad', name: 'Railroad crossing', coord, side: 'both', signalized: false, approaches: [], source: 'osm' })

    const legs: { way: OsmWay; right: boolean; leg: ReturnType<typeof traceLeg> }[] = []
    for (const way of ways) {
      const hw = way.tags.highway ?? ''
      if (!(DRIVE.test(hw) || LINK.test(hw) || hw === 'service' || hw === 'track')) continue
      const k = way.nodes.indexOf(node)
      for (const dir of [1, -1] as const) {
        if (!way.coords[k + dir]) continue
        const leg = traceLeg(net, way, k, dir, chain.wayIds, frame)
        const probe = pointAlong(leg.path, 40, frame)
        legs.push({ way, right: alignment.project(probe).d > 0, leg })
      }
    }
    const isStreet = (w: OsmWay) => DRIVE.test(w.tags.highway ?? '')
    const isLink = (w: OsmWay) => LINK.test(w.tags.highway ?? '')
    const isDrive = (w: OsmWay) => !isStreet(w) && !isLink(w)
    const approach = (l: (typeof legs)[number]): Approach[] => (l.leg.inbound && l.leg.length > 150 ? [{ path: l.leg.path, name: l.leg.name }] : [])
    const near = legs.filter((l) => l.right || !divided)
    const across = divided ? legs.filter((l) => !l.right) : []

    const streets = near.filter((l) => isStreet(l.way))
    const streetName = streets.find((l) => l.way.tags.name)?.way.tags.name ?? across.find((l) => l.leg.name && l.leg.name !== chain.seed.tags.name)?.leg.name
    if (streets.length)
      out.push({
        id: `s${node}`, kind: 'side_street', name: streetName ?? 'Unnamed street', coord,
        side: streets.every((l) => l.right) ? 'right' : streets.every((l) => !l.right) ? 'left' : 'both',
        signalized: tags.highway === 'traffic_signals' || nearSignal(ch),
        approaches: [...streets, ...across.filter((l) => l.leg.length > 200 && (isStreet(l.way) || !!l.leg.name))].flatMap(approach), source: 'osm',
      })
    const ramps = near.filter((l) => isLink(l.way))
    if (ramps.length)
      out.push({ id: `r${node}`, kind: 'ramp', name: ramps[0].way.tags.name ?? 'Turn roadway or ramp', coord, side: ramps[0].right ? 'right' : 'left', signalized: nearSignal(ch), approaches: [], source: 'osm' })
    const drives = near.filter((l) => isDrive(l.way))
    if (drives.length)
      out.push({
        id: `d${node}`, kind: 'driveway', name: drives[0].way.tags.name ?? (drives[0].way.tags.service === 'alley' ? 'Alley' : 'Driveway'), coord,
        side: drives.every((l) => l.right) ? 'right' : drives.every((l) => !l.right) ? 'left' : 'both', signalized: false, approaches: [], source: 'osm',
      })
    if (across.length)
      out.push({
        id: `m${node}`, kind: 'median_opening', name: streetName ? `Median opening at ${streetName}` : 'Median opening', coord, side: 'left',
        signalized: nearSignal(ch),
        approaches: streets.length ? [] : across.filter((l) => isStreet(l.way)).flatMap(approach), source: 'osm',
      })
  })

  const line = lineString(chain.coords)
  for (const w of net.ways) {
    if (!PATH.test(w.tags.highway ?? '') || w.tags.footway !== 'crossing' || w.nodes.some((n) => chain.nodes.includes(n))) continue
    for (const p of lineIntersect(line, lineString(w.coords)).features) {
      const coord = p.geometry.coordinates as LngLat
      const { ch } = alignment.project(coord)
      if (!out.some((f) => f.kind === 'crosswalk' && Math.abs(alignment.project(f.coord).ch - ch) < 15))
        out.push({ id: `xw${w.id}`, kind: 'crosswalk', name: 'Pedestrian crosswalk', coord, side: 'both', signalized: nearSignal(ch), approaches: [], source: 'osm' })
    }
  }
  return dedupe(out, alignment)
}

/** Dual-mapped driveways and paired median turn legs often share one real opening. */
function dedupe(list: RoadFeature[], alignment: Alignment): RoadFeature[] {
  const kept: { f: RoadFeature; ch: number }[] = []
  for (const f of list) {
    const ch = alignment.project(f.coord).ch
    if (!kept.some((k) => k.f.kind === f.kind && k.f.side === f.side && Math.abs(k.ch - ch) < 15)) kept.push({ f, ch })
  }
  return kept.sort((a, b) => a.ch - b.ch).map((k) => k.f)
}

export function pointAlong(path: LngLat[], ft: number, frame: LocalFrame): LngLat {
  return poseAlong(path, ft, frame).coord
}

/** Point and unit direction at a distance along a path, clamped to its end. */
export function poseAlong(path: LngLat[], ft: number, frame: LocalFrame): { coord: LngLat; h: XY; reached: boolean } {
  let left = ft
  for (let i = 0; i < path.length - 1; i++) {
    const a = frame.toXY(path[i])
    const b = frame.toXY(path[i + 1])
    const len = dist(a, b)
    if (len === 0) continue
    const h: XY = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
    if (left <= len || i === path.length - 2) {
      const t = Math.min(left, len)
      return { coord: frame.toLngLat([a[0] + h[0] * t, a[1] + h[1] * t]), h, reached: left <= len }
    }
    left -= len
  }
  return { coord: path[0], h: [0, 1], reached: false }
}
