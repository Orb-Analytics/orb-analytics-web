import type { Citation, DeviceType } from './tables'

export type Closure = 'outside' | 'inside' | 'lane_shift' | 'flagging' | 'full'
export type Median = 'divided' | 'undivided' | 'twltl' | 'oneway'
export type Duration = 'short' | 'day' | 'multi'

export interface SiteConfig {
  closure: Closure
  lanesClosed: number
  /** Through lanes in the closure direction. */
  lanes: number
  /** Through lanes in the opposing direction (0 on one-way streets). */
  opposingLanes: number
  median: Median
  medianWidth: number
  /** True when the mapped line is the centerline of a two-way road, false when it is one carriageway. */
  centerline: boolean
  postedSpeed: number
  /** Null means the work zone keeps the posted speed. */
  workZoneSpeed: number | null
  laneWidth: number
  /** Paved shoulder (or bike lane) widths beside the closure direction's travel lanes. */
  shoulderRight: number
  shoulderLeft: number
  curb: boolean
  bikeLane: boolean
  limitedAccess: boolean
  duration: Duration
  /** Calendar days in place, used only for multi-day work. */
  days: number
  night: boolean
  device: 'auto' | DeviceType
  /** Keep signs the index allows to be omitted at ≤ 24 hours. */
  keepOptionalSigns: boolean
  /** Take the ≤ 60 min and ≤ 45 mph allowance on a single lane closure. */
  omitArrowAndBuffer: boolean
  /** Length of the downstream taper on multilane closures, 0 to leave it out. */
  downstreamTaper: number
  /** One-lane two-way taper lengths for Index 102-603, inside its dimensioned ranges. */
  flaggingTaper: number
  utilityWorkSign: boolean
  /** Full closure of 5 minutes or less under Index 102-625. */
  briefStoppage: boolean
  bufferOverride: number | null
  /** Moves the whole cross-section sideways to match the imagery, feet to the driver's right. */
  lateralNudge: number
}

export type ZoneKind = 'shoulder_taper' | 'merge_taper' | 'shift_taper' | 'flagging_taper' | 'tangent' | 'buffer' | 'work' | 'downstream_taper'

/** Station `s` is feet from the start of the work area, positive in the direction of travel. */
export interface Knot { s: number; d: number }

export interface Zone {
  id: string
  kind: ZoneKind
  label: string
  s0: number
  s1: number
  left: Knot[]
  right: Knot[]
}

export interface PlacedSign {
  id: string
  code: string
  s: number
  d: number
  side: 'right' | 'left'
  /** 1 faces traffic in the closure direction, -1 faces opposing traffic. */
  facing: 1 | -1
  mount: 'stand' | 'barricade'
  cite: Citation
}

export interface Device { s: number; d: number; zone: ZoneKind }

export type EquipmentKind = 'arrow_board' | 'flagger' | 'officer' | 'barricade' | 'rumble'
export interface Equipment {
  id: string
  kind: EquipmentKind
  label: string
  s: number
  d: number
  facing: 1 | -1
  width?: number
  mode?: 'left' | 'right'
  cite: Citation
}

export interface Dim { s0: number; s1: number; label: string; row: number; side: 1 | -1 }

export interface Calc {
  id: string
  label: string
  value: string
  basis: string
  cites: Citation[]
}

export interface Notice { level: 'error' | 'warn' | 'info'; text: string; cites: Citation[] }

export interface IndexRef { index: string; sheet: string; title: string; detail: string; url: string }

export interface Layout {
  valid: boolean
  index: IndexRef
  zones: Zone[]
  signs: PlacedSign[]
  devices: Device[]
  equipment: Equipment[]
  dims: Dim[]
  calcs: Calc[]
  notices: Notice[]
  device: DeviceType
  /** Extents of everything placed. */
  footprint: [number, number]
  /** Extents of the closed area from the first taper to the end of the last one. */
  closed: [number, number]
  edges: { left: number; right: number; roadLeft: number; roadRight: number }
}
