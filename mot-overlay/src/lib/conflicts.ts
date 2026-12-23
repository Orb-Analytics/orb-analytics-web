import { CITE, idx, type Citation } from './fdot/tables'
import type { Layout, SiteConfig, Zone, ZoneKind } from './fdot/types'
import type { FeatureKind, RoadFeature } from './road/network'
import type { RoadSite } from './site'
import { stationLabel } from './station'
import type { LngLat } from './geo'

export type Severity = 'high' | 'medium' | 'low'
export interface Conflict {
  id: string
  kind: FeatureKind | 'sign'
  name: string
  coord: LngLat
  /** Feet from the start of the work area. */
  s: number
  station: string
  zone: string
  zoneKind: ZoneKind | 'advance'
  severity: Severity
  advice: string
  cites: Citation[]
  pad: number
  side: RoadFeature['side']
  source: RoadFeature['source']
}

export const KIND_NAME: Record<Conflict['kind'], string> = {
  driveway: 'Driveway', side_street: 'Side street', median_opening: 'Median opening', ramp: 'Turn roadway or ramp',
  crosswalk: 'Crosswalk', railroad: 'Railroad crossing', sign: 'Sign location',
}

/** Half-width along the road that a feature is assumed to occupy, feet. */
const PAD: Record<FeatureKind, number> = { driveway: 12, side_street: 18, median_opening: 20, ramp: 15, crosswalk: 6, railroad: 15 }

const ORDER: ZoneKind[] = ['work', 'merge_taper', 'flagging_taper', 'shift_taper', 'buffer', 'downstream_taper', 'tangent', 'shoulder_taper']

function hitZone(zones: Zone[], s: number, pad: number): Zone | undefined {
  return zones.find((z) => s >= z.s0 && s <= z.s1 && z.kind !== 'shoulder_taper')
    ?? zones.filter((z) => s + pad > z.s0 && s - pad < z.s1).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))[0]
}

const TAPERS = new Set<ZoneKind>(['merge_taper', 'flagging_taper', 'shift_taper'])

function assess(f: RoadFeature, zone: ZoneKind, c: SiteConfig): { severity: Severity; advice: string; cites: Citation[] } {
  const wholeWidth = c.closure === 'full' || c.closure === 'flagging' || c.closure === 'lane_shift'
  const direct = wholeWidth || f.side === 'both' || (c.closure === 'inside' ? f.side === 'left' : f.side === 'right')
  const inTaper = TAPERS.has(zone)
  switch (f.kind) {
    case 'crosswalk':
      return zone === 'work'
        ? { severity: 'high', advice: 'The work area crosses this crosswalk. Close it and sign the pedestrian route.', cites: [idx('615', 1, 'General Note 5'), idx('660', 1, 'Sidewalk Closure')] }
        : { severity: 'medium', advice: 'Keep the crosswalk open. Leave devices, signs and the arrow board out of the walking path.', cites: [idx('660', 1, 'Sidewalk Closure')] }
    case 'railroad':
      return { severity: 'high', advice: 'Traffic must not queue on the tracks. Extend the buffer past the crossing and coordinate with the railroad.', cites: [idx('603', 1, 'Note 8'), idx('600', 2, 'Railroads')] }
    case 'side_street': {
      const cites = [idx('615', c.closure === 'inside' ? 3 : 2, 'Far Side of Minor Side Street')]
      if (c.duration !== 'short') cites.push(CITE.sideRoads)
      const signal = f.signalized ? ' The signal may need timing changes, which need District Traffic Operations approval.' : ''
      if (f.signalized) cites.push(idx('600', 7, 'Signals'))
      if (!direct) return { severity: 'low', advice: `The street meets the far side of the road. Check turns into the closed area.${signal}`, cites }
      if (zone === 'work' || inTaper)
        return { severity: 'high', advice: `Leave a gap in the devices at the street, or move the work so the taper clears it. Check sight distance past the devices.${signal}`, cites }
      return { severity: 'medium', advice: `Side-street traffic enters the closed lane here. Keep the turn open and guide it to an open lane.${signal}`, cites }
    }
    case 'driveway': {
      const cites = [idx('600', 9, 'Devices Placement at Business Entrance')]
      if (!direct) return { severity: 'low', advice: 'Driveway on the far side. Check for turns across the work zone.', cites }
      if (zone === 'work') return { severity: 'high', advice: 'The work area blocks this driveway. Agree on access with the owner, or stage the work to keep it open.', cites }
      return { severity: inTaper ? 'high' : 'medium', advice: 'Keep access open. Place devices 10 ft apart for 40 ft on each side of the entrance without blocking sight lines.', cites }
    }
    case 'median_opening':
      return direct && c.closure !== 'outside'
        ? { severity: 'high', advice: 'Left-turn and U-turn traffic enters the closed inside lane here. Close the opening or keep a clear turning path.', cites: [idx('615', 3, 'Left Lane Closed on Far Side')] }
        : { severity: 'low', advice: 'Turning vehicles may cross toward the closed lane. Check that U-turns still have room.', cites: [idx('615', 3, 'Note 2')] }
    case 'ramp':
      return { severity: direct ? 'medium' : 'low', advice: 'A turn roadway or ramp joins here. Keep the merge clear of devices and check sight distance.', cites: [idx('600', 2, 'Sight Distance')] }
  }
}

