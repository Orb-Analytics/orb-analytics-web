import {
  bufferLength, CITE, deviceSpacing, HALF, idx, input, MIN_BUFFER, mutcd, signSpacing, taperLength, THIRD,
  type Citation, type DeviceType,
} from './tables'
import type {
  Calc, Device, Dim, Equipment, IndexRef, Knot, Layout, Notice, PlacedSign, SiteConfig, Zone, ZoneKind,
} from './types'

const DOWNSTREAM_SPACING = 20
const ft = (n: number) => `${Math.round(n * 10) / 10} ft`

const INDEX = {
  613: (sheet: number, detail: string): IndexRef => ({
    index: '102-613', sheet: `Sheet ${sheet} of 5`, title: 'Multilane Roadway, Lane Closures', detail, url: idx('613', sheet, '').url,
  }),
  603: { index: '102-603', sheet: 'Sheet 1 of 2', title: 'Two-Lane, Two-Way, Work Within the Travel Way', detail: 'Flagging operation', url: idx('603', 1, '').url } as IndexRef,
  625: { index: '102-625', sheet: 'Sheet 1 of 1', title: 'Temporary Roadway Closure', detail: 'Daytime closure of 5 minutes or less', url: idx('625', 1, '').url } as IndexRef,
  600: { index: '102-600', sheet: 'Sheets 1, 2, 4 and 6', title: 'General Information for Traffic Control Through Work Zones', detail: 'Full closure with detour (project-specific plan)', url: idx('600', 1, '').url } as IndexRef,
}

export function closureOptions(c: SiteConfig): Record<SiteConfig['closure'], string | null> {
  const twoLane = c.lanes === 1 && c.median === 'undivided'
  const multilane = c.lanes >= 2
  const needMulti = multilane ? null : 'Needs at least 2 through lanes in this direction'
  return {
    outside: needMulti,
    inside: needMulti,
    lane_shift: needMulti,
    flagging: twoLane ? null : 'Index 102-603 applies only to two-lane, two-way roads',
    full: null,
  }
}

export const defaultClosure = (c: SiteConfig): SiteConfig['closure'] =>
  c.lanes === 1 && c.median === 'undivided' ? 'flagging' : c.lanes >= 2 ? 'outside' : 'full'

/** Cross-section offsets from the mapped centerline, feet to the driver's right. */
export function crossSection(c: SiteConfig) {
  const n = c.lanes * c.laneWidth
  const opp = c.opposingLanes * c.laneWidth
  const gap = c.median === 'divided' ? c.medianWidth : c.median === 'twltl' ? c.laneWidth : 0
  const left = c.centerline && c.median !== 'oneway' ? gap / 2 : -n / 2
  const roadLeft = c.median === 'oneway' ? left : left - gap - opp
  const k = c.lateralNudge
  return { left: left + k, right: left + n + k, roadLeft: roadLeft + k, roadRight: left + n + k }
}

export function resolveDevice(c: SiteConfig): DeviceType {
  return c.device === 'auto' ? (c.duration === 'multi' ? 'drum' : 'cone') : c.device
}

class Builder {
  zones: Zone[] = []
  signs: PlacedSign[] = []
  devices: Device[] = []
  equipment: Equipment[] = []
  dims: Dim[] = []
  calcs: Calc[] = []
  notices: Notice[] = []

  calc(id: string, label: string, value: string, basis: string, ...cites: Citation[]) {
    this.calcs.push({ id, label, value, basis, cites })
  }
  note(level: Notice['level'], text: string, ...cites: Citation[]) {
    this.notices.push({ level, text, cites })
  }
  zone(kind: ZoneKind, label: string, left: Knot[], right: Knot[]) {
    this.zones.push({ id: `${kind}-${this.zones.length}`, kind, label, s0: left[0].s, s1: left[left.length - 1].s, left, right })
  }
  /**
   * Channelizing devices at the maximum allowed spacing along a line, closing with one at the far end.
   * The first point is skipped when the previous run already placed a device there.
   */
  run(zone: ZoneKind, from: Knot, to: Knot, spacing: number) {
    const len = to.s - from.s
    if (len <= 0) return
    const n = Math.ceil(len / spacing - 1e-9)
    for (let i = 0; i <= n; i++) {
      const s = i === n ? to.s : from.s + i * spacing
      const d = from.d + ((to.d - from.d) * (s - from.s)) / len
      if (this.devices.some((x) => Math.abs(x.s - s) < 0.5 && Math.abs(x.d - d) < 0.5)) continue
      this.devices.push({ s, d, zone })
    }
  }
  dim(s0: number, s1: number, label: string, row = 0, side: 1 | -1 = 1) {
    this.dims.push({ s0, s1, label, row, side })
  }
}

/** Stations where the detour leaves the road, for each direction of travel. */
export interface DetourPoints { ours?: number; opposing?: number }

export function computeLayout(c: SiteConfig, workLength: number, detour: DetourPoints = {}): Layout {
  const b = new Builder()
  const speed = c.workZoneSpeed ?? c.postedSpeed
  const device = resolveDevice(c)
  const edges = crossSection(c)
  const ctx = { c, b, speed, device, edges, W: workLength, X: signSpacing(speed, c.limitedAccess).value }

  const blocked = closureOptions(c)[c.closure]
  if (blocked) {
    b.note('error', `${blocked}. Pick another closure type or correct the lane count.`)
    return finish(ctx, INDEX[600], false)
  }

  commonNotes(ctx)
  if (c.closure === 'flagging') return flagging(ctx)
  if (c.closure === 'lane_shift') return laneShift(ctx)
  if (c.closure === 'full') return c.briefStoppage ? briefStoppage(ctx) : fullClosure(ctx, detour)
  return laneClosure(ctx)
}

