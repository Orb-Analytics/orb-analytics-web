import road from '../src/data/sample-road.json'
import { DEFAULT_CONFIG, buildSite, deriveConfig } from '../src/lib/site'
import type { SiteConfig } from '../src/lib/fdot/types'
import type { LngLat } from '../src/lib/geo'
import type { OsmNet } from '../src/lib/road/network'
import type { RciFacts } from '../src/lib/road/rci'

export const net = road.net as unknown as OsmNet
export const START: LngLat = [-82.4749, 27.99602]
export function sample() {
  const site = buildSite(net, net.ways.find((w) => w.id === road.seedId)!, false, START)
  const { config, sources } = deriveConfig(site, road.rci as RciFacts, DEFAULT_CONFIG)
  return { site, config, sources, workStart: site.alignment.project(START).ch }
}
export const DIVIDED: SiteConfig = { ...DEFAULT_CONFIG, lanes: 3, opposingLanes: 3, median: 'divided', medianWidth: 24, centerline: false, shoulderRight: 5 }
export const TWO_LANE: SiteConfig = { ...DEFAULT_CONFIG, closure: 'flagging', lanes: 1, opposingLanes: 1, median: 'undivided', curb: false, shoulderRight: 5 }
