import type { ZoneKind } from './fdot/types'
import type { Severity } from './conflicts'

/** Zone colours shared by the map, the PDF and the KML so every output reads the same way. */
export const ZONE_COLOR: Record<ZoneKind, string> = {
  shoulder_taper: '#ffb15c', merge_taper: '#ff7a00', shift_taper: '#ff7a00', flagging_taper: '#ff7a00', tangent: '#ffb15c',
  buffer: '#ffe14d', work: '#ff3b5c', downstream_taper: '#35d0ba',
}
export const SEVERITY_COLOR: Record<Severity, string> = { high: '#d3182f', medium: '#b35900', low: '#4a5560' }
export const SEVERITY_NAME: Record<Severity, string> = { high: 'High', medium: 'Check', low: 'Note' }
export const SIGN_ORANGE = '#ff8a1f'
export const DEVICE_COLOR = '#ff5a00'
export const DETOUR_COLOR = '#c04bff'
