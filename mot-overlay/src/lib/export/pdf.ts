import type { jsPDF } from 'jspdf'
import type { Feature, LineString, Point, Polygon } from 'geojson'
import { DIM_ROW } from '../overlay'
import { ZONE_NAME } from '../fdot/engine'
import type { ZoneKind } from '../fdot/types'
import { FT_PER_M, type LngLat, type XY } from '../geo'
import { DETOUR_COLOR, DEVICE_COLOR, SEVERITY_COLOR, SEVERITY_NAME, ZONE_COLOR } from '../palette'
import { arrowBoardCanvas, personCanvas, signAspect, signCanvas, signFontReady } from '../signart'
import { stationLabel } from '../station'
import type { Plan } from './plan'
import { drawImagery } from './raster'

const PAGE = { w: 1224, h: 792 }
const M = 28
const TITLE_H = 80
const BODY = { x: M, y: M, w: PAGE.w - 2 * M, h: PAGE.h - 2 * M - TITLE_H }
const DPI = 150
const SCALES = [20, 30, 40, 50, 60, 80, 100, 150, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 3000]
/** Room kept clear on each side of the road centre on zoomed strips, feet. */
const STRIP_HALF_FT = 100

interface Rect { x: number; y: number; w: number; h: number }

/** Standard PDF fonts only cover Latin-1. */
export const latin = (s: string) =>
  s.replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').normalize('NFKC').replace(/[^\x20-\xff]/g, '')

export function pickScale(lengthFt: number, heightFt: number, rect: { w: number; h: number }): number {
  return SCALES.find((s) => (lengthFt / s) * 72 <= rect.w && (heightFt / s) * 72 <= rect.h) ?? SCALES[SCALES.length - 1]
}

/** Splits the closed area into equal strips no longer than fits across the sheet at 1 inch = 50 feet. */
export function planStrips(from: number, to: number): { ranges: [number, number][]; scale: number; perSheet: number } {
  const len = to - from
  const single = pickScale(len, 2 * STRIP_HALF_FT, BODY)
  if (single <= 50) return { ranges: [[from, to]], scale: single, perSheet: 1 }
  const max = (BODY.w / 72) * 50
  const n = Math.ceil(len / max)
  return { ranges: Array.from({ length: n }, (_, i) => [from + (len * i) / n, from + (len * (i + 1)) / n]), scale: 50, perSheet: 2 }
}

class View {
  readonly rect: Rect
  readonly scale: number
  readonly k: number
  readonly plan: Plan
  private readonly c: XY
  private readonly u: XY

  constructor(plan: Plan, rect: Rect, center: XY, heading: XY, scale: number) {
    this.plan = plan
    this.rect = rect
    this.scale = scale
    this.k = 72 / scale
    this.c = center
    // Keep the road horizontal and the sheet reading left to right, so north stays in the upper half.
    const n = Math.hypot(...heading) || 1
    const s = heading[0] < -1e-6 || (Math.abs(heading[0]) <= 1e-6 && heading[1] < 0) ? -1 : 1
    this.u = [(heading[0] / n) * s, (heading[1] / n) * s]
  }
  to = (ll: LngLat): XY => {
    const p = this.plan.site.alignment.frame.toXY(ll)
    const dx = p[0] - this.c[0]
    const dy = p[1] - this.c[1]
    const { x, y, w, h } = this.rect
    return [x + w / 2 + (dx * this.u[0] + dy * this.u[1]) * this.k, y + h / 2 + (dx * this.u[1] - dy * this.u[0]) * this.k]
  }
  from(px: number, py: number): LngLat {
    const { x, y, w, h } = this.rect
    const a = (px - x - w / 2) / this.k
    const b = (py - y - h / 2) / this.k
    return this.plan.site.alignment.frame.toLngLat([this.c[0] + a * this.u[0] + b * this.u[1], this.c[1] + a * this.u[1] - b * this.u[0]])
  }
  /** Page position of a station and offset. */
  st = (s: number, d: number): XY => this.to(this.plan.projector.at(s, d))
  /** Counter-clockwise page angle of north, degrees. */
  get north() { return (Math.atan2(this.u[0], this.u[1]) * 180) / Math.PI }
  inside([x, y]: XY, pad = 0) {
    const r = this.rect
    return x > r.x + pad && x < r.x + r.w - pad && y > r.y + pad && y < r.y + r.h - pad
  }
}

class Sheet {
  readonly doc: jsPDF
  readonly plan: Plan
  readonly GState: typeof import('jspdf').GState
  private readonly images = new Set<string>()
  readonly titles: { title: string; scale: string }[] = []
  imageryMissing = 0

