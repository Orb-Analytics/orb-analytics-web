import type { Layout, SiteConfig } from './fdot/types'
import type { LngLat } from './geo'
import { poseAlong, type RoadFeature } from './road/network'
import type { RoadSite } from './site'
import { signSpacing } from './fdot/tables'

/** Side-street speeds are not looked up, so X is taken at this speed and the takeoff says so. */
export const SIDE_STREET_MPH = 35

export interface SideStreetSign { id: string; code: string; street: string; coord: LngLat; bearing: number; distance: number; reached: boolean }

/** ROAD WORK AHEAD on each street entering the closed area when work exceeds 60 minutes (Index 102-600 Sheet 4). */
export function sideStreetSigns(site: RoadSite, user: RoadFeature[], layout: Layout, config: SiteConfig, workStart: number): SideStreetSign[] {
  if (!layout.valid || config.duration === 'short') return []
  const { alignment } = site
  const out: SideStreetSign[] = []
  for (const f of [...site.features, ...user]) {
    const s = alignment.project(f.coord).ch - workStart
    if (s < layout.closed[0] - 18 || s > layout.closed[1] + 18) continue
    f.approaches.forEach((a, i) => {
      // Measure X from the far edge of the main road, not from its centre.
      const crossing = alignment.project(poseAlong(a.path, 40, alignment.frame).coord).d < 0 ? Math.abs(layout.edges.roadLeft) : layout.edges.right
      const X = signSpacing(SIDE_STREET_MPH, false).value
      const pose = poseAlong(a.path, crossing + X, alignment.frame)
      const xy = alignment.frame.toXY(pose.coord)
      // Outbound direction h; approaching traffic drives -h, so its right side is (-h.y, h.x).
      const coord = alignment.frame.toLngLat([xy[0] - pose.h[1] * 18, xy[1] + pose.h[0] * 18])
      // Median turn roadways can lead back along the main road, which already has its own signs.
      if (a.name === site.name || Math.abs(alignment.project(coord).d) < crossing + 60) return
      const bearing = ((Math.atan2(-pose.h[0], -pose.h[1]) * 180) / Math.PI + 360) % 360
      out.push({ id: `${f.id}-${i}`, code: config.utilityWorkSign ? 'W21-7' : 'W20-1F', street: a.name || f.name, coord, bearing, distance: X, reached: pose.reached })
    })
  }
  return out
}
