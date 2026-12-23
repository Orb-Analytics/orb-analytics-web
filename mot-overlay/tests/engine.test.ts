import { describe, expect, it } from 'vitest'
import { closureOptions, computeLayout } from '../src/lib/fdot/engine'
import type { Layout, SiteConfig } from '../src/lib/fdot/types'
import { DIVIDED, TWO_LANE } from './helpers'

const zone = (l: Layout, kind: string) => l.zones.filter((z) => z.kind === kind).map((z) => [z.s0, z.s1])
const signs = (l: Layout, facing = 1) => l.signs.filter((s) => s.facing === facing && s.side === (facing === 1 ? 'right' : 'left')).map((s) => [s.code, s.s])

describe('Index 102-613, one outside lane closed at 45 mph', () => {
  const day = computeLayout(DIVIDED, 290)
  it('lays the zones end to end', () => {
    expect(zone(day, 'shoulder_taper')).toEqual([[-1080, -900]])
    expect(zone(day, 'merge_taper')).toEqual([[-900, -360]])
    expect(zone(day, 'buffer')).toEqual([[-360, 0]])
    expect(zone(day, 'work')).toEqual([[0, 290]])
    expect(zone(day, 'downstream_taper')).toEqual([[290, 390]])
  })
  it('drops the optional signs at 24 hours or less, and signs both sides when divided', () => {
    expect(signs(day)).toEqual([['W20-1F', -2400], ['W20-5R', -1900], ['W4-2R', -1400]])
    expect(day.signs).toHaveLength(6)
    expect(computeLayout({ ...DIVIDED, median: 'undivided' }, 290).signs).toHaveLength(3)
  })
  it('adds SPEEDING FINES DOUBLED, SHOULDER CLOSED and END ROAD WORK over 24 hours', () => {
    const multi = computeLayout({ ...DIVIDED, duration: 'multi' }, 290)
    expect(signs(multi).map(([c]) => c)).toEqual(['W20-1F', 'TTC-011A-25', 'W21-5aR', 'W20-5R', 'W4-2R', 'G20-2'])
    expect(multi.signs.find((s) => s.code === 'G20-2')!.s).toBe(290 + 500)
    expect(multi.device).toBe('drum')
  })
  it('never exceeds the maximum device spacing', () => {
    for (const speed of [30, 45, 50, 65]) for (const device of ['cone', 'drum'] as const) for (const W of [10, 137, 290, 1003]) {
      const l = computeLayout({ ...DIVIDED, postedSpeed: speed, device }, W)
      const wide = device === 'drum' && speed >= 50
      const at = (k: string[]) => l.zones.filter((z) => k.includes(z.kind))
      for (const [kinds, max] of [[['merge_taper'], wide ? 50 : 25], [['buffer', 'work'], wide ? 100 : 50]] as const) {
        for (const z of at([...kinds])) {
          const s = l.devices.filter((d) => d.s >= z.s0 - 0.6 && d.s <= z.s1 + 0.6).map((d) => d.s).sort((a, b) => a - b)
          expect(s[0]).toBeCloseTo(z.s0)
          expect(s[s.length - 1]).toBeCloseTo(z.s1)
          s.slice(1).forEach((v, i) => expect(v - s[i]).toBeLessThanOrEqual(max + 1e-6))
        }
      }
    }
  })
  it('mirrors for the inside lane', () => {
    const inside = computeLayout({ ...DIVIDED, closure: 'inside', shoulderLeft: 5 }, 290)
    expect(signs(inside).map(([c]) => c)).toEqual(['W20-1F', 'W20-5L', 'W4-2L'])
    expect(inside.equipment[0].mode).toBe('right')
    expect(inside.devices.every((d) => d.d <= inside.edges.left + 12 + 1e-6)).toBe(true)
  })
  it('separates the tapers of a double closure by 2L', () => {
    const two = computeLayout({ ...DIVIDED, lanesClosed: 2 }, 290)
    expect(zone(two, 'merge_taper')).toEqual([[-2520, -1980], [-900, -360]])
    expect(two.equipment.filter((e) => e.kind === 'arrow_board')).toHaveLength(2)
    expect(two.signs.filter((s) => s.code === 'W4-2R').map((s) => s.s)).toContain(-900 - 540)
  })
  it('allows the 60 minute exception only when asked and only up to 45 mph', () => {
    const short: SiteConfig = { ...DIVIDED, duration: 'short', omitArrowAndBuffer: true }
    expect(computeLayout(short, 100).equipment).toHaveLength(0)
    expect(zone(computeLayout(short, 100), 'buffer')).toEqual([])
    expect(computeLayout({ ...short, postedSpeed: 50 }, 100).equipment).toHaveLength(1)
    expect(computeLayout({ ...short, duration: 'day' }, 100).equipment).toHaveLength(1)
  })
  it('omits the shoulder taper under 4 ft', () => {
    expect(zone(computeLayout({ ...DIVIDED, shoulderRight: 3.5 }, 290), 'shoulder_taper')).toEqual([])
  })
  it('refuses to close every lane', () => {
    expect(computeLayout({ ...DIVIDED, lanesClosed: 3 }, 290).valid).toBe(false)
  })
})

