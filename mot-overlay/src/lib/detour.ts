import { angleDiff, dist, type LngLat, type LocalFrame } from './geo'
import { isOneway, type Chain, type OsmNet, type OsmWay } from './road/network'
import { flipSite, type RoadSite } from './site'

export interface DetourTurn { coord: LngLat; dir: 'L' | 'R'; street: string; bearing: number }
export interface DetourRoute {
  path: LngLat[]
  lengthFt: number
  /** Chainage on the closure's own alignment where traffic leaves the closed road. */
  leaveCh: number
  leave: { coord: LngLat; bearing: number; dir: 'L' | 'R' }
  rejoin: { coord: LngLat; bearing: number }
  turns: DetourTurn[]
  streets: string[]
}
export interface Detours { ours: DetourRoute | null; opposing: DetourRoute | null }

interface Edge { from: number; to: number; len: number; cost: number; bearing: number; way: OsmWay; next: number[] }

const CLASS_COST: Record<string, number> = { trunk: 1, primary: 1, secondary: 1, tertiary: 1.15, unclassified: 2.5, residential: 8 }

class Heap {
  private a: [number, number][] = []
  get size() { return this.a.length }
  push(item: [number, number]) {
    const { a } = this
    let i = a.push(item) - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (a[p][0] <= a[i][0]) break
      ;[a[p], a[i]] = [a[i], a[p]]
      i = p
    }
  }
  pop(): [number, number] {
    const { a } = this
    const top = a[0]
    const last = a.pop()!
    if (a.length) {
      a[0] = last
      for (let i = 0; ;) {
        const l = 2 * i + 1
        const m = l + 1 < a.length && a[l + 1][0] < a[l][0] ? l + 1 : l
        if (m >= a.length || a[i][0] <= a[m][0]) break
        ;[a[m], a[i]] = [a[i], a[m]]
        i = m
      }
    }
    return top
  }
}