  constructor(doc: jsPDF, plan: Plan, GState: typeof import('jspdf').GState) {
    this.doc = doc
    this.plan = plan
    this.GState = GState
  }
  page(title: string, scale = '') {
    if (this.titles.length) this.doc.addPage([PAGE.w, PAGE.h], 'landscape')
    this.titles.push({ title, scale })
  }
  alpha(v: number) { this.doc.setGState(new this.GState({ opacity: v, 'stroke-opacity': v })) }
  text(s: string, x: number, y: number, size: number, o: { bold?: boolean; color?: string; align?: 'left' | 'center' | 'right'; angle?: number } = {}) {
    this.doc.setFont('helvetica', o.bold ? 'bold' : 'normal').setFontSize(size).setTextColor(o.color ?? '#111111')
    this.doc.text(latin(s), x, y, { align: o.align ?? 'left', angle: o.angle ?? 0 })
  }
  width(s: string, size: number, bold = false) {
    this.doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size)
    return this.doc.getTextWidth(latin(s))
  }
  /** Text on a white plate, readable over imagery. */
  tag(s: string, x: number, y: number, size: number, o: { bold?: boolean; color?: string; fill?: string } = {}) {
    const w = this.width(s, size, o.bold) + 5
    this.doc.setFillColor(o.fill ?? '#ffffff').rect(x - w / 2, y - size * 0.86, w, size * 1.2, 'F')
    this.text(s, x, y, size, { ...o, align: 'center' })
  }
  poly(pts: XY[], style: 'S' | 'F' | 'FD', close = true) {
    const [a, ...rest] = pts
    this.doc.lines(rest.map((p, i) => [p[0] - (i ? rest[i - 1] : a)[0], p[1] - (i ? rest[i - 1] : a)[1]]), a[0], a[1], [1, 1], style, close)
  }
  clip(r: Rect, draw: () => void) {
    this.doc.saveGraphicsState()
    this.doc.rect(r.x, r.y, r.w, r.h, null)
    this.doc.clip()
    this.doc.discardPath()
    draw()
    this.doc.restoreGraphicsState()
  }
  icon(key: string, make: () => HTMLCanvasElement, x: number, y: number, w: number, h: number, angle = 0) {
    const c = this.images.has(key) ? '' : make()
    this.images.add(key)
    // jsPDF rotates about the lower-left corner, so shift that corner to keep the picture centred.
    const a = (angle * Math.PI) / 180
    const bx = x - (Math.cos(a) * w) / 2 + (Math.sin(a) * h) / 2
    const by = y + (Math.sin(a) * w) / 2 + (Math.cos(a) * h) / 2
    this.doc.addImage(c as HTMLCanvasElement, 'PNG', bx, by - h, w, h, key, 'FAST', angle)
  }
  sign(code: string, x: number, y: number, h: number) {
    this.icon(`sign-${code}`, () => signCanvas(code, 220), x, y, h * signAspect(code), h)
  }

  async imagery(v: View) {
    const { rect: r } = v
    const f = DPI / 72
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(r.w * f)
    canvas.height = Math.round(r.h * f)
    const g = canvas.getContext('2d')!
    g.fillStyle = '#d5d8da'
    g.fillRect(0, 0, canvas.width, canvas.height)
    const corners = [v.from(r.x, r.y), v.from(r.x + r.w, r.y), v.from(r.x, r.y + r.h), v.from(r.x + r.w, r.y + r.h)]
    const px = (p: LngLat): XY => {
      const [x, y] = v.to(p)
      return [(x - r.x) * f, (y - r.y) * f]
    }
    const miss = await drawImagery(g, corners, px, v.scale / DPI / FT_PER_M, this.plan.imagery.url, this.plan.imagery.maxzoom)
    this.imageryMissing = Math.max(this.imageryMissing, miss)
    this.doc.addImage(canvas.toDataURL('image/jpeg', 0.84), 'JPEG', r.x, r.y, r.w, r.h, undefined, 'FAST')
  }
}

const path = (v: View, f: Feature<LineString>) => (f.geometry.coordinates as LngLat[]).map(v.to)
const spot = (v: View, f: Feature<Point>) => v.to(f.geometry.coordinates as LngLat)