interface Ctx {
  c: SiteConfig
  b: Builder
  speed: number
  device: DeviceType
  edges: ReturnType<typeof crossSection>
  W: number
  X: number
}

function finish({ b, device, edges, W }: Ctx, index: IndexRef, valid = true): Layout {
  const all = [0, W, ...b.zones.flatMap((z) => [z.s0, z.s1]), ...b.signs.map((s) => s.s), ...b.equipment.map((e) => e.s)]
  const closed = [0, W, ...b.zones.flatMap((z) => [z.s0, z.s1])]
  b.signs.sort((p, q) => p.s - q.s)
  return {
    valid, index, device, edges,
    zones: b.zones, signs: b.signs, devices: b.devices, equipment: b.equipment, dims: b.dims, calcs: b.calcs,
    notices: b.notices.sort((p, q) => LEVEL[p.level] - LEVEL[q.level]),
    footprint: [Math.min(...all), Math.max(...all)],
    closed: [Math.min(...closed), Math.max(...closed)],
  }
}
const LEVEL = { error: 0, warn: 1, info: 2 }

/** Lateral offset of a sign panel's centre beyond the travel lane edge (Index 102-600 Sheet 5). */
function signOffset(c: SiteConfig, shoulder: number) {
  const halfPanel = 2
  return c.curb ? shoulder + 2 + 2 + halfPanel : shoulder + 6 + halfPanel
}

function placeSign(ctx: Ctx, code: string, s: number, cite: Citation, facing: 1 | -1 = 1) {
  const { c, b, edges } = ctx
  const right = signOffset(c, c.shoulderRight)
  const medianRoom = c.median === 'divided' ? Math.min(signOffset(c, c.shoulderLeft), c.medianWidth / 2) : signOffset(c, c.shoulderLeft)
  const dual = c.median === 'divided' || c.median === 'oneway'
  const positions: { side: 'right' | 'left'; d: number }[] =
    facing === 1 ? [{ side: 'right', d: edges.right + right }] : [{ side: 'left', d: edges.roadLeft - right }]
  if (dual) {
    if (facing === 1) positions.push({ side: 'left', d: edges.left - medianRoom })
    else positions.push({ side: 'right', d: edges.roadLeft + c.opposingLanes * c.laneWidth + medianRoom })
  }
  for (const p of positions) {
    b.signs.push({ id: `${code}@${Math.round(s)}${p.side[0]}${facing}`, code, s, d: p.d, side: p.side, facing, mount: 'stand', cite })
  }
}

/** Places a series marching away from `from`; codes are ordered nearest to farthest. */
function series(ctx: Ctx, codes: { code: string; cite: Citation }[], from: number, dir: 1 | -1, facing: 1 | -1) {
  const { b, X } = ctx
  codes.forEach(({ code, cite }, i) => {
    const s = from + dir * X * (i + 1)
    placeSign(ctx, code, s, cite, facing)
    const prev = from + dir * X * i
    b.dim(Math.min(s, prev), Math.max(s, prev), `X = ${X} ft`, 1, facing)
  })
}

const roadWork = (c: SiteConfig) => (c.utilityWorkSign ? 'W21-7' : 'W20-1F')

function commonNotes(ctx: Ctx) {
  const { c, b, speed, device } = ctx
  const sx = signSpacing(speed, c.limitedAccess)
  b.calc('speed', 'Work zone speed', `${speed} mph`,
    c.workZoneSpeed == null ? 'Posted speed kept through the work zone' : `Posted ${c.postedSpeed} mph, reduced for the work zone`,
    c.workZoneSpeed == null ? input('Site input') : idx('600', 3, 'Speed Reduction Signing'))
  if (c.workZoneSpeed != null && c.postedSpeed - c.workZoneSpeed > 10)
    b.note('warn', 'Speed reductions greater than 10 mph must step down in 10 mph increments of X, and must be called for in the plans.', idx('600', 3, 'Speed Reduction Signing Note 4'))
  b.calc('X', 'Advance sign spacing, X', ft(sx.value), sx.row, CITE.table3)

  if (device === 'cone' && c.duration === 'multi')
    b.note('warn', 'Cones may only be used while the work zone is active and workers are present. Use drums for multi-day set-ups left in place.', CITE.cones)
  if (device === 'cone' && c.night) b.note('info', 'Cones need Department-approved reflective collars at night.', CITE.cones)
  if (c.utilityWorkSign) b.note('info', 'UTILITY WORK AHEAD (W21-7) replaces ROAD WORK AHEAD for utility operations.', idx('600', 4, 'Utility Work Ahead Sign'))
  if (c.duration === 'multi') b.note('info', 'Work over one day: all signs must be post mounted, except barricade-mounted closure signs.', CITE.signSupports)
  if (c.bikeLane && c.closure !== 'inside' && c.closure !== 'full')
    b.note('warn', 'The shoulder on this side is a designated bike lane and this set-up closes it. Confirm the bicycle treatment with the Engineer.', idx('661', 1, 'Bicycle Facility Closures'))
  if (c.limitedAccess && speed <= 55) b.note('info', 'On limited access roads at 55 mph or less, X may be reduced with the Engineer’s approval.', CITE.table3)
}

