import { describe, expect, it } from 'vitest'
import { bufferLength, deviceSpacing, HALF, signSpacing, taperLength, THIRD } from '../src/lib/fdot/tables'

describe('Index 102-600 Sheet 1 tables', () => {
  it('Table 1: device spacing', () => {
    expect(deviceSpacing(45, 'cone')).toEqual({ taper: 25, tangent: 50 })
    expect(deviceSpacing(45, 'drum')).toEqual({ taper: 25, tangent: 50 })
    expect(deviceSpacing(50, 'cone')).toEqual({ taper: 25, tangent: 50 })
    expect(deviceSpacing(50, 'drum')).toEqual({ taper: 50, tangent: 100 })
  })
  it.each([[25, 125], [30, 180], [35, 245], [40, 320], [45, 540], [50, 600], [55, 660], [60, 720], [65, 780], [70, 840]])('Table 2: L at %i mph for a 12 ft lane', (mph, L) => {
    expect(taperLength(mph, 12).value).toBe(L)
  })
  it('Table 3: sign spacing X', () => {
    expect([25, 40, 45, 65].map((s) => signSpacing(s, false).value)).toEqual([200, 200, 500, 500])
    expect(signSpacing(70, true).value).toBe(1500)
  })
  it.each([[25, 155], [30, 200], [35, 250], [40, 305], [45, 360], [50, 425], [55, 495], [60, 570], [65, 645], [70, 730]])('Table 4: B at %i mph', (mph, B) => {
    expect(bufferLength(mph)).toBe(B)
  })
  it('fractions of L round up, never short', () => {
    expect(THIRD(540)).toBe(180)
    expect(THIRD(320)).toBe(107)
    expect(HALF(245)).toBe(123)
  })
})