function drawLayout(s: Sheet, v: View, zoomed: boolean) {
  const { doc, plan } = s
  const { overlay: o, layout } = plan
  for (const f of o.zones.features as Feature<Polygon>[]) {
    const ring = (f.geometry.coordinates[0] as LngLat[]).map(v.to)
    const color = ZONE_COLOR[f.properties!.kind as ZoneKind]
    s.alpha(0.5)
    doc.setFillColor(color)
    s.poly(ring, 'F')
    s.alpha(1)
    doc.setDrawColor(color).setLineWidth(zoomed ? 1.2 : 0.8)
    s.poly(ring, 'S')
  }
  doc.setDrawColor('#7a0016').setLineWidth(0.6)
  if (zoomed) for (const f of o.hatch.features) s.poly(path(v, f), 'S', false)
  if (zoomed) {
    s.alpha(0.75)
    doc.setDrawColor('#ffffff').setLineWidth(0.5)
    for (const f of o.edges.features) {
      doc.setLineDashPattern(f.properties!.kind === 'lane' ? [10 * v.k, 30 * v.k] : [], 0)
      s.poly(path(v, f), 'S', false)
    }
    doc.setLineDashPattern([], 0)
    s.alpha(1)
  }
  for (const f of o.detour.features) {
    doc.setDrawColor('#ffffff').setLineWidth(5)
    s.poly(path(v, f), 'S', false)
    doc.setDrawColor(DETOUR_COLOR).setLineWidth(3)
    if (f.properties!.key === 'opposing') doc.setLineDashPattern([8, 4], 0)
    s.poly(path(v, f), 'S', false)
    doc.setLineDashPattern([], 0)
  }
  doc.setFillColor('#ffd000').setDrawColor('#111111').setLineWidth(0.4)
  for (const f of o.equipmentShapes.features as Feature<Polygon>[]) {
    doc.setFillColor(f.properties!.kind === 'barricade' ? '#d3182f' : f.properties!.kind === 'rumble' ? '#ffffff' : '#ffd000')
    s.poly((f.geometry.coordinates[0] as LngLat[]).map(v.to), 'FD')
  }
  const r = zoomed ? Math.max(1.9, 1.5 * v.k) : 0.9
  doc.setFillColor(DEVICE_COLOR).setDrawColor('#ffffff').setLineWidth(zoomed ? 0.5 : 0.15)
  for (const f of o.devices.features as Feature<Point>[]) {
    const [x, y] = spot(v, f)
    if (v.inside([x, y])) doc.circle(x, y, r, 'FD')
  }

  doc.setDrawColor('#ffffff')
  o.dimLines.features.forEach((f) => {
    doc.setDrawColor('#111111').setLineWidth(1.6)
    s.poly(path(v, f), 'S', false)
    doc.setDrawColor('#ffffff').setLineWidth(0.8)
    s.poly(path(v, f), 'S', false)
  })
  layout.dims.forEach((d) => {
    // On strips a callout may start on one sheet and end on the next, so label the part that shows.
    const at = (d.side === 1 ? layout.edges.roadRight : layout.edges.roadLeft) + d.side * DIM_ROW[d.row]
    const seen: number[] = []
    for (let k = 0; k <= 40; k++) {
      const q = d.s0 + ((d.s1 - d.s0) * k) / 40
      if (v.inside(v.st(q, at), 6)) seen.push(q)
    }
    if (!seen.length) return
    const mid = (seen[0] + seen[seen.length - 1]) / 2
    const [x, y] = v.st(mid, at)
    const size = zoomed ? 7.5 : 6
    const room = Math.abs(v.st(seen[0], at)[0] - v.st(seen[seen.length - 1], at)[0])
    if (!zoomed && room < s.width(d.label, size, true) - 6 && d.row === 0) return
    s.tag(d.label, x, y + size * 0.34, size, { bold: true })
  })

  for (const f of o.equipment.features as Feature<Point>[]) {
    const p = f.properties!
    const [x, y] = spot(v, f)
    if (!v.inside([x, y], 4)) continue
    if (p.kind === 'arrow_board') {
      const h = zoomed ? 15 : 11
      // The board stands across the lane facing traffic, so the picture's top points the way traffic travels.
      const turn = v.north - p.bearing - 90
      s.icon(`arrow-${p.mode}`, () => arrowBoardCanvas(p.mode, 160), x, y, h * 1.9, h, turn)
    } else if (p.kind === 'flagger' || p.kind === 'officer') s.icon(p.kind, () => personCanvas(p.kind, 160), x, y, 15, 15)
  }

  const h = zoomed ? 30 : 25
  for (const f of o.signs.features as Feature<Point>[]) {
    const p = f.properties!
    const [x, y] = spot(v, f)
    if (!v.inside([x, y], 2)) continue
    if (p.group === 'main' && p.mount === 'stand') {
      const out = p.outward as 1 | -1
      const edge = out === 1 ? layout.edges.roadRight + DIM_ROW[1] + 12 : layout.edges.roadLeft - 14
      const a = v.st(p.s, edge)
      const b = v.st(p.s, edge + out * 10)
      const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const base: XY = v.k * Math.abs(edge - p.d) > 8 ? a : [x, y]
      const cx = base[0] + ((b[0] - a[0]) / n) * (h * 0.62 + 4)
      const cy = base[1] + ((b[1] - a[1]) / n) * (h * 0.62 + 4)
      doc.setDrawColor('#ffffff').setLineWidth(1.8).line(x, y, cx, cy)
      doc.setDrawColor('#111111').setLineWidth(0.7).line(x, y, cx, cy)
      doc.setFillColor('#111111').setDrawColor('#ffffff').setLineWidth(0.5).circle(x, y, 1.8, 'FD')
      s.sign(p.code, cx, cy, h)
      const below = cy > y
      s.tag(p.code, cx, below ? cy + h / 2 + 8 : cy - h / 2 - 9, 6.5, { bold: true })
      s.tag(p.station, cx, below ? cy + h / 2 + 15.5 : cy - h / 2 - 1.8, 6)
    } else {
      const sh = p.mount === 'barricade' ? 13 : 17
      s.sign(p.code, x, y, sh)
      if (p.group !== 'main') s.tag(p.code, x, y + sh / 2 + 6.5, 5.5)
    }
  }
}