function bufferFor(ctx: Ctx): number {
  const { c, b, speed } = ctx
  const table = bufferLength(speed)
  if (c.bufferOverride != null && c.bufferOverride < table) {
    const B = Math.max(MIN_BUFFER, c.bufferOverride)
    b.calc('B', 'Buffer length, B', ft(B), `Shortened from ${table} ft for geometric constraints; never under ${MIN_BUFFER} ft`, CITE.table4)
    b.note('warn', `Buffer reduced to ${B} ft from the ${table} ft minimum. This is allowed only where geometry prevents the full length.`, idx('600', 1, 'Table 4 Note'))
    return B
  }
  b.calc('B', 'Buffer length, B', ft(table), `Table value at ${speed} mph`, CITE.table4)
  return table
}

function spacingFor(ctx: Ctx) {
  const { b, speed, device } = ctx
  const sp = deviceSpacing(speed, device)
  const name = device === 'cone' ? 'Cone' : 'Drum'
  b.calc('spacing', `${name} spacing`, `${sp.taper} ft taper / ${sp.tangent} ft tangent`, `Maximum at ${speed <= 45 ? '≤ 45' : '≥ 50'} mph`, CITE.table1)
  return sp
}

function deviceTotals(ctx: Ctx) {
  const { b, device } = ctx
  const by = new Map<ZoneKind, number>()
  b.devices.forEach((d) => by.set(d.zone, (by.get(d.zone) ?? 0) + 1))
  const parts = [...by].map(([k, n]) => `${ZONE_NAME[k].toLowerCase()} ${n}`)
  b.calc('devices', device === 'cone' ? 'Cones' : 'Drums', `${b.devices.length}`, `Counted from placed devices: ${parts.join(', ')}`, CITE.table1)
}

export const ZONE_NAME: Record<ZoneKind, string> = {
  shoulder_taper: 'Shoulder taper', merge_taper: 'Merging taper', shift_taper: 'Shifting taper', flagging_taper: 'Flagging taper',
  tangent: 'Tangent', buffer: 'Buffer space', work: 'Work area', downstream_taper: 'Downstream taper',
}

/** Where a taper has opened enough width for an arrow board trailer behind the devices. */
function arrowBoardSpot(shoulder: number, laneWidth: number, L: number) {
  const need = 10
  return shoulder >= need ? 0 : Math.min(L, (L * (need - shoulder)) / laneWidth)
}