export function findConflicts(site: RoadSite, user: RoadFeature[], layout: Layout, config: SiteConfig, workStart: number): Conflict[] {
  if (!layout.valid) return []
  const out: Conflict[] = []
  const placed = [...site.features, ...user].map((f) => ({ f, s: site.alignment.project(f.coord).ch - workStart }))
  for (const { f, s } of placed) {
    const pad = PAD[f.kind]
    const zone = hitZone(layout.zones, s, pad)
    if (!zone) continue
    // Marked at the side it joins, so a street and the median opening facing it stay readable.
    const d = f.side === 'right' ? layout.edges.right : f.side === 'left' ? layout.edges.left : (layout.edges.left + layout.edges.right) / 2
    out.push({
      id: f.id, kind: f.kind, name: f.name, coord: site.alignment.offset(workStart + s, d), s, station: stationLabel(s), zone: zone.label, zoneKind: zone.kind, pad, side: f.side, source: f.source,
      ...assess(f, zone.kind, config),
    })
  }
  for (const sign of layout.signs) {
    if (sign.mount !== 'stand') continue
    const hit = placed.find(({ f, s }) => {
      if (Math.abs(s - sign.s) > PAD[f.kind]) return false
      if (f.kind === 'median_opening') return sign.side === 'left' && sign.facing === 1
      const side = sign.facing === 1 ? sign.side : 'left'
      return f.side === 'both' ? sign.side === 'right' || f.kind === 'crosswalk' : f.side === side
    })
    if (!hit) continue
    out.push({
      id: `sign:${sign.id}`, kind: 'sign', name: `${sign.code} at ${hit.f.name}`, coord: site.alignment.offset(workStart + sign.s, sign.d), s: sign.s,
      station: stationLabel(sign.s), zone: 'Advance and end signs', zoneKind: 'advance', severity: 'medium', pad: 12, side: sign.side, source: 'osm',
      advice: 'The calculated sign location falls in this opening. Move it to the nearest clear spot with the Worksite Traffic Supervisor.', cites: [idx('600', 1, 'General Note 2')],
    })
  }
  return out.sort((a, b) => a.s - b.s)
}

/** Shifts, in feet along the road, that move the whole closed area clear of a conflict. */
export function clearingShifts(conflict: Conflict, layout: Layout): { upstream: number; downstream: number } {
  const margin = conflict.pad + 5
  if (conflict.kind === 'sign') return { upstream: -(PAD.side_street * 2 + 5), downstream: PAD.side_street * 2 + 5 }
  return { upstream: Math.floor(conflict.s - margin - layout.closed[1]), downstream: Math.ceil(conflict.s + margin - layout.closed[0]) }
}
