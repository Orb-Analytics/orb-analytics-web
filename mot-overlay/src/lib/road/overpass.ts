import { parseOverpass, type OsmNet } from './network'
import type { LngLat } from '../geo'

/** Public Overpass mirrors, tried in order. The first answer wins and is tried first next time. */
const MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]
let preferred = 0
const HEDGE_MS = 5000
const TIMEOUT_MS = 60000
/** Public mirrors answer 429 or 504 in bursts, so each one gets a second try after a pause. */
const RETRY_DELAY_MS = 4000

type Json = Parameters<typeof parseOverpass>[0]

async function ask(url: string, query: string, signal: AbortSignal): Promise<Json> {
  const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query }), signal })
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`)
  const json = await res.json()
  if (json.remark?.includes('error') && !json.elements?.length) throw new Error(`${new URL(url).host}: ${json.remark}`)
  return json
}

/** Starts the next mirror whenever the current one fails or stays silent, and returns the first good answer. */
export function overpass(query: string, outer?: AbortSignal): Promise<Json> {
  return new Promise((resolve, reject) => {
    const control = new AbortController()
    const round = MIRRORS.map((_, i) => (i + preferred) % MIRRORS.length)
    const order = [...round, ...round]
    const errors: string[] = []
    let next = 0
    let running = 0
    let done = false
    const end = (fn: () => void) => {
      if (done) return
      done = true
      clearTimeout(hedge)
      clearTimeout(limit)
      fn()
      control.abort()
    }
    const launch = () => {
      if (done || next >= order.length) return
      const i = order[next++]
      running++
      ask(MIRRORS[i], query, control.signal).then(
        (json) => end(() => { preferred = i; resolve(json) }),
        (e: Error) => {
          errors.push(e.message)
          running--
          if (next < round.length) launch()
          else if (next < order.length) {
            clearTimeout(hedge)
            hedge = setTimeout(launch, RETRY_DELAY_MS)
          }
          else if (running === 0) end(() => reject(new Error('No road data server answered. Check the connection and try again.', { cause: errors })))
        },
      )
      clearTimeout(hedge)
      hedge = setTimeout(launch, HEDGE_MS)
    }
    let hedge: ReturnType<typeof setTimeout> | undefined
    const limit = setTimeout(() => end(() => reject(new Error('Road data servers timed out. Try again in a moment.'))), TIMEOUT_MS)
    outer?.addEventListener('abort', () => end(() => reject(new DOMException('Aborted', 'AbortError'))))
    launch()
  })
}

const MAIN = '^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|road)$'
const quote = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

export const RADIUS_M = 3500

export async function fetchNearbyRoads([lon, lat]: LngLat, signal?: AbortSignal): Promise<OsmNet> {
  const q = `[out:json][timeout:25];way(around:45,${lat},${lon})[highway~"${MAIN}"];out body geom;`
  return parseOverpass(await overpass(q, signal), [lon, lat], 45)
}

/** The named road within reach of any FDOT layout, plus every way and tagged node that touches it. */
export async function fetchCorridor([lon, lat]: LngLat, tags: Record<string, string>, wayId: number, signal?: AbortSignal): Promise<OsmNet> {
  const around = `way(around:${RADIUS_M},${lat},${lon})[highway~"${MAIN}"]`
  const parts = [`way(${wayId});`]
  if (tags.name) parts.push(`${around}[name=${quote(tags.name)}];`)
  if (tags.ref) parts.push(`${around}[ref=${quote(tags.ref)}];`)
  const q = `[out:json][timeout:40];
(${parts.join('')})->.main;
node(w.main)->.mn;
way(bn.mn)[highway]->.att;
way(bn.mn)[railway=rail]->.rail;
way(around.main:8)[highway~"^(footway|path|cycleway)$"][footway=crossing]->.xw;
(.main;.att;.rail;.xw;);out body geom;
(node.mn[highway];node.mn[railway];);out body;`
  return parseOverpass(await overpass(q, signal), [lon, lat], RADIUS_M)
}

type Box = [number, number, number, number]

/** Collectors and arterials in the wide box plus local streets in the near box, for tracing detour routes. */
export async function fetchStreets(bbox: Box, near: Box, signal?: AbortSignal): Promise<OsmNet> {
  const [w, s, e, n] = bbox
  const q = `[out:json][timeout:40];(way[highway~"^(trunk|primary|secondary|tertiary)(_link)?$"](${s},${w},${n},${e});way[highway~"^(unclassified|residential)$"](${near[1]},${near[0]},${near[3]},${near[2]}););out body geom;`
  return parseOverpass(await overpass(q, signal), [(w + e) / 2, (s + n) / 2], 0)
}
