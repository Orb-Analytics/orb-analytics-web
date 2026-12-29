import type { Feature, FeatureCollection, Geometry, LineString, Point, Polygon } from 'geojson'
import type { Conflict } from './conflicts'
import type { Detours } from './detour'
import { SIGNS } from './fdot/signs'
import type { Knot, Layout, SiteConfig, Zone } from './fdot/types'
import type { Alignment, LngLat } from './geo'
import type { SideStreetSign } from './sidestreets'
import { stationLabel } from './station'

const STEP = 10
type FC<G extends Geometry> = FeatureCollection<G>
const fc = <G extends Geometry>(features: Feature<G>[]): FC<G> => ({ type: 'FeatureCollection', features })
const point = (c: LngLat, properties: object): Feature<Point> => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: { ...properties } })
const line = (c: LngLat[], properties: object): Feature<LineString> => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: c }, properties: { ...properties } })

const lerp = (k: Knot[], s: number) => {
  for (let i = 0; i < k.length - 1; i++) {
    if (s <= k[i + 1].s) return k[i].d + ((k[i + 1].d - k[i].d) * (s - k[i].s)) / (k[i + 1].s - k[i].s || 1)
  }
  return k[k.length - 1].d
}

/** Places station/offset layouts on the road's real curve. Every map, KML and PDF shape comes from here. */
export class Projector {
  readonly alignment: Alignment
  readonly workStart: number

  constructor(alignment: Alignment, workStart: number) {
    this.alignment = alignment
    this.workStart = workStart
  }
  at = (s: number, d: number): LngLat => this.alignment.offset(this.workStart + s, d)
  bearing = (s: number, facing: 1 | -1 = 1) => (this.alignment.bearing(this.workStart + s) + (facing === 1 ? 0 : 180)) % 360

  curve(s0: number, s1: number, d: (s: number) => number): LngLat[] {
    const n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / STEP))
    return Array.from({ length: n + 1 }, (_, i) => {
      const s = s0 + ((s1 - s0) * i) / n
      return this.at(s, d(s))
    })
  }
  zone(z: Zone): LngLat[] {
    const right = this.curve(z.s0, z.s1, (s) => lerp(z.right, s))
    const left = this.curve(z.s1, z.s0, (s) => lerp(z.left, s))
    return [...right, ...left, right[0]]
  }
  rect(s: number, d: number, along: number, across: number): LngLat[] {
    const a = along / 2
    const b = across / 2
    return [[-a, -b], [a, -b], [a, b], [-a, b], [-a, -b]].map(([x, y]) => this.at(s + x, d + y))
  }
}

export interface Overlay {
  zones: FC<Polygon>
  /** 45 degree hatching over the work area, true to scale. */
  hatch: FC<LineString>
  devices: FC<Point>
  signs: FC<Point>
  equipment: FC<Point>
  equipmentShapes: FC<Polygon>
  dimLines: FC<LineString>
  dimLabels: FC<Point>
  edges: FC<LineString>
  conflicts: FC<Point>
  detour: FC<LineString>
}

/** Distance of each callout row from the road edge, feet. */
export const DIM_ROW = [34, 52]

