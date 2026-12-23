import { angleDiff, LocalFrame, type LngLat } from '../geo'

/**
 * FDOT Roadway Characteristics Inventory, published by the Transportation Data and Analytics office.
 * It carries FDOT's own posted speeds, lane counts, medians and shoulders for inventoried roads.
 */
const BASE = 'https://services1.arcgis.com/O1JpcwDW8sjYuddV/arcgis/rest/services'
export const RCI_URL = 'https://www.fdot.gov/statistics/rci/default.shtm'

export interface RciFacts {
  roadwayId: string
  speed?: number
  lanes?: number
  /** Lane count is the total of both directions. */
  lanesComposite?: boolean
  medianType?: string
  medianWidth?: number
  pavedShoulderRight?: number
  pavedShoulderLeft?: number
  curb?: boolean
  bikeLane?: boolean
  limitedAccess?: boolean
}

type Attrs = Record<string, string | number | null>
interface Feature { attributes: Attrs; geometry?: { paths: LngLat[][] } }

async function layer(name: string, [lon, lat]: LngLat, geometry: boolean, signal?: AbortSignal): Promise<Feature[]> {
  const q = new URLSearchParams({
    where: '1=1', geometry: `${lon},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326', distance: '30', units: 'esriSRUnit_Meter',
    outFields: '*', returnGeometry: String(geometry), outSR: '4326', maxAllowableOffset: '0.00002', f: 'json',
  })
  const res = await fetch(`${BASE}/${name}_TDA/FeatureServer/0/query?${q}`, { signal })
  if (!res.ok) throw new Error(`FDOT ${name} answered ${res.status}`)
  return (await res.json()).features ?? []
}

function nearestSegment(f: Feature, p: LngLat): { distance: number; bearing: number } {
  const frame = new LocalFrame(p)
  let best = { distance: Infinity, bearing: 0 }
  for (const path of f.geometry?.paths ?? []) {
    for (let i = 0; i < path.length - 1; i++) {
      const a = frame.toXY(path[i])
      const b = frame.toXY(path[i + 1])
      const vx = b[0] - a[0]
      const vy = b[1] - a[1]
      const t = Math.max(0, Math.min(1, -(a[0] * vx + a[1] * vy) / (vx * vx + vy * vy || 1)))
      const distance = Math.hypot(a[0] + vx * t, a[1] + vy * t)
      if (distance < best.distance) best = { distance, bearing: (Math.atan2(vx, vy) * 180) / Math.PI }
    }
  }
  return best
}

const PAVED = new Set(['1', '2'])
const CURBED = new Set(['0', '5', '6', '8'])

export async function fetchRci(p: LngLat, bearing: number, signal?: AbortSignal): Promise<RciFacts | null> {
  const lanes = await layer('Number_Of_Lanes', p, true, signal)
  const ranked = lanes
    .map((f) => ({ f, ...nearestSegment(f, p) }))
    .filter((r) => {
      const turn = angleDiff(r.bearing, bearing)
      return Math.min(turn, 180 - turn) < 30
    })
    .sort((a, b) => a.distance - b.distance)
  if (!ranked.length) return null
  const roadwayId = String(ranked[0].f.attributes.ROADWAY)
  // Mileposts rise along the digitized line: the right roadway carries traffic in that direction.
  const mySide = angleDiff(ranked[0].bearing, bearing) < 90 ? 'R' : 'L'
  const pick = (list: Feature[], extra: (a: Attrs) => boolean = () => true) => {
    const own = list.map((f) => f.attributes).filter((a) => String(a.ROADWAY) === roadwayId && extra(a))
    return own.find((a) => a.ROAD_SIDE === mySide) ?? own.find((a) => a.ROAD_SIDE === 'C') ?? own[0]
  }

  const names = ['Maximum_Speed_Limit', 'Median_Type', 'Median_Width', 'Outside_Shoulder_Type', 'Outside_Shoulder_Width', 'Inside_Shoulder_Type', 'Inside_Shoulder_Width', 'Access_Control_Type', 'Bike_Lane'] as const
  const got = await Promise.all(names.map((n) => layer(n, p, false, signal).catch(() => [] as Feature[])))
  const L = Object.fromEntries(names.map((n, i) => [n, got[i]])) as Record<(typeof names)[number], Feature[]>
  const num = (a: Attrs | undefined, k: string) => (a && a[k] != null ? Number(a[k]) : undefined)

  const laneRow = pick(ranked.map((r) => r.f))
  const shoulder = (type: Feature[], width: Feature[], key: string, order: string) => {
    if (!type.length) return undefined
    const paved = pick(type, (a) => PAVED.has(String(a[key])) && String(a[order] ?? '1') === '1')
    return paved ? num(pick(width, (a) => String(a[order] ?? '1') === '1'), 'WIDTH') ?? 0 : 0
  }
  const curbRow = L.Outside_Shoulder_Type.map((f) => f.attributes).filter((a) => String(a.ROADWAY) === roadwayId)
  return {
    roadwayId,
    speed: num(pick(L.Maximum_Speed_Limit), 'SPEED'),
    lanes: num(laneRow, 'LANE_CNT'),
    lanesComposite: laneRow?.ROAD_SIDE === 'C',
    medianType: pick(L.Median_Type)?.MEDIAN_TYP as string | undefined,
    medianWidth: num(pick(L.Median_Width), 'WIDTH'),
    pavedShoulderRight: shoulder(L.Outside_Shoulder_Type, L.Outside_Shoulder_Width, 'OSLDTYPE', 'OSLD_ORDER'),
    pavedShoulderLeft: shoulder(L.Inside_Shoulder_Type, L.Inside_Shoulder_Width, 'ISLDTYPE', 'ISLD_ORDER'),
    curb: curbRow.length ? curbRow.some((a) => CURBED.has(String(a.OSLDTYPE))) : undefined,
    bikeLane: L.Bike_Lane.some((f) => String(f.attributes.ROADWAY) === roadwayId && f.attributes.ROAD_SIDE === mySide),
    limitedAccess: pick(L.Access_Control_Type) ? String(pick(L.Access_Control_Type)!.ACCESS_CON) === '1' : undefined,
  }
}
