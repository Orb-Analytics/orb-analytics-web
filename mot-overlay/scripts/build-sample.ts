/** Rebuilds the bundled Tampa sample from live services: npx tsx scripts/build-sample.ts [saved-corridor.json] */
import { readFileSync, writeFileSync } from 'node:fs'
import { computeLayout } from '../src/lib/fdot/engine'
import { detourBox } from '../src/lib/detour'
import { parseOverpass, type OsmNet } from '../src/lib/road/network'
import { fetchCorridor, fetchStreets } from '../src/lib/road/overpass'
import { fetchRci } from '../src/lib/road/rci'
import { buildSite, DEFAULT_CONFIG, deriveConfig, seedNear } from '../src/lib/site'
import type { LngLat } from '../src/lib/geo'

const point: LngLat = [-82.47535, 27.99602]
const KEEP = /^(highway|name|ref|oneway|junction|lanes|lanes:both_ways|turn:lanes|turn:lanes:both_ways|maxspeed|footway|service|railway|cycleway|cycleway:right|cycleway:both)$/

function trim(net: OsmNet): OsmNet {
  const r = (n: number) => Math.round(n * 1e7) / 1e7
  const tags = (t: Record<string, string>) => Object.fromEntries(Object.entries(t).filter(([k]) => KEEP.test(k)))
  return {
    ...net,
    ways: net.ways.map((w) => ({ ...w, coords: w.coords.map(([x, y]) => [r(x), r(y)] as LngLat), tags: tags(w.tags) })),
    nodes: Object.fromEntries(Object.entries(net.nodes).map(([k, t]) => [k, tags(t)]).filter(([, t]) => Object.keys(t as object).length)),
  }
}

const saved = process.argv[2]
const net = trim(saved ? parseOverpass(JSON.parse(readFileSync(saved, 'utf8')), point, 3000) : await fetchCorridor(point, { name: 'West Hillsborough Avenue' }, 87788498))
const seed = net.ways.find((w) => w.id === 87788498) ?? seedNear(net, point)!.way
const site = buildSite(net, seed, false, point)
const ch = site.alignment.project(point).ch
const rci = await fetchRci(point, site.alignment.bearing(ch))
writeFileSync(new URL('../src/data/sample-road.json', import.meta.url), JSON.stringify({ net, seedId: seed.id, rci }))

const { config } = deriveConfig(site, rci, DEFAULT_CONFIG)
const layout = computeLayout({ ...config, closure: 'full' }, 290)
const streets = trim(await fetchStreets(detourBox(site, ch + layout.closed[0], ch + layout.closed[1]), detourBox(site, ch, ch + 290, 2500)))
writeFileSync(new URL('../src/data/sample-streets.json', import.meta.url), JSON.stringify(streets))
console.log(rci, config, net.ways.length, streets.ways.length)
