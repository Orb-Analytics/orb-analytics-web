import { describe, expect, it } from 'vitest'
import streets from '../src/data/sample-streets.json'
import { clearingShifts, findConflicts } from '../src/lib/conflicts'
import { computeDetours } from '../src/lib/detour'
import { takeoffCsv } from '../src/lib/export/csv'
import { planKml } from '../src/lib/export/kml'
import type { Plan } from '../src/lib/export/plan'
import { planStrips } from '../src/lib/export/pdf'
import { computeLayout } from '../src/lib/fdot/engine'
import type { SiteConfig } from '../src/lib/fdot/types'
import { compass, dist } from '../src/lib/geo'
import { buildOverlay, Projector } from '../src/lib/overlay'
import type { OsmNet } from '../src/lib/road/network'
import { sideStreetSigns } from '../src/lib/sidestreets'
import { flipSite } from '../src/lib/site'
import { buildTakeoff } from '../src/lib/takeoff'
import { sample, START } from './helpers'

function plan(patch: Partial<SiteConfig> = {}, length = 290): Plan {
  const { site, config: base, workStart } = sample()
  const config = { ...base, ...patch }
  const layout = computeLayout(config, length)
  const projector = new Projector(site.alignment, workStart)
  const conflicts = findConflicts(site, [], layout, config, workStart)
  const sideSigns = sideStreetSigns(site, [], layout, config, workStart)
  const overlay = buildOverlay(projector, layout, config, conflicts, sideSigns, null)
  return {
    site, config, layout, projector, conflicts, sideSigns, overlay, detours: null, takeoff: buildTakeoff(layout, overlay, config), direction: 'WB',
    project: { name: 'A & B <test>', location: 'Tampa', date: '2026-12-23', certificate: '123', contractor: '', preparedBy: '' }, notes: { [conflicts[0]?.id]: 'Flag "exit" & hold' }, imagery: { url: '', maxzoom: 20, credit: '' },
  }
}

describe('Tampa sample', () => {
  it('reads as the brief says: 45 mph, 6-lane divided, westbound', () => {
    const { config, site, workStart, sources } = sample()
    expect(config).toMatchObject({ postedSpeed: 45, lanes: 3, opposingLanes: 3, median: 'divided', closure: 'outside' })
    expect(sources.postedSpeed).toBe('FDOT')
    expect(compass(site.alignment.bearing(workStart))).toBe('WB')
    expect(plan().layout.index).toMatchObject({ index: '102-613', sheet: 'Sheet 1 of 5' })
  })
  it('finds each required kind of conflict', () => {
    const { conflicts } = plan()
    expect(new Set(conflicts.map((c) => c.kind))).toEqual(new Set(['side_street', 'driveway', 'median_opening', 'crosswalk']))
    expect(conflicts.find((c) => c.kind === 'driveway' && c.zoneKind === 'work')?.severity).toBe('high')
    expect(conflicts.find((c) => c.kind === 'crosswalk')?.zoneKind).toBe('downstream_taper')
    expect(conflicts.map((c) => c.name)).toEqual(expect.arrayContaining(['North McKay Avenue', 'North Forest Hills Drive', 'Park Place']))
  })
  it('clears a conflict when the work zone takes the suggested shift', () => {
    const { conflicts, layout, site, config } = plan()
    const { workStart } = sample()
    for (const c of conflicts) for (const by of Object.values(clearingShifts(c, layout)))
      expect(findConflicts(site, [], layout, config, workStart + by).some((x) => x.id === c.id), `${c.name} by ${by}`).toBe(false)
  })
  it('signs side streets only for work over 60 minutes, off the main road', () => {
    expect(plan({ duration: 'short' }).sideSigns).toHaveLength(0)
    const p = plan()
    expect(p.sideSigns.length).toBeGreaterThan(2)
    for (const s of p.sideSigns) expect(Math.abs(p.site.alignment.project(s.coord).d)).toBeGreaterThan(70)
  })
  it('flips to the eastbound carriageway', () => {
    const { site } = sample()
    const eb = flipSite(site, START)!
    const ch = eb.alignment.project(START).ch
    expect(compass(eb.alignment.bearing(ch))).toBe('EB')
    expect(dist(eb.alignment.at(ch).p, eb.alignment.frame.toXY(START))).toBeGreaterThan(30)
  })
  it('routes a detour around a full closure in both directions without touching it', () => {
    const { site, workStart } = sample()
    const layout = computeLayout(plan({ closure: 'full' }).config, 290)
    const d = computeDetours(site, streets as unknown as OsmNet, workStart, layout.closed)
    for (const r of [d.ours, d.opposing]) {
      expect(r).not.toBeNull()
      expect(r!.streets.length).toBeGreaterThan(0)
      for (const c of r!.path) {
        const q = site.alignment.project(c)
        expect(q.ch > workStart + layout.closed[0] && q.ch < workStart + layout.closed[1] && Math.abs(q.d) < 100).toBe(false)
      }
    }
    expect(d.ours!.leaveCh).toBeLessThan(workStart + layout.closed[0])
    expect(d.opposing!.leaveCh).toBeGreaterThan(workStart + layout.closed[1])
  })
})

describe('exports', () => {
  it('counts exactly what is drawn', () => {
    for (const patch of [{}, { duration: 'multi' as const }, { closure: 'inside' as const, lanesClosed: 2 }, { closure: 'full' as const }]) {
      const p = plan(patch)
      const qty = (test: (code: string, cat: string) => boolean) => p.takeoff.filter((r) => test(r.code, r.category)).reduce((a, r) => a + r.qty, 0)
      expect(qty((_, c) => c === 'Signs')).toBe(p.overlay.signs.features.length)
      expect(qty((_, c) => c === 'Channelizing devices')).toBe(p.overlay.devices.features.length)
      expect(qty((c) => c === 'ARROW-BD')).toBe(p.layout.equipment.filter((e) => e.kind === 'arrow_board').length)
    }
  })
  it('writes one CSV row per line item', () => {
    const p = plan()
    const lines = takeoffCsv(p.takeoff).trim().split('\r\n')
    expect(lines).toHaveLength(p.takeoff.length + 1)
    expect(lines.find((l) => l.includes('"CONE-36"'))).toContain(`,${p.layout.devices.length},"EA"`)
    expect(takeoffCsv([{ category: '=1+1', code: 'a"b', description: '', size: '', qty: 1, unit: '', basis: '', cite: '' }])).toContain(`"'=1+1","a""b"`)
  })
  it('writes KML with the five folders and escaped text', () => {
    const p = plan()
    const kml = planKml(p)
    const folders = [...kml.matchAll(/<Folder><name>(.*?)<\/name>([\s\S]*?)<\/Folder>/g)].map((m) => [m[1], m[2].split('<Placemark>').length - 1])
    expect(folders).toEqual([['Zones', p.layout.zones.length], ['Signs', p.overlay.signs.features.length], ['Arrow Board/Flaggers', 1], ['Channelizing Devices', p.layout.devices.length], ['Conflicts', p.conflicts.length]])
    expect(kml).not.toMatch(/<test>|& B/)
  })
  it('splits long closures into strips that still fit at 1 inch = 50 feet', () => {
    const s = planStrips(-1110, 420)
    expect(s).toMatchObject({ scale: 50, perSheet: 2 })
    expect(s.ranges).toHaveLength(2)
    expect(s.ranges[0][1]).toBe(s.ranges[1][0])
    expect(planStrips(0, 400).ranges).toHaveLength(1)
  })
})