/** Shortest suitable path around the closed segment, preferring collectors and arterials over residential streets. */
function route(net: OsmNet, chain: Chain, frame: LocalFrame, blocked: (p: LngLat) => boolean, startNode: number, endNode: number): { edges: Edge[]; coordOf: Map<number, LngLat> } | null {
  const coordOf = new Map<number, LngLat>()
  const edges: Edge[] = []
  const outOf = new Map<number, number[]>()
  const add = (from: number, to: number, way: OsmWay) => {
    const p = coordOf.get(from)!
    const q = coordOf.get(to)!
    if (blocked([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2])) return
    const a = frame.toXY(p)
    const b = frame.toXY(q)
    const len = dist(a, b)
    const cls = (way.tags.highway ?? '').replace('_link', '')
    edges.push({ from, to, len, cost: len * (CLASS_COST[cls] ?? 8), bearing: (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI, way, next: [] })
    outOf.set(from, [...(outOf.get(from) ?? []), edges.length - 1])
  }
  for (const w of net.ways) {
    w.nodes.forEach((n, i) => coordOf.set(n, w.coords[i]))
    for (let i = 0; i < w.nodes.length - 1; i++) {
      add(w.nodes[i], w.nodes[i + 1], w)
      if (!isOneway(w)) add(w.nodes[i + 1], w.nodes[i], w)
    }
  }
  if (!outOf.has(startNode)) return null
  const best = new Float64Array(edges.length).fill(Infinity)
  const prev = new Int32Array(edges.length).fill(-1)
  const heap = new Heap()
  const onChain = new Set(chain.nodes)
  for (const e of outOf.get(startNode)!) {
    if (!onChain.has(edges[e].to)) continue
    best[e] = edges[e].cost
    heap.push([best[e], e])
  }
  while (heap.size) {
    const [cost, i] = heap.pop()
    if (cost > best[i]) continue
    const e = edges[i]
    if (e.to === endNode) {
      const path: Edge[] = []
      for (let k = i; k >= 0; k = prev[k]) path.unshift(edges[k])
      return { edges: path, coordOf }
    }
    for (const j of outOf.get(e.to) ?? []) {
      const turn = angleDiff(edges[j].bearing, e.bearing)
      if (turn > 150) continue
      const next = cost + edges[j].cost + (turn > 45 ? 250 : 0)
      if (next < best[j]) {
        best[j] = next
        prev[j] = i
        heap.push([next, j])
      }
    }
  }
  return null
}

function oneDirection(site: RoadSite, net: OsmNet, closed: [LngLat, LngLat]): Omit<DetourRoute, 'leaveCh'> | null {
  const { alignment, chain } = site
  const chs = closed.map((p) => alignment.project(p).ch).sort((a, b) => a - b)
  const known = new Set(net.ways.flatMap((w) => w.nodes))
  const nodes = chain.nodes.map((n, i) => ({ n, ch: alignment.project(chain.coords[i]).ch })).filter((x) => known.has(x.n))
  const before = nodes.filter((x) => x.ch < chs[0] - 20)
  const after = nodes.filter((x) => x.ch > chs[1] + 20)
  if (!before.length || !after.length) return null
  const start = before.find((x) => x.ch > chs[0] - REACH_FT) ?? before[0]
  const end = [...after].reverse().find((x) => x.ch < chs[1] + REACH_FT) ?? after[after.length - 1]
  const blocked = (p: LngLat) => {
    const q = alignment.project(p)
    return q.ch > chs[0] && q.ch < chs[1] && Math.abs(q.d) < 140
  }
  const found = route(net, chain, alignment.frame, blocked, start.n, end.n)
  if (!found) return null

  const onChain = new Set(chain.nodes)
  const { edges, coordOf } = found
  const isMain = (e: Edge) => onChain.has(e.from) && onChain.has(e.to)
  const first = edges.findIndex((e) => !isMain(e))
  const last = edges.length - 1 - [...edges].reverse().findIndex((e) => !isMain(e))
  if (first < 1 || first > last) return null
  const used = edges.slice(first, last + 1)
  const signed = (a: number, b: number) => ((b - a + 540) % 360) - 180
  const streetOf = (e: Edge) => e.way.tags.name ?? e.way.tags.ref ?? ''
  const turns: DetourTurn[] = []
  for (let i = first + 1; i <= Math.min(last + 1, edges.length - 1); i++) {
    // Compare headings a little before and after the node so short median and corner pieces do not split one turn.
    const inn = edges[i - 1]
    const out = edges[i]
    const t = signed(inn.bearing, out.bearing)
    if (Math.abs(t) < 40) continue
    const coord = coordOf.get(out.from)!
    const near = turns[turns.length - 1]
    if (near && dist(alignment.frame.toXY(near.coord), alignment.frame.toXY(coord)) < 130 && near.dir === (t > 0 ? 'R' : 'L')) continue
    turns.push({ coord, dir: t > 0 ? 'R' : 'L', street: streetOf(out), bearing: (inn.bearing + 360) % 360 })
  }
  const leaveEdge = edges[first]
  const rejoin = coordOf.get(edges[last].to)!
  return {
    path: [coordOf.get(used[0].from)!, ...used.map((e) => coordOf.get(e.to)!)],
    lengthFt: used.reduce((a, e) => a + e.len, 0),
    leave: { coord: coordOf.get(leaveEdge.from)!, bearing: (edges[first - 1].bearing + 360) % 360, dir: signed(edges[first - 1].bearing, leaveEdge.bearing) > 0 ? 'R' : 'L' },
    rejoin: { coord: rejoin, bearing: alignment.bearing(alignment.project(rejoin).ch) },
    turns,
    streets: [...new Set(used.map(streetOf).filter(Boolean))],
  }
}

/** How far from the closure a detour may leave or rejoin the road. */
export const REACH_FT = 7500

export function detourBox(site: RoadSite, from: number, to: number, reach = REACH_FT): [number, number, number, number] {
  const pts = [site.alignment.at(from).p, site.alignment.at(to).p]
  const f = site.alignment.frame
  const [w, s] = f.toLngLat([Math.min(...pts.map((p) => p[0])) - reach, Math.min(...pts.map((p) => p[1])) - reach])
  const [e, n] = f.toLngLat([Math.max(...pts.map((p) => p[0])) + reach, Math.max(...pts.map((p) => p[1])) + reach])
  return [w, s, e, n].map((v) => Math.round(v * 1e5) / 1e5) as [number, number, number, number]
}

export function computeDetours(site: RoadSite, streets: OsmNet, workStart: number, closed: [number, number]): Detours {
  const ends: [LngLat, LngLat] = [site.alignment.offset(workStart + closed[0], 0), site.alignment.offset(workStart + closed[1], 0)]
  const withS = (s: RoadSite | null): DetourRoute | null => {
    const r = s && oneDirection(s, streets, ends)
    return r ? { ...r, leaveCh: site.alignment.project(r.leave.coord).ch } : null
  }
  const back = flipSite(site, site.alignment.offset(workStart, 0))
  return { ours: withS(site), opposing: withS(back) }
}