function drawConflicts(s: Sheet, v: View, callouts: [number, number] | null) {
  const { doc, plan } = s
  const { layout, conflicts, overlay } = plan
  const busy = layout.dims.filter((d) => d.row === 0).reduce((a, d) => a + d.side, 0) >= 0 ? 1 : -1
  const away = -busy as 1 | -1
  const shown = conflicts
    .map((c, i) => ({ c, i, at: v.to(overlay.conflicts.features[i].geometry.coordinates as LngLat) }))
    .filter(({ at }) => v.inside(at, 5)).sort((a, b) => a.at[0] - b.at[0])
  if (callouts) {
    const rowEnd: number[] = []
    const mid = v.st((layout.closed[0] + layout.closed[1]) / 2, 0)
    const outer = v.st((layout.closed[0] + layout.closed[1]) / 2, away * 50)
    const down = outer[1] > mid[1]
    // Keep clear of the scale bar below, or of the strip label and north arrow above.
    const [x0, x1] = down ? [v.rect.x + 6, v.rect.x + v.rect.w - 196] : [v.rect.x + 130, v.rect.x + v.rect.w - 56]
    const edge = down ? v.rect.y + v.rect.h - 8 : v.rect.y + 8
    // Strips overlap a little; each conflict is described only on the strip that owns its station.
    for (const { c, i, at } of shown.filter(({ c }) => c.s >= callouts[0] && c.s <= callouts[1])) {
      const head = `${i + 1}  ${c.name}`
      const sub = `STA ${c.station} | ${c.zone}${plan.notes[c.id] ? ' | see note' : ''}`
      const w = Math.max(s.width(head, 7, true), s.width(sub, 6)) + 10
      const x = Math.max(x0, Math.min(x1 - w, at[0] - w / 2))
      let row = rowEnd.findIndex((end) => end + 5 < x)
      if (row < 0) row = rowEnd.length
      rowEnd[row] = x + w
      const y = down ? edge - 21 - row * 26 : edge + row * 26
      const lx = Math.max(x + 3, Math.min(x + w - 3, at[0]))
      doc.setDrawColor('#ffffff').setLineWidth(1.8).line(at[0], at[1], lx, down ? y : y + 21)
      doc.setDrawColor(SEVERITY_COLOR[c.severity]).setLineWidth(0.8).line(at[0], at[1], lx, down ? y : y + 21)
      doc.setFillColor('#ffffff').rect(x, y, w, 21, 'FD')
      doc.setFillColor(SEVERITY_COLOR[c.severity]).rect(x, y, 3, 21, 'F')
      s.text(head, x + 6, y + 8.5, 7, { bold: true })
      s.text(sub, x + 6, y + 17, 6)
    }
  }
  for (const { c, i, at } of shown) {
    const r = callouts ? 6 : 4.6
    doc.setFillColor(SEVERITY_COLOR[c.severity]).setDrawColor('#ffffff').setLineWidth(0.9).circle(at[0], at[1], r, 'FD')
    s.text(String(i + 1), at[0], at[1] + r * 0.42, r * 1.25, { bold: true, color: '#ffffff', align: 'center' })
  }
}

