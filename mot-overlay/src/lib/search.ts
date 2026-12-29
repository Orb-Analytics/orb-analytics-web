import type { LngLat } from './geo'

export interface Place { label: string; key?: string; coord?: LngLat }

const GEOCODER = 'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer'
const FLORIDA = '-87.7,24.3,-79.8,31.1'

export function parseCoordinates(q: string): LngLat | null {
  const m = q.trim().match(/^(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)$/)
  if (!m) return null
  const [lat, lon] = [Number(m[1]), Number(m[2])]
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lon, lat] : null
}

async function get<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${GEOCODER}/${path}?${new URLSearchParams({ f: 'json', searchExtent: FLORIDA, countryCode: 'USA', ...params })}`, { signal })
  if (!res.ok) throw new Error(`Address search answered ${res.status}`)
  return res.json()
}

export async function suggest(q: string, signal?: AbortSignal): Promise<Place[]> {
  const at = parseCoordinates(q)
  if (at) return [{ label: `Go to ${at[1]}, ${at[0]}`, coord: at }]
  const { suggestions = [] } = await get<{ suggestions?: { text: string; magicKey: string }[] }>('suggest', { text: q, maxSuggestions: '6' }, signal)
  return suggestions.map((s) => ({ label: s.text.replace(/, USA$/, ''), key: s.magicKey }))
}

export async function locate(p: Place): Promise<LngLat> {
  if (p.coord) return p.coord
  const { candidates = [] } = await get<{ candidates?: { location: { x: number; y: number } }[] }>('findAddressCandidates', { SingleLine: p.label, ...(p.key && { magicKey: p.key }), maxLocations: '1' })
  if (!candidates.length) throw new Error('No match in Florida. Try a street address or an intersection.')
  return [candidates[0].location.x, candidates[0].location.y]
}