describe('Index 102-613 Sheet 4, lane shift', () => {
  it('uses one double reverse curve pair when T is under 600 ft', () => {
    const short = computeLayout({ ...DIVIDED, closure: 'lane_shift' }, 200)
    const long = computeLayout({ ...DIVIDED, closure: 'lane_shift' }, 400)
    expect(short.signs.some((s) => s.code === 'W24-1aR')).toBe(true)
    expect(long.signs.filter((s) => s.code.startsWith('W1-4b'))).toHaveLength(4)
    expect(zone(short, 'merge_taper')).toEqual([[-360 - 4 * 540, -360 - 3 * 540]])
  })
})

describe('Index 102-603, two-lane flagging', () => {
  const l = computeLayout(TWO_LANE, 200)
  it('places both flaggers and signs both approaches', () => {
    expect(l.equipment.filter((e) => e.kind === 'flagger').map((e) => e.s)).toEqual([-460, 200 + 100 + 250])
    expect(signs(l).map(([c]) => c)).toEqual(['W20-1F', 'W21-5aR', 'W20-4', 'W20-7A'])
    expect(signs(l, -1).map(([c]) => c)).toEqual(['W20-7A', 'W20-4', 'W20-1F'])
  })
  it('requires rumble strips only at 55 mph and up for more than 60 minutes', () => {
    const count = (c: Partial<SiteConfig>) => computeLayout({ ...TWO_LANE, ...c }, 200).equipment.filter((e) => e.kind === 'rumble').length
    expect(count({ postedSpeed: 55 })).toBe(2)
    expect(count({ postedSpeed: 50 })).toBe(0)
    expect(count({ postedSpeed: 55, duration: 'short' })).toBe(0)
  })
  it('is offered only on two-lane, two-way roads', () => {
    expect(closureOptions(TWO_LANE).flagging).toBeNull()
    expect(closureOptions(DIVIDED).flagging).not.toBeNull()
    expect(closureOptions(TWO_LANE).outside).not.toBeNull()
  })
})

describe('full closure', () => {
  it('measures the advance series from where the detour leaves', () => {
    const l = computeLayout({ ...DIVIDED, closure: 'full' }, 300, { ours: -1500, opposing: 2000 })
    expect(l.signs.filter((s) => s.code === 'W20-3' && s.facing === 1).map((s) => s.s)).toEqual([-2000, -2000])
    expect(l.signs.filter((s) => s.code === 'W20-3' && s.facing === -1).map((s) => s.s)).toEqual([2500, 2500])
    expect(l.notices.some((n) => n.level === 'warn' && n.text.includes('project-specific'))).toBe(true)
  })
  it('uses Index 102-625 for brief daytime stoppages only', () => {
    const brief: SiteConfig = { ...DIVIDED, closure: 'full', briefStoppage: true, duration: 'short' }
    expect(computeLayout(brief, 100).index.index).toBe('102-625')
    expect(computeLayout({ ...brief, night: true }, 100).notices.some((n) => n.level === 'error')).toBe(true)
  })
})

it('cites a source for every calculated number', () => {
  const cases: SiteConfig[] = [DIVIDED, { ...DIVIDED, duration: 'multi', night: true }, { ...DIVIDED, closure: 'inside', lanesClosed: 2 }, { ...DIVIDED, closure: 'lane_shift' }, { ...DIVIDED, closure: 'full' }, TWO_LANE, { ...TWO_LANE, postedSpeed: 60 }]
  for (const c of cases) {
    const l = computeLayout(c, 300)
    expect(l.valid).toBe(true)
    for (const k of l.calcs) expect(k.cites.length, k.id).toBeGreaterThan(0)
    for (const s of l.signs) expect(s.cite.ref).toMatch(/Index 102-|MUTCD/)
  }
})