function furniture(s: Sheet, v: View, label: string) {
  const { doc, plan } = s
  const { rect: r } = v
  doc.setDrawColor('#111111').setLineWidth(0.8).rect(r.x, r.y, r.w, r.h, 'S')
  // North arrow
  const nx = r.x + r.w - 26
  const ny = r.y + 28
  doc.setFillColor('#ffffff').setDrawColor('#111111').setLineWidth(0.8).circle(nx, ny, 20, 'FD')
  const a = (v.north * Math.PI) / 180
  const dir = (t: number, len: number): XY => [nx + Math.cos(a + t) * len, ny - Math.sin(a + t) * len]
  doc.setFillColor('#111111')
  s.poly([dir(0, 11), dir(2.5, 11), dir(Math.PI, 5), dir(-2.5, 11)], 'F')
  const [tx, ty] = dir(0, 15.5)
  s.text('N', tx, ty + 2.6, 7.5, { bold: true, align: 'center' })
  // Scale bar: four half-inch segments
  const seg = 36
  const bx = r.x + r.w - 4 * seg - 30
  const by = r.y + r.h - 20
  doc.setFillColor('#ffffff').rect(bx - 12, by - 13, 4 * seg + 34, 29, 'F')
  for (let i = 0; i < 4; i++) doc.setFillColor(i % 2 ? '#ffffff' : '#111111').setLineWidth(0.6).rect(bx + i * seg, by, seg, 4, 'FD')
  for (const i of [0, 2, 4]) s.text(`${(i * v.scale) / 2}${i === 4 ? ' ft' : ''}`, bx + i * seg, by + 12, 6.5, { align: 'center' })
  s.text(`SCALE 1" = ${v.scale}'`, bx + 2 * seg, by - 4, 7, { bold: true, align: 'center' })
  // Direction of travel and strip label
  s.tag(label, r.x + s.width(label, 9, true) / 2 + 10, r.y + 15, 9, { bold: true })
  const [p, q] = [v.st(0, 0), v.st(40, 0)]
  const sign = q[0] >= p[0] ? 1 : -1
  const ax = r.x + 62
  const ay = r.y + 32
  doc.setFillColor('#111111').rect(r.x + 7.5, ay - 9, 110, 14, 'F')
  s.text(`${plan.direction} TRAFFIC`, ax - 4, ay + 0.8, 7.5, { bold: true, color: '#ffffff', align: 'center' })
  const tip = sign === 1 ? r.x + 112 : r.x + 13
  doc.setFillColor('#ff8a1f')
  s.poly([[tip, ay - 2], [tip - sign * 9, ay - 6.5], [tip - sign * 9, ay + 2.5]], 'F')
}

function legend(s: Sheet, r: Rect) {
  const { doc, plan } = s
  const { layout, conflicts, detours } = plan
  s.text('LEGEND', r.x + 8, r.y + 14, 9, { bold: true })
  const items: { label: string; draw: (x: number, y: number) => void }[] = []
  for (const kind of [...new Set(layout.zones.map((z) => z.kind))])
    items.push({ label: ZONE_NAME[kind], draw: (x, y) => {
      doc.setFillColor(ZONE_COLOR[kind]).setDrawColor('#111111').setLineWidth(0.5).rect(x, y - 7, 20, 9, 'FD')
      if (kind === 'work') for (let k = 0; k < 4; k++) doc.setDrawColor('#7a0016').line(x + k * 5, y + 2, x + k * 5 + 5, y - 7)
    } })
  if (layout.devices.length) items.push({ label: layout.device === 'cone' ? 'Cone' : 'Drum', draw: (x, y) => { doc.setFillColor(DEVICE_COLOR).circle(x + 10, y - 2.5, 3, 'F') } })
  const kinds = new Set(layout.equipment.map((e) => e.kind))
  const mode = layout.equipment.find((e) => e.kind === 'arrow_board')?.mode
  if (mode) items.push({ label: 'Arrow board', draw: (x, y) => s.icon(`arrow-${mode}`, () => arrowBoardCanvas(mode, 160), x + 10, y - 2.5, 20, 10.5) })
  for (const k of ['flagger', 'officer'] as const) if (kinds.has(k)) items.push({ label: k === 'flagger' ? 'Flagger' : 'Traffic control officer', draw: (x, y) => s.icon(k, () => personCanvas(k, 160), x + 10, y - 2.5, 12, 12) })
  if (kinds.has('barricade')) items.push({ label: 'Type III barricade', draw: (x, y) => { doc.setFillColor('#d3182f').rect(x + 1, y - 4, 18, 3, 'F') } })
  if (kinds.has('rumble')) items.push({ label: 'Temporary rumble strips', draw: (x, y) => { doc.setFillColor('#ffffff').setDrawColor('#111111'); for (const k of [4, 9, 14]) doc.rect(x + k, y - 7, 2, 9, 'FD') } })
  items.push({ label: 'Sign and its station', draw: (x, y) => s.sign(layout.signs[0]?.code ?? 'W20-1F', x + 10, y - 2.5, 15) })
  if (detours?.ours || detours?.opposing) items.push({ label: 'Detour (dashed: opposing)', draw: (x, y) => { doc.setDrawColor(DETOUR_COLOR).setLineWidth(3).line(x, y - 2.5, x + 20, y - 2.5) } })
  for (const sev of ['high', 'medium', 'low'] as const)
    if (conflicts.some((c) => c.severity === sev)) items.push({ label: `Conflict: ${SEVERITY_NAME[sev].toLowerCase()}`, draw: (x, y) => { doc.setFillColor(SEVERITY_COLOR[sev]).circle(x + 10, y - 2.5, 4.5, 'F') } })
  const per = Math.floor((r.h - 24) / 17)
  items.forEach((it, i) => {
    const x = r.x + 8 + Math.floor(i / per) * 142
    const y = r.y + 32 + (i % per) * 17
    it.draw(x, y)
    s.text(it.label, x + 27, y, 8)
  })
}