export function buildOverlay(p: Projector, layout: Layout, config: SiteConfig, conflicts: Conflict[], sideSigns: SideStreetSign[], detours: Detours | null): Overlay {
  const zones = layout.zones.map((z): Feature<Polygon> => ({
    type: 'Feature', geometry: { type: 'Polygon', coordinates: [p.zone(z)] },
    properties: { id: z.id, kind: z.kind, label: z.label, length: Math.round(z.s1 - z.s0), from: stationLabel(z.s0), to: stationLabel(z.s1) },
  }))
  const hatch: Feature<LineString>[] = []
  for (const z of layout.zones) {
    if (z.kind !== 'work') continue
    const left = z.left[0].d
    const right = z.right[0].d
    const width = right - left
    const gap = Math.max(8, (z.s1 - z.s0) / 400)
    for (let s = z.s0 - width + gap; s < z.s1; s += gap) {
      const a = Math.max(s, z.s0)
      const b = Math.min(s + width, z.s1)
      if (b > a) hatch.push(line([p.at(a, left + a - s), p.at(b, left + b - s)], {}))
    }
  }
  const devices = layout.devices.map((d) => point(p.at(d.s, d.d), { kind: layout.device, zone: d.zone, station: stationLabel(d.s) }))
  const signs = layout.signs.map((s) =>
    point(p.at(s.s, s.d), { id: s.id, code: s.code, legend: SIGNS[s.code].legend, station: stationLabel(s.s), group: 'main', s: s.s, d: s.d, outward: s.d > (layout.edges.left + layout.edges.right) / 2 ? 1 : -1, cite: s.cite.ref, mount: s.mount }))
  signs.push(...sideSigns.map((s) => point(s.coord, { id: s.id, code: s.code, legend: `${SIGNS[s.code].legend} on ${s.street}`, station: '', group: 'side', cite: 'Index 102-600 Sh 4, Intersecting Road Signing', mount: 'stand' })))

  const equipment = layout.equipment.map((e) => point(p.at(e.s, e.d), { id: e.id, kind: e.kind, label: e.label, mode: e.mode ?? '', bearing: p.bearing(e.s, e.facing), station: stationLabel(e.s), cite: e.cite.ref }))
  const shapes: Feature<Polygon>[] = []
  for (const e of layout.equipment) {
    const poly = (ring: LngLat[]) => shapes.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { kind: e.kind } })
    if (e.kind === 'arrow_board') poly(p.rect(e.s, e.d, 12, 8))
    if (e.kind === 'barricade') poly(p.rect(e.s, e.d, 2, e.width ?? 6))
    if (e.kind === 'rumble') for (const k of [-20, 0, 20]) poly(p.rect(e.s + k, e.d, 1.2, (e.width ?? 12) - 1))
  }

  const dimLines: Feature<LineString>[] = []
  const dimLabels: Feature<Point>[] = []
  layout.dims.forEach((d, i) => {
    const edge = d.side === 1 ? layout.edges.roadRight : layout.edges.roadLeft
    const at = edge + d.side * DIM_ROW[d.row]
    dimLines.push(line(p.curve(d.s0, d.s1, () => at), { i }))
    for (const s of [d.s0, d.s1]) dimLines.push(line([p.at(s, edge + d.side * 6), p.at(s, at + d.side * 5)], { i }))
    const mid = (d.s0 + d.s1) / 2
    let angle = p.bearing(mid) - 90
    if (angle > 90) angle -= 180
    if (angle < -90) angle += 180
    dimLabels.push(point(p.at(mid, at + d.side * 7), { label: d.label, angle, row: d.row }))
  })

  const [s0, s1] = layout.footprint
  const { left, right, roadLeft, roadRight } = layout.edges
  const lanes: Feature<LineString>[] = [
    line(p.curve(s0, s1, () => right), { kind: 'edge' }), line(p.curve(s0, s1, () => left), { kind: 'edge' }),
  ]
  for (let i = 1; i < config.lanes; i++) lanes.push(line(p.curve(s0, s1, () => left + i * config.laneWidth), { kind: 'lane' }))
  if (roadLeft < left) lanes.push(line(p.curve(s0, s1, () => roadLeft), { kind: 'edge' }))
  if (roadRight > right) lanes.push(line(p.curve(s0, s1, () => roadRight), { kind: 'edge' }))

  const detour: Feature<LineString>[] = []
  for (const [key, r] of [['ours', detours?.ours], ['opposing', detours?.opposing]] as const) {
    if (!r) continue
    detour.push(line(r.path, { key }))
    const at = (c: LngLat, bearing: number, right: number): LngLat => {
      const xy = p.alignment.frame.toXY(c)
      const a = (bearing * Math.PI) / 180
      return p.alignment.frame.toLngLat([xy[0] + Math.cos(a) * right, xy[1] - Math.sin(a) * right])
    }
    const add = (c: LngLat, bearing: number, code: string, legend: string) =>
      signs.push(point(at(c, bearing, 40), { id: `${key}-${signs.length}`, code, legend, station: '', group: 'detour', cite: 'MUTCD 11th Ed., Sec. 6I.02', mount: code.startsWith('M4-10') || code === 'R11-4' ? 'barricade' : 'stand' }))
    add(r.leave.coord, r.leave.bearing, `M4-10${r.leave.dir}`, `Detour leaves the road, station ${stationLabel(r.leaveCh - p.workStart)}`)
    r.turns.forEach((t) => add(t.coord, t.bearing, `M4-9${t.dir}`, `Turn onto ${t.street || 'the next street'}`))
    add(r.rejoin.coord, r.rejoin.bearing, 'M4-8a', 'Detour ends')
  }

  return {
    zones: fc(zones), hatch: fc(hatch), devices: fc(devices), signs: fc(signs), equipment: fc(equipment), equipmentShapes: fc(shapes),
    dimLines: fc(dimLines), dimLabels: fc(dimLabels), edges: fc(lanes), detour: fc(detour),
    conflicts: fc(conflicts.map((c, i) => point(c.coord, { id: c.id, n: String(i + 1), kind: c.kind, name: c.name, severity: c.severity, zone: c.zone, station: c.station }))),
  }
}
