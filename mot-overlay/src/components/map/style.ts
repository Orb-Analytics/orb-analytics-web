import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'
import { SIGNS } from '../../lib/fdot/signs'
import { DETOUR_COLOR, DEVICE_COLOR, SEVERITY_COLOR, ZONE_COLOR } from '../../lib/palette'
import { arrowBoardCanvas, personCanvas, signCanvas } from '../../lib/signart'
import { IMAGERY, type LayerKey } from '../../state'

export const OVERLAY_SOURCES = ['zones', 'hatch', 'devices', 'signs', 'equipment', 'equipmentShapes', 'dimLines', 'dimLabels', 'edges', 'conflicts', 'detour'] as const
const BOLD = ['Noto Sans Bold']
const zoneColor = ['match', ['get', 'kind'], ...Object.entries(ZONE_COLOR).flat(), '#fff'] as unknown as ExpressionSpecification
const severityColor = ['match', ['get', 'severity'], ...Object.entries(SEVERITY_COLOR).flat(), '#444'] as unknown as ExpressionSpecification
const TAPERS = ['shoulder_taper', 'merge_taper', 'shift_taper', 'flagging_taper', 'tangent']
const ZONE_GROUPS: [LayerKey, string[]][] = [['tapers', TAPERS], ['buffer', ['buffer']], ['downstream', ['downstream_taper']], ['work', ['work']]]
/** Ground feet per pixel halve with every zoom level, so sizes given in feet grow by 2 per level. */
const feet = (atZ20: number, min: number): ExpressionSpecification => ['interpolate', ['exponential', 2], ['zoom'], 16, min, 18, Math.max(min + 0.8, atZ20 / 4), 20, Math.max(min + 2, atZ20), 22, atZ20 * 4]

const zoneLayers = ZONE_GROUPS.flatMap(([key, kinds]): LayerSpecification[] => {
  const filter = ['in', ['get', 'kind'], ['literal', kinds]] as ExpressionSpecification
  return [
    { id: `${key}:fill`, type: 'fill', source: 'zones', filter, paint: { 'fill-color': zoneColor, 'fill-opacity': 0.5 } },
    { id: `${key}:line`, type: 'line', source: 'zones', filter, paint: { 'line-color': zoneColor, 'line-width': 2 } },
  ]
})

