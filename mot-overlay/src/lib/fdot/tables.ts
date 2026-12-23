/**
 * Values transcribed from FDOT Standard Plans FY 2026-27, Index 102-600 Sheet 1 of 11, and cross-checked
 * against the FDOT "102 Series Tables" quick reference sheet. tests/tables.test.ts pins them.
 */
const PDF = 'https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2027/idx/102-'
const MUTCD = 'https://mutcd.fhwa.dot.gov/pdfs/11th_Edition/part6.pdf'

export interface Citation {
  /** Short form shown beside each number, e.g. "102-600 Sh 1, Table 2". */
  ref: string
  url: string
}

export const idx = (index: string, sheet: number, detail: string): Citation => ({
  ref: `Index 102-${index} Sh ${sheet}, ${detail}`,
  url: `${PDF}${index}.pdf#page=${sheet}`,
})
export const mutcd = (detail: string): Citation => ({ ref: `MUTCD 11th Ed., ${detail}`, url: MUTCD })
export const input = (detail: string): Citation => ({ ref: detail, url: '' })

export const CITE = {
  table1: idx('600', 1, 'Table 1'),
  table2: idx('600', 1, 'Table 2'),
  table3: idx('600', 1, 'Table 3'),
  table4: idx('600', 1, 'Table 4'),
  shoulder4ft: idx('600', 7, 'Channelizing Devices'),
  signSupports: idx('600', 5, 'Note 1 & Table 7'),
  arrowBoards: idx('600', 7, 'Advance Warning Arrow Boards'),
  sideRoads: idx('600', 4, 'Intersecting Road Signing'),
  cones: idx('600', 10, 'Channelizing Device Note 8'),
}

export type DeviceType = 'cone' | 'drum'

export function deviceSpacing(speed: number, device: DeviceType) {
  if (device === 'drum' && speed >= 50) return { taper: 50, tangent: 100 }
  return { taper: 25, tangent: 50 }
}

export function taperLength(speed: number, width: number): { value: number; formula: string } {
  return speed <= 40
    ? { value: Math.ceil((width * speed * speed) / 60 - 1e-9), formula: `L = WS²/60 = ${width} × ${speed}² / 60` }
    : { value: Math.ceil(width * speed - 1e-9), formula: `L = WS = ${width} × ${speed}` }
}

export function signSpacing(speed: number, limitedAccess: boolean) {
  if (limitedAccess) return { value: 1500, row: 'Limited access roadways' }
  return speed <= 40
    ? { value: 200, row: 'Arterials and collectors, work zone speed ≤ 40 mph' }
    : { value: 500, row: 'Arterials and collectors, work zone speed ≥ 45 mph' }
}

export const BUFFER_TABLE: Record<number, number> = {
  25: 155, 30: 200, 35: 250, 40: 305, 45: 360, 50: 425, 55: 495, 60: 570, 65: 645, 70: 730,
}
export const MIN_BUFFER = 155

export function bufferLength(speed: number): number {
  const row = Math.min(70, Math.max(25, Math.ceil(speed / 5) * 5))
  return BUFFER_TABLE[row]
}

export const THIRD = (L: number) => Math.ceil(L / 3 - 1e-9)
export const HALF = (L: number) => Math.ceil(L / 2 - 1e-9)
