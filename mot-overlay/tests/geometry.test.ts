import geodesic from 'geographiclib-geodesic'
import { describe, expect, it } from 'vitest'
import { Alignment, FT_PER_M, type LngLat } from '../src/lib/geo'
import { computeLayout } from '../src/lib/fdot/engine'
import { Projector } from '../src/lib/overlay'
import { sample } from './helpers'

const feet = (a: LngLat, b: LngLat) => geodesic.Geodesic.WGS84.Inverse(a[1], a[0], b[1], b[0]).s12! * FT_PER_M

describe('true-to-scale geometry against GeographicLib', () => {
  it('keeps taper and offset distances within an inch or two on the sample road', () => {
    const { site, config, workStart } = sample()
    const p = new Projector(site.alignment, workStart)
    const l = computeLayout(config, 290)
    // Hillsborough is straight here, so chord and arc length agree.
    expect(Math.abs(feet(p.at(-900, 0), p.at(-360, 0)) - 540)).toBeLessThan(0.3)
    expect(Math.abs(feet(p.at(0, l.edges.right), p.at(0, l.edges.right - 12)) - 12)).toBeLessThan(0.05)
    expect(Math.abs(feet(p.at(-2400, 0), p.at(390, 0)) - 2790)).toBeLessThan(3)
  })
  it('follows a curve: device spacing holds along the arc', () => {
    const R = 800 / FT_PER_M
    const c: LngLat = [-82.4, 28]
    const arc = Array.from({ length: 13 }, (_, i): LngLat => {
      const q = geodesic.Geodesic.WGS84.Direct(c[1], c[0], i * 10, R)
      return [q.lon2!, q.lat2!]
    })
    const a = new Alignment(arc)
    const step = feet(a.offset(500, 0), a.offset(525, 0))
    expect(Math.abs(step - 25)).toBeLessThan(0.3)
    // Travelling clockwise the centre is on the right, so a right offset shortens the radius.
    expect(Math.abs(feet(c, a.offset(700, 50)) - 750)).toBeLessThan(6)
    expect(Math.abs(a.length - (800 * 120 * Math.PI) / 180)).toBeLessThan(12)
  })
  it('projects a placed point back to its station', () => {
    const { alignment } = sample().site
    const q = alignment.project(alignment.offset(4321, -17))
    expect(q.ch).toBeCloseTo(4321, 0)
    expect(q.d).toBeCloseTo(-17, 0)
  })
})
