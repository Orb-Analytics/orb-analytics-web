import type { Feature } from 'geojson'
import { SEVERITY_COLOR, SEVERITY_NAME, ZONE_COLOR, DEVICE_COLOR, DETOUR_COLOR, SIGN_ORANGE } from '../palette'
import type { LngLat } from '../geo'
import type { Plan } from './plan'

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
/** KML colours are aabbggrr. */
const kmlColor = (hex: string, alpha = 'ff') => `${alpha}${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`
const coords = (list: LngLat[]) => list.map(([x, y]) => `${x.toFixed(7)},${y.toFixed(7)},0`).join(' ')
const ICON = 'http://maps.google.com/mapfiles/kml/'

const data = (fields: Record<string, unknown>) =>
  `<ExtendedData>${Object.entries(fields).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `<Data name="${esc(k)}"><value>${esc(v)}</value></Data>`).join('')}</ExtendedData>`
const mark = (name: string, style: string, fields: Record<string, unknown>, geometry: string) =>
  `<Placemark><name>${esc(name)}</name><styleUrl>#${style}</styleUrl>${data(fields)}${geometry}</Placemark>`
const pt = (f: Feature) => `<Point><coordinates>${coords([(f.geometry as GeoJSON.Point).coordinates as LngLat])}</coordinates></Point>`
const folder = (name: string, items: string[], open = 0) => `<Folder><name>${name}</name><open>${open}</open>\n${items.join('\n')}\n</Folder>`
const iconStyle = (id: string, icon: string, color: string, scale: number, label = 0.8) =>
  `<Style id="${id}"><IconStyle><color>${kmlColor(color)}</color><scale>${scale}</scale><Icon><href>${ICON}${icon}</href></Icon></IconStyle><LabelStyle><scale>${label}</scale></LabelStyle></Style>`

export function planKml(plan: Plan): string {
  const { overlay: o, project, layout, conflicts, notes } = plan
  const styles = [
    ...Object.entries(ZONE_COLOR).map(([k, c]) =>
      `<Style id="z-${k}"><LineStyle><color>${kmlColor(c)}</color><width>2</width></LineStyle><PolyStyle><color>${kmlColor(c, '80')}</color></PolyStyle></Style>`),
    `<Style id="detour"><LineStyle><color>${kmlColor(DETOUR_COLOR)}</color><width>5</width></LineStyle></Style>`,
    iconStyle('sign', 'shapes/open-diamond.png', SIGN_ORANGE, 1.1),
    iconStyle('arrow_board', 'shapes/arrow.png', '#ffd000', 1.1),
    iconStyle('flagger', 'shapes/man.png', '#c8f000', 1.1),
    iconStyle('officer', 'shapes/police.png', '#ffffff', 1.1),
    iconStyle('barricade', 'shapes/forbidden.png', '#ff4a4a', 0.9, 0),
    iconStyle('rumble', 'shapes/caution.png', '#ffffff', 0.9),
    iconStyle('device', 'shapes/placemark_circle.png', DEVICE_COLOR, 0.45, 0),
    ...Object.entries(SEVERITY_COLOR).map(([k, c]) => iconStyle(`c-${k}`, 'paddle/wht-blank.png', c, 0.9)),
  ]
  const zones = o.zones.features.map((f) => mark(`${f.properties!.label} (${f.properties!.length} ft)`, `z-${f.properties!.kind}`,
    { 'From station': f.properties!.from, 'To station': f.properties!.to, 'Length (ft)': f.properties!.length },
    `<Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>${coords(f.geometry.coordinates[0] as LngLat[])}</coordinates></LinearRing></outerBoundaryIs></Polygon>`))
  zones.push(...o.detour.features.map((f) => mark(f.properties!.key === 'ours' ? `Detour, ${plan.direction}` : 'Detour, opposing direction', 'detour', {},
    `<LineString><tessellate>1</tessellate><coordinates>${coords(f.geometry.coordinates as LngLat[])}</coordinates></LineString>`)))
  const signs = o.signs.features.map((f) => mark(f.properties!.code, 'sign', { Legend: f.properties!.legend, Station: f.properties!.station, Source: f.properties!.cite }, pt(f)))
  const equipment = o.equipment.features.map((f) => mark(f.properties!.label, f.properties!.kind, { Station: f.properties!.station, Source: f.properties!.cite }, pt(f)))
  const name = layout.device === 'cone' ? 'Cone' : 'Drum'
  const devices = o.devices.features.map((f, i) => mark(`${name} ${i + 1}`, 'device', { Station: f.properties!.station }, pt(f)))
  const flags = conflicts.map((c, i) => mark(`${i + 1}. ${c.name}`, `c-${c.severity}`,
    { Station: c.station, Zone: c.zone, Severity: SEVERITY_NAME[c.severity], 'What to check': c.advice, 'Field note': notes[c.id] ?? '' }, pt(o.conflicts.features[i])))

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(project.name || 'MOT plan')}</name>
<description>${esc([project.location, `FDOT Standard Plans FY 2026-27, Index ${layout.index.index}, ${layout.index.sheet}`, project.certificate && `MOT certificate ${project.certificate}`, project.date].filter(Boolean).join(' | '))}</description>
${styles.join('\n')}
${[folder('Zones', zones, 1), folder('Signs', signs), folder('Arrow Board/Flaggers', equipment), folder('Channelizing Devices', devices), folder('Conflicts', flags, 1)].join('\n')}
</Document></kml>
`
}