function keyNumbers(s: Sheet, r: Rect) {
  const { layout } = s.plan
  s.text('LAYOUT VALUES', r.x + 8, r.y + 14, 9, { bold: true })
  s.doc.link(r.x + 8, r.y + 18, r.w - 16, 12, { url: layout.index.url })
  s.text(`FDOT Standard Plans FY 2026-27, Index ${layout.index.index}, ${layout.index.sheet}`, r.x + 8, r.y + 27, 8, { bold: true, color: '#0b4f9e' })
  const rows = layout.calcs.filter((c) => !['speed', 'signs', 'devices', '2L', 'DA'].includes(c.id)).slice(0, 9)
  rows.forEach((c, i) => {
    const y = r.y + 42 + i * 15
    s.text(c.label, r.x + 8, y, 7.5)
    s.text(c.value, r.x + 142, y, 8, { bold: true })
    s.text(latin(c.cites[0]?.ref ?? '').slice(0, 62), r.x + 250, y, 6.5, { color: '#444444' })
  })
}

function signSchedule(s: Sheet, r: Rect) {
  const rows = s.plan.takeoff.filter((t) => t.category === 'Signs')
  s.text('SIGN SCHEDULE', r.x + 8, r.y + 14, 9, { bold: true })
  const per = Math.max(1, Math.floor((r.h - 22) / 27))
  rows.forEach((t, i) => {
    const x = r.x + 8 + Math.floor(i / per) * (r.w / 2)
    const y = r.y + 34 + (i % per) * 27
    s.sign(t.code, x + 17, y, Math.min(24, 34 / signAspect(t.code)))
    s.text(`${t.qty} x ${t.code}`, x + 40, y - 2, 8, { bold: true })
    s.text(t.description.length > 32 ? `${t.description.slice(0, 31)}...` : t.description, x + 40, y + 7, 6.2)
  })
}

interface Column { head: string; w: number; bold?: boolean }

/** Full-width tables that flow across sheets. */
class Tables {
  private y = Infinity
  private readonly s: Sheet
  private readonly title: string
  constructor(s: Sheet, title: string) {
    this.s = s
    this.title = title
  }
  private room(h: number) {
    if (this.y + h <= BODY.y + BODY.h) return false
    this.s.page(this.title)
    this.y = BODY.y
    return true
  }
  table(title: string, cols: Column[], rows: { cells: string[]; links?: (string | undefined)[]; mark?: string }[]) {
    const { doc } = this.s
    const size = 8
    const head = () => {
      doc.setFillColor('#15191d').rect(BODY.x, this.y, BODY.w, 15, 'F')
      let x = BODY.x
      for (const c of cols) {
        this.s.text(c.head, x + 6, this.y + 10.5, size, { bold: true, color: '#ffffff' })
        x += c.w * BODY.w
      }
      this.y += 15
    }
    if (this.y !== Infinity) this.y += 10
    this.room(60)
    this.s.text(title, BODY.x, this.y + 10, 11, { bold: true })
    this.y += 16
    head()
    rows.forEach((row, n) => {
      const wrapped = row.cells.map((t, i) => {
        doc.setFont('helvetica', cols[i].bold ? 'bold' : 'normal').setFontSize(size)
        return doc.splitTextToSize(latin(t), cols[i].w * BODY.w - 12) as string[]
      })
      const h = Math.max(...wrapped.map((l) => l.length)) * 10 + 5
      if (this.room(h)) head()
      if (n % 2) doc.setFillColor('#f1f3f4').rect(BODY.x, this.y, BODY.w, h, 'F')
      if (row.mark) doc.setFillColor(row.mark).rect(BODY.x, this.y, 3, h, 'F')
      let x = BODY.x
      wrapped.forEach((lines, i) => {
        const url = row.links?.[i]
        lines.forEach((l, k) => this.s.text(l, x + 6, this.y + 10.5 + k * 10, size, { bold: cols[i].bold, color: url ? '#0b4f9e' : undefined }))
        if (url) doc.link(x + 4, this.y, cols[i].w * BODY.w - 8, h, { url })
        x += cols[i].w * BODY.w
      })
      this.y += h
      doc.setDrawColor('#c9ced2').setLineWidth(0.4).line(BODY.x, this.y, BODY.x + BODY.w, this.y)
    })
  }
}

