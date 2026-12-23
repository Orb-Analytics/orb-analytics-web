import type { LngLat } from '../geo'

const TILE = 256
const RAD = Math.PI / 180
const lonX = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z
const latY = (lat: number, z: number) => ((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2) * 2 ** z
const xLon = (x: number, z: number) => (x / 2 ** z) * 360 - 180
const yLat = (y: number, z: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / RAD

const cache = new Map<string, Promise<ImageBitmap | null>>()
function tile(url: string): Promise<ImageBitmap | null> {
  let hit = cache.get(url)
  if (!hit) {
    hit = fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then(createImageBitmap).catch(() => {
      cache.delete(url)
      return null
    })
    cache.set(url, hit)
    if (cache.size > 600) cache.delete(cache.keys().next().value!)
  }
  return hit
}

/** Draws satellite tiles onto a rotated, scaled canvas. Each tile gets its own affine fit, exact at its corners. */
export async function drawImagery(g: CanvasRenderingContext2D, corners: LngLat[], toPx: (p: LngLat) => [number, number], metersPerPx: number, template: string, maxzoom: number): Promise<number> {
  const lat = corners[0][1]
  const z = Math.max(3, Math.min(maxzoom, Math.ceil(Math.log2((156543.034 * Math.cos(lat * RAD)) / metersPerPx) - 0.3)))
  const xs = corners.map((c) => lonX(c[0], z))
  const ys = corners.map((c) => latY(c[1], z))
  const jobs: Promise<{ x: number; y: number; img: ImageBitmap | null }>[] = []
  for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
      const url = template.replace('{z}', String(z)).replace('{y}', String(y)).replace('{x}', String(x))
      jobs.push(tile(url).then((img) => ({ x, y, img })))
    }
  }
  let missing = 0
  for (const { x, y, img } of await Promise.all(jobs)) {
    if (!img) {
      missing++
      continue
    }
    const nw = toPx([xLon(x, z), yLat(y, z)])
    const ne = toPx([xLon(x + 1, z), yLat(y, z)])
    const sw = toPx([xLon(x, z), yLat(y + 1, z)])
    g.setTransform((ne[0] - nw[0]) / TILE, (ne[1] - nw[1]) / TILE, (sw[0] - nw[0]) / TILE, (sw[1] - nw[1]) / TILE, nw[0], nw[1])
    // Half a pixel of overlap hides seams between rotated tiles.
    g.drawImage(img, -0.5, -0.5, TILE + 1, TILE + 1)
  }
  g.resetTransform()
  return missing / jobs.length
}