/** Index 102-613 Sheets 1 to 3, mirrored for the inside lane per General Note 6. */
function laneClosure(ctx: Ctx): Layout {
  const { c, b, speed, edges, W, X } = ctx
  const k = c.lanesClosed
  const sheet = Math.min(3, k)
  const out = c.closure === 'outside'
  const RL = out ? 'R' : 'L'
  const w = c.laneWidth
  const index = INDEX[613](sheet, `${['Single', 'Double', 'Triple'][sheet - 1]} lane closure, ${out ? 'outside' : 'inside (inverted per Note 6)'}`)
  if (k >= c.lanes) {
    b.note('error', `Closing ${k} of ${c.lanes} lanes leaves no open lane. Keep at least one lane open or choose a full closure.`)
    return finish(ctx, index, false)
  }
  const cite = (detail: string) => idx('613', sheet, detail)
  /** Offset measured inward from the closed side's lane edge; negative runs onto the shoulder. */
  const at = (x: number) => (out ? edges.right - x : edges.left + x)
  const strip = (kind: ZoneKind, label: string, inner: Knot[], outerX: number) => {
    const outer = inner.map(({ s }) => ({ s, d: at(outerX) }))
    if (out) b.zone(kind, label, inner, outer)
    else b.zone(kind, label, outer, inner)
  }

  const shortCall = c.duration === 'short' && c.postedSpeed <= 45 && k === 1
  const omit = shortCall && c.omitArrowAndBuffer
  const taper = taperLength(speed, w)
  const L = taper.value
  b.calc('L', 'Merging taper, L', ft(L), taper.formula, CITE.table2)
  let B = 0
  if (omit) b.calc('B', 'Buffer length, B', 'Omitted', '≤ 60 minutes and posted ≤ 45 mph', cite('General Note 5'))
  else B = bufferFor(ctx)
  const sp = spacingFor(ctx)

  const starts: number[] = []
  let s = -B - L
  for (let i = k; i >= 1; i--) {
    starts[i] = s
    s -= 3 * L
  }
  const T0 = starts[1]

  const shoulder = out ? c.shoulderRight : c.shoulderLeft
  const shoulderTaper = shoulder >= 4 ? THIRD(L) : 0
  if (shoulderTaper) {
    b.calc('L3', 'Shoulder taper, L/3', ft(shoulderTaper), `${ft(L)} / 3, paved shoulder ${ft(shoulder)}`, cite('L/3 dimension'))
    strip('shoulder_taper', 'Shoulder taper', [{ s: T0 - shoulderTaper, d: at(-shoulder) }, { s: T0, d: at(0) }], -shoulder)
    b.run('shoulder_taper', { s: T0 - shoulderTaper, d: at(-shoulder) }, { s: T0, d: at(0) }, sp.taper)
    b.dim(T0 - shoulderTaper, T0, `L/3 = ${shoulderTaper} ft`, 0, out ? 1 : -1)
  } else {
    b.calc('L3', 'Shoulder taper, L/3', 'Omitted', `Paved shoulder ${ft(shoulder)} is under 4 ft`, cite('General Note 4'))
  }

  const side: 1 | -1 = out ? 1 : -1
  for (let i = 1; i <= k; i++) {
    const a = { s: starts[i], d: at((i - 1) * w) }
    const z = { s: starts[i] + L, d: at(i * w) }
    strip('merge_taper', k > 1 ? `Merging taper ${i}` : 'Merging taper', [a, z], 0)
    b.run('merge_taper', a, z, sp.taper)
    b.dim(a.s, z.s, `L = ${L} ft`, 0, side)
    if (i < k) {
      strip('tangent', 'Tangent, 2L', [z, { s: starts[i + 1], d: z.d }], 0)
      b.run('tangent', z, { s: starts[i + 1], d: z.d }, sp.tangent)
      b.dim(z.s, starts[i + 1], `2L = ${2 * L} ft`, 0, side)
    }
  }
  if (k > 1) b.calc('2L', 'Tangent between tapers, 2L', ft(2 * L), `2 × ${ft(L)}`, cite('L + L dimensions'))
  const face = at(k * w)
  if (B > 0) {
    strip('buffer', 'Buffer space', [{ s: -B, d: face }, { s: 0, d: face }], 0)
    b.run('buffer', { s: -B, d: face }, { s: 0, d: face }, sp.tangent)
    b.dim(-B, 0, `B = ${B} ft`, 0, side)
  }
  strip('work', 'Work area', [{ s: 0, d: face }, { s: W, d: face }], 0)
  b.run('work', { s: 0, d: face }, { s: W, d: face }, sp.tangent)
  b.dim(0, W, `WORK = ${Math.round(W)} ft`, 0, side)
  b.calc('W', 'Work area length', ft(W), 'Measured along the road alignment on the map', input('Site input'))

  if (c.downstreamTaper > 0) {
    const D = Math.max(50, Math.min(100, c.downstreamTaper))
    strip('downstream_taper', 'Downstream taper', [{ s: W, d: face }, { s: W + D, d: at(0) }], 0)
    b.run('downstream_taper', { s: W, d: face }, { s: W + D, d: at(0) }, DOWNSTREAM_SPACING)
    b.dim(W, W + D, `DT = ${D} ft`, 0, side)
    b.calc('DT', 'Downstream taper', ft(D), `50 to 100 ft with devices about ${DOWNSTREAM_SPACING} ft apart. Optional: Index 102-613 does not draw one`, mutcd('Table 6B-3 and Sec. 6B.08 ¶12'))
  } else {
    b.calc('DT', 'Downstream taper', 'Not used', 'Optional; Index 102-613 does not draw one', mutcd('Sec. 6B.08 ¶11'))
  }

  if (omit) b.calc('AB', 'Arrow boards', '0', 'Omitted: ≤ 60 minutes and posted ≤ 45 mph', cite('General Note 5'))
  else {
    for (let i = 1; i <= k; i++) {
      const into = i === 1 ? arrowBoardSpot(shoulder, w, L) : 20
      const width = i === 1 ? shoulder + (w * into) / L : shoulder + (i - 1) * w
      b.equipment.push({
        id: `ab${i}`, kind: 'arrow_board', label: 'Arrow board, merge mode', s: starts[i] + into + 8,
        d: at(-shoulder + Math.min(width, 10) / 2), facing: 1, mode: out ? 'left' : 'right', cite: cite('Arrow Board Mode: Merge'),
      })
    }
    b.calc('AB', 'Arrow boards', `${k}`, k > 1 ? 'One per merging taper' : 'One at the merging taper, merge mode', cite('Arrow Board Mode: Merge'), CITE.arrowBoards)
    if (shoulder < 10) b.note('info', 'The shoulder is too narrow for the arrow board trailer, so it is drawn inside the taper where about 10 ft has opened behind the devices.', mutcd('Sec. 6L.06 ¶04'))
    if (c.night) b.note('info', 'Dim arrow board flashers at night.', CITE.arrowBoards)
  }

  const dayOrLess = c.duration !== 'multi'
  const drop = dayOrLess && !c.keepOptionalSigns
  const codes: { code: string; cite: Citation }[] = [
    { code: `W4-2${RL}`, cite: cite('W4-2') },
    { code: k > 1 ? `W20-5a${RL}` : `W20-5${RL}`, cite: cite(k > 1 ? 'W20-5a' : 'W20-5') },
  ]
  if (!drop && !c.limitedAccess) codes.push({ code: `W21-5a${RL}`, cite: cite('W21-5a, General Notes 3 & 5') })
  if (!drop) codes.push({ code: 'TTC-011A-25', cite: cite('TTC-011A-25, General Note 5') })
  codes.push({ code: roadWork(c), cite: cite('W20-1F') })
  series(ctx, codes, T0, -1, 1)
  for (let i = 2; i <= k; i++) placeSign(ctx, `W4-2${RL}`, starts[i] - L, cite('W4-2 in tangent'))
  if (!drop) {
    placeSign(ctx, 'G20-2', W + X, cite('G20-2, General Note 5'))
    b.dim(W, W + X, `X = ${X} ft`, 1, 1)
  }
  signCalc(ctx, drop, 'TTC-011A-25, W21-5a and G20-2', cite('General Note 5'))
  if (!drop && !shoulderTaper && !c.limitedAccess)
    b.note('info', 'The paved shoulder is under 4 ft, so its taper is omitted, but the index does not say to drop W21-5a. Ask the Engineer whether to keep it.', cite('General Notes 4 & 5'))
  if (c.median === 'undivided' || c.median === 'twltl') b.note('info', 'Undivided road: median signs are omitted.', cite('General Note 2'))

  if (c.duration === 'multi') {
    if (c.days > 3) b.note('warn', 'In place over 3 days: 6 in white temporary pavement markings are required along the taper, starting 100 ft ahead of it.', cite('General Note 7'))
    if (c.days >= 5 && c.postedSpeed >= 55 && c.median === 'divided')
      b.note('warn', 'Closures of 5 or more days on multilane divided roads posted at 55 mph or higher need the Motorist Awareness System (PCMS, regulatory sign, radar display). It is not drawn or counted here.', idx('613', 5, 'Motorist Awareness System Note 1'))
  }
  if (!out && c.median === 'twltl')
    b.note('warn', 'If work reaches the two-way left-turn lane, use Index 102-628 instead of this layout.', idx('628', 1, 'General Note 1'))
  if (!out && c.median === 'undivided')
    b.note('warn', 'This inside lane closure runs beside opposing traffic with no median. Confirm lateral clearance to the opposing lane.', cite('General Note 6'))
  if (c.postedSpeed >= 55 && W + B + L > 3 * 5280) b.note('error', 'Lane closures may not exceed 3 miles including taper, buffer and work area.', idx('600', 3, 'Length of Lane Closures'))
  deviceTotals(ctx)
  return finish(ctx, index)
}

