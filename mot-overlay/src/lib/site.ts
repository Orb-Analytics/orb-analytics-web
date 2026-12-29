import { Alignment, compass, type LngLat } from './geo'
import { defaultClosure } from './fdot/engine'
import type { Median, SiteConfig } from './fdot/types'
import { buildChain, findFeatures, findOpposing, isOneway, nearestWay, type Chain, type OsmNet, type OsmWay, type RoadFeature } from './road/network'
import type { RciFacts } from './road/rci'

export type Source = 'FDOT' | 'OSM' | 'Assumed' | 'Manual'
export type Sources = Partial<Record<keyof SiteConfig, Source>>

export interface RoadSite {
  net: OsmNet
  chain: Chain
  alignment: Alignment
  features: RoadFeature[]
  opposing: { way: OsmWay; gapFt: number } | null
  name: string
  ref: string
}

export const DEFAULT_CONFIG: SiteConfig = {
  closure: 'outside', lanesClosed: 1, lanes: 2, opposingLanes: 2, median: 'undivided', medianWidth: 16, centerline: true,
  postedSpeed: 45, workZoneSpeed: null, laneWidth: 12, shoulderRight: 0, shoulderLeft: 0, curb: true, bikeLane: false, limitedAccess: false,
  duration: 'day', days: 5, night: false, device: 'auto', keepOptionalSigns: false, omitArrowAndBuffer: false,
  downstreamTaper: 100, flaggingTaper: 100, utilityWorkSign: false, briefStoppage: false, bufferOverride: null, lateralNudge: 0,
}

export function buildSite(net: OsmNet, seed: OsmWay, reverse: boolean, at: LngLat): RoadSite {
  const chain = buildChain(net, seed, reverse)
  const alignment = new Alignment(chain.coords)
  const opposing = isOneway(seed) ? findOpposing(net, chain, at, alignment.bearing(alignment.project(at).ch)) : null
  return {
    net, chain, alignment, opposing,
    features: findFeatures(net, chain, alignment, isOneway(seed)),
    name: seed.tags.name ?? seed.tags.ref ?? 'Unnamed road',
    ref: seed.tags.ref ?? '',
  }
}

/** Same road, other direction of travel: the opposing carriageway when there is one, else the line reversed. */
export function flipSite(site: RoadSite, at: LngLat): RoadSite | null {
  if (site.opposing) return buildSite(site.net, site.opposing.way, false, at)
  if (isOneway(site.chain.seed)) return null
  const heading = site.alignment.bearing(site.alignment.project(at).ch)
  const flipped = buildSite(site.net, site.chain.seed, true, at)
  const same = compass(flipped.alignment.bearing(flipped.alignment.project(at).ch)) === compass(heading)
  return same ? buildSite(site.net, site.chain.seed, false, at) : flipped
}

export const seedNear = (net: OsmNet, p: LngLat) => nearestWay(net, p)

/** Through lanes on a one-way piece, not counting turn-only lanes. */
function throughLanes(tags: Record<string, string>): number | undefined {
  const turns = tags['turn:lanes']?.split('|')
  if (turns?.length) {
    const through = turns.filter((t) => !t || t === 'none' || t.includes('through')).length
    if (through) return through
  }
  return tags.lanes ? Number.parseInt(tags.lanes, 10) || undefined : undefined
}

function parseSpeed(v?: string): number | undefined {
  const m = v?.match(/^(\d+)(\s*mph)?$/)
  if (!m) return undefined
  return m[2] ? Number(m[1]) : Math.round((Number(m[1]) * 0.621371) / 5) * 5
}

const ASSUMED_SPEED: Record<string, number> = { motorway: 70, trunk: 55, primary: 45, secondary: 45, tertiary: 35, unclassified: 35, residential: 30, living_street: 25 }

/** Site inputs from FDOT inventory first, then OSM tags, then stated assumptions. */
export function deriveConfig(site: RoadSite, rci: RciFacts | null, base: SiteConfig): { config: SiteConfig; sources: Sources } {
  const { tags } = site.chain.seed
  const sources: Sources = {}
  const config: SiteConfig = { ...base, lateralNudge: 0, bufferOverride: null, workZoneSpeed: null }
  const set = <K extends keyof SiteConfig>(key: K, ...options: [SiteConfig[K] | undefined, Source][]) => {
    const hit = options.find(([v]) => v !== undefined)
    if (!hit) return
    config[key] = hit[0] as SiteConfig[K]
    sources[key] = hit[1]
  }
  const oneway = isOneway(site.chain.seed)
  const total = tags.lanes ? Number.parseInt(tags.lanes, 10) : undefined
  const centerTurn = tags['lanes:both_ways'] === '1' || !!tags['turn:lanes:both_ways'] || rci?.medianType === '35' || (!oneway && !!total && total >= 3 && total % 2 === 1)

  const median: Median = oneway ? (site.opposing ? 'divided' : 'oneway') : centerTurn ? 'twltl' : 'undivided'
  set('median', [median, rci?.medianType ? 'FDOT' : 'OSM'])
  set('centerline', [!oneway, 'OSM'])
  set('postedSpeed', [rci?.speed, 'FDOT'], [parseSpeed(tags.maxspeed), 'OSM'], [ASSUMED_SPEED[tags.highway] ?? 45, 'Assumed'])
  set('limitedAccess', [rci?.limitedAccess, 'FDOT'], [tags.highway === 'motorway', 'OSM'])

  const rciLanes = rci?.lanes ? (rci.lanesComposite ? Math.max(1, Math.round(rci.lanes / (oneway && median === 'oneway' ? 1 : 2))) : rci.lanes) : undefined
  if (oneway) {
    set('lanes', [rciLanes, 'FDOT'], [throughLanes(tags), 'OSM'], [2, 'Assumed'])
    set('opposingLanes', [site.opposing ? (rciLanes ?? throughLanes(site.opposing.way.tags) ?? 2) : 0, rciLanes ? 'FDOT' : 'OSM'])
  } else {
    const usable = total ? total - (centerTurn && total % 2 === 1 ? 1 : 0) : undefined
    const each = usable ? Math.max(1, Math.round(usable / 2)) : undefined
    set('lanes', [rciLanes, 'FDOT'], [each, 'OSM'], [1, 'Assumed'])
    set('opposingLanes', [rciLanes, 'FDOT'], [each, 'OSM'], [1, 'Assumed'])
  }
  const measured = site.opposing ? Math.max(2, Math.round(site.opposing.gapFt - config.lanes * config.laneWidth)) : undefined
  set('medianWidth', [rci?.medianWidth, 'FDOT'], [measured, 'OSM'], [0, 'Assumed'])
  set('shoulderRight', [rci?.pavedShoulderRight, 'FDOT'], [0, 'Assumed'])
  set('shoulderLeft', [rci?.pavedShoulderLeft, 'FDOT'], [0, 'Assumed'])
  set('curb', [rci?.curb, 'FDOT'], [config.postedSpeed <= 45, 'Assumed'])
  set('bikeLane', [rci?.bikeLane, 'FDOT'], [/lane/.test(tags['cycleway:right'] ?? tags.cycleway ?? tags['cycleway:both'] ?? ''), 'OSM'])
  config.closure = defaultClosure(config)
  config.lanesClosed = 1
  return { config, sources }
}