/** Toggleable layers carry their group before the colon. */
const layers: LayerSpecification[] = [
  { id: 'esri', type: 'raster', source: 'esri' },
  { id: 'usgs', type: 'raster', source: 'usgs', layout: { visibility: 'none' } },
  {
    id: 'snap', type: 'line', source: 'streets', 'source-layer': 'transportation', minzoom: 11, layout: { visibility: 'none', 'line-cap': 'round' },
    filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor']]],
    paint: { 'line-color': '#00e5ff', 'line-width': 2, 'line-opacity': 0.75 },
  },
  { id: 'lanes:edge', type: 'line', source: 'edges', minzoom: 16, filter: ['==', ['get', 'kind'], 'edge'], paint: { 'line-color': '#fff', 'line-width': 1, 'line-opacity': 0.75 } },
  { id: 'lanes:lane', type: 'line', source: 'edges', minzoom: 17, filter: ['==', ['get', 'kind'], 'lane'], paint: { 'line-color': '#fff', 'line-width': 1, 'line-opacity': 0.75, 'line-dasharray': [6, 9] } },
  { id: 'detour:case', type: 'line', source: 'detour', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 8 } },
  { id: 'detour:ours', type: 'line', source: 'detour', filter: ['==', ['get', 'key'], 'ours'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': DETOUR_COLOR, 'line-width': 5 } },
  { id: 'detour:opposing', type: 'line', source: 'detour', filter: ['==', ['get', 'key'], 'opposing'], layout: { 'line-join': 'round' }, paint: { 'line-color': DETOUR_COLOR, 'line-width': 5, 'line-dasharray': [2, 1] } },
  ...zoneLayers,
  { id: 'work:hatch', type: 'line', source: 'hatch', minzoom: 16.5, paint: { 'line-color': '#7a0016', 'line-width': 1.4 } },
  {
    id: 'equipment:shape', type: 'fill', source: 'equipmentShapes',
    paint: { 'fill-color': ['match', ['get', 'kind'], 'barricade', '#d3182f', 'rumble', '#fff', '#ffd000'], 'fill-outline-color': '#111' },
  },
  { id: 'equipment:shapeline', type: 'line', source: 'equipmentShapes', filter: ['==', ['get', 'kind'], 'barricade'], paint: { 'line-color': '#d3182f', 'line-width': 3 } },
  { id: 'dims:line-case', type: 'line', source: 'dimLines', minzoom: 16, paint: { 'line-color': '#000', 'line-width': 3, 'line-opacity': 0.6 } },
  { id: 'dims:line', type: 'line', source: 'dimLines', minzoom: 16, paint: { 'line-color': '#fff', 'line-width': 1.4 } },
  {
    id: 'devices:dot', type: 'circle', source: 'devices', minzoom: 15,
    paint: { 'circle-color': DEVICE_COLOR, 'circle-radius': feet(5, 1.6), 'circle-stroke-color': '#fff', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 16, 0.4, 18, 1.4] },
  },
  {
    id: 'street-names', type: 'symbol', source: 'streets', 'source-layer': 'transportation_name', minzoom: 14.5,
    layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name'], ''], 'text-font': BOLD, 'text-size': 12, 'symbol-spacing': 420 },
    paint: { 'text-color': '#fff', 'text-halo-color': 'rgba(0,0,0,.8)', 'text-halo-width': 1.4 },
  },
  {
    id: 'dims:label', type: 'symbol', source: 'dimLabels', minzoom: 16.2, filter: ['any', ['==', ['get', 'row'], 1], ['>=', ['zoom'], 17]],
    layout: {
      'text-field': ['get', 'label'], 'text-font': BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 16, 11, 19, 15], 'text-rotate': ['get', 'angle'],
      'text-rotation-alignment': 'map', 'text-padding': 1, 'symbol-sort-key': ['get', 'row'],
    },
    paint: { 'text-color': '#fff', 'text-halo-color': '#000', 'text-halo-width': 2 },
  },
  {
    id: 'equipment:icon', type: 'symbol', source: 'equipment', filter: ['in', ['get', 'kind'], ['literal', ['arrow_board', 'flagger', 'officer']]],
    layout: {
      'icon-image': ['match', ['get', 'kind'], 'arrow_board', ['concat', 'arrow-', ['get', 'mode']], ['get', 'kind']], 'icon-allow-overlap': true, 'icon-ignore-placement': true,
      'icon-rotate': ['match', ['get', 'kind'], 'arrow_board', ['get', 'bearing'], 0], 'icon-rotation-alignment': 'map', 'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.55, 18, 1],
    },
  },
  { id: 'signs:dot', type: 'circle', source: 'signs', minzoom: 15, paint: { 'circle-radius': 3, 'circle-color': '#111', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } },
  {
    id: 'signs:icon', type: 'symbol', source: 'signs',
    layout: {
      'icon-image': ['get', 'code'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-offset': ['get', 'off'],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.45, 16.5, 1],
    },
  },
  {
    id: 'signs:code', type: 'symbol', source: 'signs', minzoom: 16.5,
    layout: { 'text-field': ['get', 'code'], 'text-font': BOLD, 'text-size': 11, 'text-offset': ['get', 'textOff'], 'text-optional': true },
    paint: { 'text-color': '#fff', 'text-halo-color': '#000', 'text-halo-width': 1.8 },
  },
  {
    id: 'conflicts:dot', type: 'circle', source: 'conflicts',
    paint: { 'circle-radius': ['case', ['get', 'on'], 15, 10.5], 'circle-color': severityColor, 'circle-stroke-color': '#fff', 'circle-stroke-width': ['case', ['get', 'on'], 3.5, 2] },
  },
  {
    id: 'conflicts:n', type: 'symbol', source: 'conflicts',
    layout: { 'text-field': ['get', 'n'], 'text-font': BOLD, 'text-size': 12, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#fff' },
  },
  { id: 'snap-dot', type: 'circle', source: 'cursor', paint: { 'circle-radius': 7, 'circle-color': '#00e5ff', 'circle-stroke-color': '#06282d', 'circle-stroke-width': 2 } },
  { id: 'snap-line', type: 'line', source: 'cursor', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#00e5ff', 'line-width': 4 } },
]

const empty = { type: 'FeatureCollection' as const, features: [] }

export function mapStyle(): StyleSpecification {
  const raster = (k: keyof typeof IMAGERY) => ({ type: 'raster' as const, tiles: [IMAGERY[k].url], tileSize: 256, maxzoom: IMAGERY[k].maxzoom, attribution: IMAGERY[k].credit })
  return {
    version: 8,
    glyphs: `${new URL('.', document.baseURI).href}fonts/{fontstack}/{range}.pbf`,
    sources: {
      esri: raster('esri'), usgs: raster('usgs'),
      streets: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenMapTiles © OpenStreetMap contributors' },
      ...Object.fromEntries(OVERLAY_SOURCES.map((id) => [id, { type: 'geojson' as const, data: empty, tolerance: 0, maxzoom: 20 }])),
      cursor: { type: 'geojson', data: empty },
    },
    layers,
  }
}

const SIGN_PX = 46

export function mapImages(): [string, ImageData][] {
  const px = (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
  return [
    ...Object.values(SIGNS).map((s): [string, ImageData] => [s.code, px(signCanvas(s.code, 2 * (s.shape === 'diamond' ? SIGN_PX : 30)))]),
    ['arrow-left', px(arrowBoardCanvas('left', 40))], ['arrow-right', px(arrowBoardCanvas('right', 40))],
    ['flagger', px(personCanvas('flagger', 48))], ['officer', px(personCanvas('officer', 48))],
  ]
}