function signCalc({ c, b }: Ctx, dropped: boolean, names: string, cite: Citation) {
  const dual = c.median === 'divided' || c.median === 'oneway'
  b.calc('signs', 'Main road signs', `${b.signs.length}`,
    `${dual ? 'Both sides of the roadway' : 'Right side only'}${dropped ? `; ${names} omitted at ≤ 24 hours` : c.duration === 'multi' ? '; all signs required over 24 hours' : '; optional signs kept'}`, cite)
}

/** Index 102-613 Sheet 4: right lane merged out, then remaining lanes shifted right around work in the inside lane. */
function laneShift(ctx: Ctx): Layout {
  const { c, b, speed, edges, W, X } = ctx
  const w = c.laneWidth
  const index = INDEX[613](4, 'Lane closure with lane shift, work in the inside lane')
  const cite = (d: string) => idx('613', 4, d)
  const taper = taperLength(speed, w)
  const L = taper.value
  b.calc('L', 'Merging and shifting tapers, L', ft(L), taper.formula, CITE.table2, cite('L dimensions'))
  const B = bufferFor(ctx)
  const sp = spacingFor(ctx)
  const half = HALF(L)
  const shift0 = -B - L
  const T0 = shift0 - 3 * L
  b.calc('2L', 'Tangent before shift, 2L', ft(2 * L), `2 × ${ft(L)}`, cite('2L dimension'))
  b.calc('L2', 'Return shift, L/2', ft(half), `${ft(L)} / 2`, cite('L/2 dimension'))
  const T = B + W
  b.calc('T', 'Tangent distance, T', ft(T), `B + work area = ${ft(B)} + ${ft(W)}`, cite('T dimension'))
  b.calc('W', 'Work area length', ft(W), 'Measured along the road alignment on the map', input('Site input'))

  const R = edges.right
  const Lf = edges.left
  if (c.shoulderRight >= 4) {
    const t = THIRD(L)
    b.zone('shoulder_taper', 'Right shoulder taper', [{ s: T0 - t, d: R + c.shoulderRight }, { s: T0, d: R }], [{ s: T0 - t, d: R + c.shoulderRight }, { s: T0, d: R + c.shoulderRight }])
    b.run('shoulder_taper', { s: T0 - t, d: R + c.shoulderRight }, { s: T0, d: R }, sp.taper)
    b.dim(T0 - t, T0, `L/3 = ${t} ft`)
  }
  b.zone('merge_taper', 'Merging taper', [{ s: T0, d: R }, { s: T0 + L, d: R - w }], [{ s: T0, d: R }, { s: T0 + L, d: R }])
  b.run('merge_taper', { s: T0, d: R }, { s: T0 + L, d: R - w }, sp.taper)
  b.dim(T0, T0 + L, `L = ${L} ft`)
  b.zone('tangent', 'Tangent, 2L', [{ s: T0 + L, d: R - w }, { s: shift0, d: R - w }], [{ s: T0 + L, d: R }, { s: shift0, d: R }])
  b.run('tangent', { s: T0 + L, d: R - w }, { s: shift0, d: R - w }, sp.tangent)
  b.dim(T0 + L, shift0, `2L = ${2 * L} ft`)
  b.zone('shift_taper', 'Shift, right side', [{ s: shift0, d: R - w }, { s: -B, d: R }], [{ s: shift0, d: R }, { s: -B, d: R }])
  b.run('shift_taper', { s: shift0, d: R - w }, { s: -B, d: R }, sp.taper)

  if (c.shoulderLeft >= 4) {
    const t = THIRD(L)
    b.zone('shoulder_taper', 'Left shoulder taper', [{ s: shift0 - t, d: Lf - c.shoulderLeft }, { s: shift0, d: Lf - c.shoulderLeft }], [{ s: shift0 - t, d: Lf - c.shoulderLeft }, { s: shift0, d: Lf }])
    b.run('shoulder_taper', { s: shift0 - t, d: Lf - c.shoulderLeft }, { s: shift0, d: Lf }, sp.taper)
  }
  b.zone('shift_taper', 'Shift, left side', [{ s: shift0, d: Lf }, { s: -B, d: Lf }], [{ s: shift0, d: Lf }, { s: -B, d: Lf + w }])
  b.run('shift_taper', { s: shift0, d: Lf }, { s: -B, d: Lf + w }, sp.taper)
  b.dim(shift0, -B, `L = ${L} ft`)
  b.zone('buffer', 'Buffer space', [{ s: -B, d: Lf }, { s: 0, d: Lf }], [{ s: -B, d: Lf + w }, { s: 0, d: Lf + w }])
  b.run('buffer', { s: -B, d: Lf + w }, { s: 0, d: Lf + w }, sp.tangent)
  b.dim(-B, 0, `B = ${B} ft`)
  b.zone('work', 'Work area', [{ s: 0, d: Lf }, { s: W, d: Lf }], [{ s: 0, d: Lf + w }, { s: W, d: Lf + w }])
  b.run('work', { s: 0, d: Lf + w }, { s: W, d: Lf + w }, sp.tangent)
  b.dim(0, W, `WORK = ${Math.round(W)} ft`)
  b.zone('downstream_taper', 'Return shift, L/2', [{ s: W, d: Lf }, { s: W + half, d: Lf }], [{ s: W, d: Lf + w }, { s: W + half, d: Lf }])
  b.run('downstream_taper', { s: W, d: Lf + w }, { s: W + half, d: Lf }, sp.taper)
  b.dim(W, W + half, `L/2 = ${half} ft`)

  const into = arrowBoardSpot(c.shoulderRight, w, L)
  b.equipment.push({ id: 'ab1', kind: 'arrow_board', label: 'Arrow board, merge mode', s: T0 + into + 8, d: R + c.shoulderRight - Math.min(10, c.shoulderRight + (w * into) / L) / 2, facing: 1, mode: 'left', cite: cite('Arrow Board Mode: Merge') })
  b.calc('AB', 'Arrow boards', '1', 'One at the merging taper', cite('Arrow Board Mode: Merge'), CITE.arrowBoards)

  const drop = c.duration !== 'multi' && !c.keepOptionalSigns
  const codes = [{ code: 'W4-2R', cite: cite('W4-2') }, { code: 'W20-5R', cite: cite('W20-5') }]
  if (!drop && !c.limitedAccess) codes.push({ code: 'W21-5aR', cite: cite('W21-5a, General Notes 3 & 5') })
  if (!drop) codes.push({ code: 'TTC-011A-25', cite: cite('TTC-011A-25, General Note 5') })
  codes.push({ code: roadWork(c), cite: cite('W20-1F') })
  series(ctx, codes, T0, -1, 1)
  if (T < 600) placeSign(ctx, 'W24-1aR', shift0 - X, cite('Note, T < 600 ft'))
  else {
    placeSign(ctx, 'W1-4bR', shift0 - X, cite('W1-4B'))
    placeSign(ctx, 'W1-4bL', W - X, cite('W1-4B'))
  }
  b.note('info', T < 600 ? 'T is under 600 ft: one Double Reverse Curve sign pair replaces both Reverse Curve pairs.' : 'T is 600 ft or more: Reverse Curve signs are used at both shifts.', cite('Note'))
  if (!drop) {
    placeSign(ctx, 'G20-2', W + half + X, cite('G20-2, General Note 5'))
    b.dim(W + half, W + half + X, `X = ${X} ft`, 1)
  }
  b.note('warn', 'Traffic is shifted onto the existing right lane line; solid white pavement markings are needed through the shift.', cite('6" White'))
  if (c.lanes === 2) b.note('info', 'The index draws this layout with three lanes. With two lanes, one lane stays open.', cite('Lane Closure with Lane Shift'))
  signCalc(ctx, drop, 'TTC-011A-25, W21-5a and G20-2', cite('General Note 5'))
  deviceTotals(ctx)
  return finish(ctx, index)
}