function titleBlock(s: Sheet, page: number, total: number) {
  const { doc, plan } = s
  const { project: p, layout } = plan
  const y = PAGE.h - M - TITLE_H + 10
  const h = TITLE_H - 10
  const x0 = M
  doc.setDrawColor('#111111').setLineWidth(1.2).rect(x0, y, BODY.w, h, 'S')
  const cells: { w: number; rows: [string, string][] }[] = [
    { w: 0.29, rows: [['PROJECT', p.name || '-'], ['LOCATION', p.location || '-']] },
    { w: 0.17, rows: [['CONTRACTOR', p.contractor || '-'], ['PREPARED BY', p.preparedBy || '-']] },
    { w: 0.13, rows: [['MOT CERTIFICATE #', p.certificate || '-'], ['DATE', p.date || '-']] },
    { w: 0.25, rows: [['FDOT STANDARD PLANS FY 2026-27', `Index ${layout.index.index}, ${layout.index.sheet}`], ['SHEET TITLE', s.titles[page].title]] },
    { w: 0.16, rows: [['SHEET', `${page + 1} of ${total}`], ['SCALE', s.titles[page].scale || 'None']] },
  ]
  const fit = (t: string, w: number, size: number) => {
    let v = latin(t)
    while (v.length > 4 && s.width(v, size, true) > w) v = `${v.slice(0, -4)}...`
    return v
  }
  let x = x0
  cells.forEach((c, i) => {
    const w = c.w * BODY.w
    if (i) doc.setLineWidth(0.6).line(x, y, x, y + h - 14)
    c.rows.forEach(([k, val], n) => {
      const yy = y + 10 + n * 28
      if (n) doc.setLineWidth(0.4).line(x, yy - 9, x + w, yy - 9)
      s.text(k, x + 6, yy, 5.8, { color: '#444444' })
      s.text(fit(val, w - 12, 10), x + 6, yy + 12.5, 10, { bold: true })
    })
    x += w
  })
  doc.setLineWidth(0.6).line(x0, y + h - 14, x0 + BODY.w, y + h - 14)
  s.text(`Planning aid, not a signed plan. Verify driveways, lanes, sight distance and all dimensions in the field before set-up.  Imagery: ${plan.imagery.credit}.  Roads: OpenStreetMap contributors, FDOT RCI.`, x0 + 6, y + h - 4.5, 6.2, { color: '#333333' })
}

