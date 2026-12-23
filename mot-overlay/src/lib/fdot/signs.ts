export type SignShape = 'diamond' | 'rect'
export type SignSymbol = 'laneEndsRight' | 'laneEndsLeft' | 'reverseRight' | 'reverseLeft' | 'doubleReverseRight' | 'doubleReverseLeft' | 'arrowRight' | 'arrowLeft'

export interface SignSpec {
  code: string
  legend: string
  lines?: string[]
  symbol?: SignSymbol
  shape: SignShape
  /** Panel size in inches, width × height. */
  size: [number, number]
  color: 'orange' | 'white'
  /** Steel U-channel posts per Index 102-600 Table 7; 0 when mounted on a Type III barricade. */
  posts: number
}

const D: Pick<SignSpec, 'shape' | 'size' | 'color' | 'posts'> = { shape: 'diamond', size: [48, 48], color: 'orange', posts: 2 }

const list: SignSpec[] = [
  { code: 'W20-1F', legend: 'ROAD WORK AHEAD', lines: ['ROAD', 'WORK', 'AHEAD'], ...D },
  { code: 'W21-7', legend: 'UTILITY WORK AHEAD', lines: ['UTILITY', 'WORK', 'AHEAD'], ...D },
  { code: 'W20-5R', legend: 'RIGHT LANE CLOSED AHEAD', lines: ['RIGHT LANE', 'CLOSED', 'AHEAD'], ...D },
  { code: 'W20-5L', legend: 'LEFT LANE CLOSED AHEAD', lines: ['LEFT LANE', 'CLOSED', 'AHEAD'], ...D },
  { code: 'W20-5aR', legend: 'RIGHT LANES CLOSED AHEAD', lines: ['RIGHT', 'LANES', 'CLOSED', 'AHEAD'], ...D },
  { code: 'W20-5aL', legend: 'LEFT LANES CLOSED AHEAD', lines: ['LEFT', 'LANES', 'CLOSED', 'AHEAD'], ...D },
  { code: 'W4-2R', legend: 'RIGHT LANE ENDS (symbol)', symbol: 'laneEndsRight', ...D },
  { code: 'W4-2L', legend: 'LEFT LANE ENDS (symbol)', symbol: 'laneEndsLeft', ...D },
  { code: 'W21-5aR', legend: 'RIGHT SHOULDER CLOSED', lines: ['RIGHT', 'SHOULDER', 'CLOSED'], ...D },
  { code: 'W21-5aL', legend: 'LEFT SHOULDER CLOSED', lines: ['LEFT', 'SHOULDER', 'CLOSED'], ...D },
  { code: 'W20-4', legend: 'ONE LANE ROAD AHEAD', lines: ['ONE LANE', 'ROAD', 'AHEAD'], ...D },
  { code: 'W20-7A', legend: 'FLAGGER AHEAD', lines: ['FLAGGER', 'AHEAD'], ...D },
  { code: 'TTC-010-25', legend: 'RUMBLE STRIPS AHEAD', lines: ['RUMBLE', 'STRIPS', 'AHEAD'], ...D },
  { code: 'W3-4', legend: 'BE PREPARED TO STOP', lines: ['BE', 'PREPARED', 'TO STOP'], ...D },
  { code: 'W1-4bR', legend: 'REVERSE CURVE, 2 LANES RIGHT (symbol)', symbol: 'reverseRight', ...D },
  { code: 'W1-4bL', legend: 'REVERSE CURVE, 2 LANES LEFT (symbol)', symbol: 'reverseLeft', ...D },
  { code: 'W24-1aR', legend: 'DOUBLE REVERSE CURVE RIGHT (symbol)', symbol: 'doubleReverseRight', ...D },
  { code: 'W24-1aL', legend: 'DOUBLE REVERSE CURVE LEFT (symbol)', symbol: 'doubleReverseLeft', ...D },
  { code: 'W20-2A', legend: 'DETOUR AHEAD', lines: ['DETOUR', 'AHEAD'], ...D },
  { code: 'W20-3', legend: 'ROAD CLOSED AHEAD', lines: ['ROAD', 'CLOSED', 'AHEAD'], ...D },
  { code: 'TTC-011A-25', legend: 'SPEEDING FINES DOUBLED WHEN WORKERS PRESENT', lines: ['SPEEDING FINES', 'DOUBLED', 'WHEN WORKERS', 'PRESENT'], shape: 'rect', size: [72, 48], color: 'white', posts: 3 },
  { code: 'G20-2', legend: 'END ROAD WORK', lines: ['END', 'ROAD WORK'], shape: 'rect', size: [36, 18], color: 'orange', posts: 1 },
  { code: 'R11-2', legend: 'ROAD CLOSED', lines: ['ROAD', 'CLOSED'], shape: 'rect', size: [48, 30], color: 'white', posts: 0 },
  { code: 'R11-4', legend: 'ROAD CLOSED TO THRU TRAFFIC', lines: ['ROAD CLOSED', 'TO', 'THRU TRAFFIC'], shape: 'rect', size: [60, 30], color: 'white', posts: 0 },
  { code: 'M4-10R', legend: 'DETOUR (right arrow)', lines: ['DETOUR'], symbol: 'arrowRight', shape: 'rect', size: [48, 18], color: 'orange', posts: 0 },
  { code: 'M4-10L', legend: 'DETOUR (left arrow)', lines: ['DETOUR'], symbol: 'arrowLeft', shape: 'rect', size: [48, 18], color: 'orange', posts: 0 },
  { code: 'M4-9R', legend: 'DETOUR TURN RIGHT', lines: ['DETOUR'], symbol: 'arrowRight', shape: 'rect', size: [30, 24], color: 'orange', posts: 1 },
  { code: 'M4-9L', legend: 'DETOUR TURN LEFT', lines: ['DETOUR'], symbol: 'arrowLeft', shape: 'rect', size: [30, 24], color: 'orange', posts: 1 },
  { code: 'M4-8a', legend: 'END DETOUR', lines: ['END', 'DETOUR'], shape: 'rect', size: [24, 18], color: 'orange', posts: 1 },
]

export const SIGNS: Record<string, SignSpec> = Object.fromEntries(list.map((s) => [s.code, s]))