/** Index 102-603 Sheet 1. */
function flagging(ctx: Ctx): Layout {
  const { c, b, edges, W, X } = ctx
  const cite = (d: string) => idx('603', 1, d)
  const F = Math.max(50, Math.min(100, c.flaggingTaper))
  const S = 50
  const R = edges.right
  const CL = edges.left
  const B = bufferFor(ctx)
  const sp = spacingFor(ctx)
  b.calc('F', 'Flagging taper', ft(F), `50 to 100 ft, devices about ${DOWNSTREAM_SPACING} ft apart`, cite("50'-100' dimension"), mutcd('Sec. 6B.08 ¶14'))
  const T0 = -B - F
  const shoulder = c.shoulderRight >= 4
  if (shoulder) {
    b.zone('shoulder_taper', 'Shoulder taper', [{ s: T0 - S, d: R + c.shoulderRight }, { s: T0, d: R }], [{ s: T0 - S, d: R + c.shoulderRight }, { s: T0, d: R + c.shoulderRight }])
    b.run('shoulder_taper', { s: T0 - S, d: R + c.shoulderRight }, { s: T0, d: R }, 25)
    b.dim(T0 - S, T0, `${S} ft`)
    b.calc('S', 'Shoulder taper', ft(S), '25 to 50 ft', cite("25'-50' dimension"))
  } else b.calc('S', 'Shoulder taper', 'Omitted', `Paved shoulder ${ft(c.shoulderRight)} is under 4 ft`, CITE.shoulder4ft)
  b.zone('flagging_taper', 'Flagging taper', [{ s: T0, d: R }, { s: -B, d: CL }], [{ s: T0, d: R }, { s: -B, d: R }])
  b.run('flagging_taper', { s: T0, d: R }, { s: -B, d: CL }, DOWNSTREAM_SPACING)
  b.dim(T0, -B, `FT = ${F} ft`)
  b.zone('buffer', 'Buffer space', [{ s: -B, d: CL }, { s: 0, d: CL }], [{ s: -B, d: R }, { s: 0, d: R }])
  b.run('buffer', { s: -B, d: CL }, { s: 0, d: CL }, sp.tangent)
  b.dim(-B, 0, `B = ${B} ft`)
  b.zone('work', 'Work area', [{ s: 0, d: CL }, { s: W, d: CL }], [{ s: 0, d: R }, { s: W, d: R }])
  b.run('work', { s: 0, d: CL }, { s: W, d: CL }, sp.tangent)
  b.dim(0, W, `WORK = ${Math.round(W)} ft`)
  b.calc('W', 'Work area length', ft(W), 'Measured along the road alignment on the map', input('Site input'))
  b.zone('downstream_taper', 'Downstream taper', [{ s: W, d: CL }, { s: W + F, d: R }], [{ s: W, d: R }, { s: W + F, d: R }])
  b.run('downstream_taper', { s: W, d: CL }, { s: W + F, d: R }, DOWNSTREAM_SPACING)
  b.dim(W, W + F, `DT = ${F} ft`)
  b.calc('DT', 'Downstream taper', ft(F), `50 to 100 ft, devices about ${DOWNSTREAM_SPACING} ft apart`, cite("50'-100' dimension"))

  const farFlagger = W + F + 250
  b.equipment.push(
    { id: 'fl1', kind: 'flagger', label: 'Flagger 1', s: T0, d: R + Math.max(3, c.shoulderRight / 2), facing: 1, cite: cite('Flagger symbol') },
    { id: 'fl2', kind: 'flagger', label: 'Flagger 2', s: farFlagger, d: edges.roadLeft - 3, facing: -1, cite: cite("250' dimension") },
  )
  b.dim(W + F, farFlagger, '250 ft', 0, -1)
  b.calc('FL', 'Flagger stations', '2', 'One per approach; far flagger 250 ft beyond the downstream taper', cite("250' dimension"))
  b.note('info', 'Flaggers must see each other or have direct communication at all times.', cite('Note 5'))
  b.note('info', c.night ? 'Night work: flaggers wear ANSI/ISEA Class 3 apparel and both flagger stations must be illuminated.' : 'Flaggers wear ANSI/ISEA Class 2 apparel in daytime.', idx('600', c.night ? 4 : 3, c.night ? 'Flagger Stations' : 'High-Visibility Safety Apparel'))

  const rumble = c.postedSpeed >= 55 && c.duration !== 'short'
  const drop = c.duration !== 'multi' && !c.keepOptionalSigns
  const near = [{ code: 'W20-7A', cite: cite('W20-7A') }, { code: 'W20-4', cite: cite('W20-4') }]
  const far = [...near]
  if (shoulder) near.push({ code: 'W21-5aR', cite: cite('W21-5a') })
  for (const list of [near, far]) {
    if (rumble) list.push({ code: 'TTC-010-25', cite: cite('TTC-010-25, Note 4') })
    if (!drop) list.push({ code: 'TTC-011A-25', cite: cite('TTC-011A-25, Note 6') })
    list.push({ code: roadWork(c), cite: cite('W20-1F') })
  }
  series(ctx, near, T0, -1, 1)
  series(ctx, far, farFlagger, 1, -1)
  if (!drop) {
    placeSign(ctx, 'G20-2', farFlagger + X, cite('G20-2, Note 6'))
    placeSign(ctx, 'G20-2', T0 - X, cite('G20-2, Note 6'), -1)
    b.note('info', 'The index does not dimension END ROAD WORK here. It is placed opposite the facing FLAGGER AHEAD sign, as drawn.', cite('G20-2'))
  }
  if (rumble) {
    b.equipment.push(
      { id: 'rs1', kind: 'rumble', label: 'Rumble strip set', s: T0 - 2 * X - 20, d: (CL + R) / 2, facing: 1, width: c.laneWidth, cite: cite('Note 4') },
      { id: 'rs2', kind: 'rumble', label: 'Rumble strip set', s: farFlagger + 2 * X + 20, d: (edges.roadLeft + CL) / 2, facing: -1, width: c.laneWidth, cite: cite('Note 4') },
    )
    b.calc('RS', 'Temporary raised rumble strips', '2 sets', 'Posted ≥ 55 mph and over 60 minutes; portable type, 3 strips per set at 20 ft', cite('Note 4 & Option 2'))
  } else b.calc('RS', 'Temporary raised rumble strips', 'Not required', c.postedSpeed < 55 ? `Posted ${c.postedSpeed} mph is under 55 mph` : 'Work is 60 minutes or less', cite('Note 4'))
  signCalc(ctx, drop, 'TTC-011A-25 and G20-2', cite('Note 6'))
  deviceTotals(ctx)
  return finish(ctx, INDEX[603])
}