export async function planPdf(plan: Plan): Promise<{ blob: Blob; pages: number; imageryMissing: number }> {
  const [{ jsPDF, GState }] = await Promise.all([import('jspdf'), signFontReady()])
  const doc = new jsPDF({ unit: 'pt', format: [PAGE.w, PAGE.h], orientation: 'landscape', compress: true })
  doc.setProperties({ title: latin(plan.project.name || 'MOT plan'), subject: `FDOT Index ${plan.layout.index.index}`, creator: 'MOT Overlay' })
  const s = new Sheet(doc, plan, GState as typeof import('jspdf').GState)
  const { layout, site, projector, detours } = plan
  const { alignment } = site

  // Overview
  const band = 196
  const map: Rect = { ...BODY, h: BODY.h - band - 6 }
  const [f0, f1] = layout.footprint
  const withDetour = [detours?.ours, detours?.opposing].filter((d) => !!d)
  let center: XY
  let heading: XY
  let scale: number
  const spread = (points: XY[], h: XY) => {
    const n = Math.hypot(...h)
    const a = points.map((p) => (p[0] * h[0] + p[1] * h[1]) / n)
    const b = points.map((p) => (p[0] * h[1] - p[1] * h[0]) / n)
    const [a0, a1, b0, b1] = [Math.min(...a), Math.max(...a), Math.min(...b), Math.max(...b)]
    const [m, k] = [(a0 + a1) / 2, (b0 + b1) / 2]
    return { w: a1 - a0, h: b1 - b0, c: [(m * h[0] + k * h[1]) / n, (m * h[1] - k * h[0]) / n] as XY }
  }
  const axis: XY[] = Array.from({ length: 41 }, (_, i) => alignment.offsetXY(projector.workStart + f0 + ((f1 - f0) * i) / 40, 0))
  if (withDetour.length) {
    const box = spread([...axis, ...withDetour.flatMap((d) => d.path.map((p) => alignment.frame.toXY(p)))], [1, 0])
    heading = [1, 0]
    center = box.c
    scale = pickScale(box.w, box.h, { w: map.w - 90, h: map.h - 90 })
  } else {
    heading = [axis[40][0] - axis[0][0], axis[40][1] - axis[0][1]]
    const box = spread(axis, heading)
    center = box.c
    scale = pickScale(box.w, box.h, { w: map.w - 60, h: map.h - 190 })
  }
  const over = new View(plan, map, center, heading, scale)
  s.page('Overview: full footprint and advance signs', `1" = ${scale}'`)
  await s.imagery(over)
  s.clip(map, () => {
    drawLayout(s, over, false)
    drawConflicts(s, over, null)
  })
  furniture(s, over, 'OVERVIEW')
  const by = map.y + map.h + 6
  const boxes: [number, (s: Sheet, r: Rect) => void][] = [[0.26, legend], [0.4, keyNumbers], [0.34, signSchedule]]
  let bx = BODY.x
  for (const [w, draw] of boxes) {
    const r = { x: bx, y: by, w: w * BODY.w, h: band }
    doc.setDrawColor('#111111').setLineWidth(0.8).rect(r.x, r.y, r.w, r.h, 'S')
    draw(s, r)
    bx += r.w
  }

  // Zoomed strips
  const strips = planStrips(layout.closed[0] - 30, layout.closed[1] + 30)
  const sheets = Math.ceil(strips.ranges.length / strips.perSheet)
  for (let i = 0; i < strips.ranges.length; i++) {
    const slot = i % strips.perSheet
    if (slot === 0) s.page(`Work zone: devices and conflicts${sheets > 1 ? `, part ${Math.floor(i / strips.perSheet) + 1} of ${sheets}` : ''}`, `1" = ${strips.scale}'`)
    const h = (BODY.h - (strips.perSheet - 1) * 8) / strips.perSheet
    const rect: Rect = { x: BODY.x, y: BODY.y + slot * (h + 8), w: BODY.w, h }
    const [a, b] = strips.ranges[i]
    const road = (layout.edges.roadLeft + layout.edges.roadRight) / 2
    const [p, q] = [a, b].map((x) => alignment.offsetXY(projector.workStart + x, road))
    const m = alignment.offsetXY(projector.workStart + (a + b) / 2, road)
    // Centre between the chord and the curve so bends stay inside the strip.
    const v = new View(plan, rect, [(p[0] + q[0]) / 4 + m[0] / 2, (p[1] + q[1]) / 4 + m[1] / 2], [q[0] - p[0], q[1] - p[1]], strips.scale)
    await s.imagery(v)
    s.clip(rect, () => {
      drawLayout(s, v, true)
      drawConflicts(s, v, [i ? a : -Infinity, i < strips.ranges.length - 1 ? b : Infinity])
      for (const [edge, on] of [[a, i > 0], [b, i < strips.ranges.length - 1]] as const) {
        if (!on) continue
        const [x1, y1] = v.st(edge, -90)
        const [x2, y2] = v.st(edge, 90)
        doc.setDrawColor('#00e5ff').setLineWidth(1.6).setLineDashPattern([14, 4, 3, 4], 0).line(x1, y1, x2, y2).setLineDashPattern([], 0)
        const inward = v.st((a + b) / 2, 0)[0] > x1 ? 1 : -1
        const label = `MATCH LINE STA ${stationLabel(edge)}`
        s.tag(label, x1 + inward * (s.width(label, 7, true) / 2 + 8), (y1 + y2) / 2 + (rect.h / 2 - 46), 7, { bold: true, fill: '#00e5ff' })
      }
    })
    furniture(s, v, strips.ranges.length > 1 ? `STRIP ${i + 1} OF ${strips.ranges.length}` : 'WORK ZONE')
  }

  // Tables
  const t = new Tables(s, 'Calculations, takeoff and field checks')
  t.table('Calculations and sources', [{ head: 'Item', w: 0.2, bold: true }, { head: 'Value', w: 0.17, bold: true }, { head: 'Basis', w: 0.35 }, { head: 'Source', w: 0.28 }],
    layout.calcs.map((c) => ({ cells: [c.label, c.value, c.basis, c.cites.map((x) => x.ref).join('; ')], links: [undefined, undefined, undefined, c.cites[0]?.url || undefined] })))
  if (plan.conflicts.length)
    t.table('Conflicts to check in the field', [{ head: '#', w: 0.03, bold: true }, { head: 'Feature', w: 0.18, bold: true }, { head: 'Station', w: 0.06 }, { head: 'Zone', w: 0.11 }, { head: 'What to check', w: 0.34 }, { head: 'Field note', w: 0.28 }],
      plan.conflicts.map((c, i) => ({ cells: [String(i + 1), c.name, c.station, c.zone, c.advice, plan.notes[c.id] ?? ''], mark: SEVERITY_COLOR[c.severity] })))
  t.table('Equipment takeoff', [{ head: 'Code', w: 0.1, bold: true }, { head: 'Description', w: 0.27 }, { head: 'Size', w: 0.09 }, { head: 'Qty', w: 0.07, bold: true }, { head: 'Basis', w: 0.23 }, { head: 'Source', w: 0.24 }],
    plan.takeoff.map((r) => ({ cells: [r.code, r.description, r.size, `${r.qty} ${r.unit}`, r.basis, r.cite] })))
  if (layout.notices.length)
    t.table('Notes and cautions', [{ head: 'Note', w: 0.68 }, { head: 'Source', w: 0.32 }],
      layout.notices.map((n) => ({ cells: [n.text, n.cites.map((x) => x.ref).join('; ')], mark: n.level === 'info' ? '#8a949c' : SEVERITY_COLOR[n.level === 'error' ? 'high' : 'medium'] })))

  const total = s.titles.length
  for (let i = 0; i < total; i++) {
    doc.setPage(i + 1)
    titleBlock(s, i, total)
  }
  return { blob: doc.output('blob'), pages: total, imageryMissing: s.imageryMissing }
}