function wholeRoad(ctx: Ctx, pad: number) {
  const { b, edges, W } = ctx
  const l = edges.roadLeft
  const r = edges.roadRight
  if (pad > 0) b.zone('buffer', 'Buffer space, upstream', [{ s: -pad, d: l }, { s: 0, d: l }], [{ s: -pad, d: r }, { s: 0, d: r }])
  b.zone('work', 'Work area', [{ s: 0, d: l }, { s: W, d: l }], [{ s: 0, d: r }, { s: W, d: r }])
  if (pad > 0) b.zone('buffer', 'Buffer space, downstream', [{ s: W, d: l }, { s: W + pad, d: l }], [{ s: W, d: r }, { s: W + pad, d: r }])
}

/** Index 102-625: both directions stopped for 5 minutes or less. */
function briefStoppage(ctx: Ctx): Layout {
  const { c, b, edges, W } = ctx
  const cite = (d: string) => idx('625', 1, d)
  if (c.limitedAccess) {
    b.note('error', 'Index 102-625 does not apply to limited access facilities. Use traffic pacing (Index 102-655).', cite('Note 1'))
    return finish(ctx, INDEX[625], false)
  }
  if (c.night) b.note('error', 'Index 102-625 covers daytime closures only.', cite('Note 1'))
  if (c.duration !== 'short') b.note('error', 'Index 102-625 covers closures of 5 minutes or less. Set the duration to short-term.', cite('Note 1'))
  const B = bufferFor(ctx)
  wholeRoad(ctx, B)
  b.dim(-B, 0, `B = ${B} ft`)
  b.dim(0, W, `WORK = ${Math.round(W)} ft`)
  b.dim(W, W + B, `B = ${B} ft`)
  b.calc('W', 'Work area length', ft(W), 'Measured along the road alignment on the map', input('Site input'))
  const ours = (edges.left + edges.right) / 2
  const theirs = edges.roadLeft + (c.opposingLanes * c.laneWidth) / 2
  const stations = c.median === 'oneway' ? 1 : 2
  b.equipment.push({ id: 'tco1', kind: 'officer', label: 'Traffic control officer', s: -B, d: ours, facing: 1, cite: cite('Traffic Control Officer') })
  if (stations === 2) b.equipment.push({ id: 'tco2', kind: 'officer', label: 'Traffic control officer', s: W + B, d: theirs, facing: -1, cite: cite('Traffic Control Officer') })
  b.calc('TCO', 'Traffic control officers', `${stations}`, 'One per approach at the start of the buffer', cite('Traffic Control Officer'))
  if (c.lanes === 1) b.note('info', 'On two-lane roads a flagger may replace the officer with the Engineer’s approval.', cite('Note 3'))
  const codes = [
    { code: 'W20-7A', cite: cite('W20-7A') }, { code: 'W3-4', cite: cite('W3-4') }, { code: roadWork(c), cite: cite('W20-1F') },
  ]
  series(ctx, codes, -B, -1, 1)
  if (stations === 2) series(ctx, codes, W + B, 1, -1)
  signCalc({ ...ctx, c: { ...c, duration: 'day' } }, false, '', cite('Note 6'))
  return finish(ctx, INDEX[625])
}

/** No FY 2026-27 index dimensions a detoured closure, so spacing comes from 102-600 and signs from MUTCD TA-8. */
function fullClosure(ctx: Ctx, detour: DetourPoints): Layout {
  const { c, b, edges, W } = ctx
  const ta8 = mutcd('Fig. 6P-8 (TA-8)')
  const B = bufferFor(ctx)
  wholeRoad(ctx, B)
  b.dim(-B, 0, `B = ${B} ft`)
  b.dim(0, W, `WORK = ${Math.round(W)} ft`)
  b.dim(W, W + B, `B = ${B} ft`)
  b.calc('W', 'Work area length', ft(W), 'Measured along the road alignment on the map', input('Site input'))

  const n = c.lanes * c.laneWidth
  const opp = c.opposingLanes * c.laneWidth
  const spans: [number, number][] = c.median === 'divided' ? [[edges.left, n], [edges.roadLeft, opp]] : [[edges.roadLeft, edges.roadRight - edges.roadLeft]]
  let units = 0
  for (const end of [-B, W + B]) {
    for (const [start, width] of spans) {
      const count = Math.max(1, Math.floor(width / 6))
      const gap = width / count
      for (let i = 0; i < count; i++)
        b.equipment.push({ id: `b${Math.round(end)}-${units++}`, kind: 'barricade', label: 'Type III barricade', s: end, d: start + gap * (i + 0.5), facing: end < 0 ? 1 : -1, width: 6, cite: idx('600', 10, 'Type III Barricade, Note 2') })
      const facing = end < 0 ? 1 : -1
      b.signs.push({ id: `R11-2@${Math.round(end)}:${Math.round(start)}`, code: 'R11-2', s: end - facing * 3, d: start + width / 2, side: facing === 1 ? 'right' : 'left', facing, mount: 'barricade', cite: mutcd('Sec. 6G.04') })
    }
  }
  b.calc('BR', 'Type III barricades', `${units}`, `6 ft units across ${ft(spans.reduce((a, [, w]) => a + w, 0))} of roadway at both ends`, idx('600', 10, 'Channelizing Device Note 2'))

  const codes = [{ code: 'W20-3', cite: ta8 }, { code: 'W20-2A', cite: ta8 }]
  if (c.duration === 'multi' || c.keepOptionalSigns) codes.push({ code: 'TTC-011A-25', cite: idx('600', 9, 'Auxiliary Lane Closure Note 2') })
  codes.push({ code: roadWork(c), cite: ta8 })
  const ours = Math.min(-B, detour.ours ?? -B)
  const theirs = Math.max(W + B, detour.opposing ?? W + B)
  series(ctx, codes, ours, -1, 1)
  if (c.median !== 'oneway') series(ctx, codes, theirs, 1, -1)
  b.calc('DA', 'Advance series measured from', ours < -B ? `${ft(-B - ours)} before the barricades` : 'Barricades', ours < -B ? 'Drivers are warned before the point where the detour leaves the road' : 'No detour route traced yet', ta8)
  signCalc({ ...ctx, c: { ...c, keepOptionalSigns: true } }, false, '', ta8)

  b.note('warn', 'FDOT has no dimensioned standard index for a detoured closure. This layout is a starting point: the detour needs a project-specific traffic control plan approved by the Engineer and the owner of each detour road.', idx('600', 2, 'Detour definition'))
  b.note('warn', 'Except in emergencies, closing a road on the State Highway System must comply with Section 335.15, F.S.', idx('600', 1, 'General Note 3'))
  b.note('info', 'Detours must be signed clearly over their entire length.', idx('600', 4, 'Signing for Detours'))
  b.note('info', 'If the work is a stoppage of 5 minutes or less in daytime, use Index 102-625 instead.', idx('625', 1, 'Note 1'))
  return finish(ctx, INDEX[600])
}
