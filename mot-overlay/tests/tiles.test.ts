import { describe, expect, it } from 'vitest'
import { readLayers } from '../src/lib/road/tiles'

type Row = [Record<string, string | number>, [number, number][]]
const layer = (rows: Row[]) => ({
  length: rows.length,
  feature: (i: number) => ({ type: 2, properties: rows[i][0], loadGeometry: () => [rows[i][1].map(([x, y]) => ({ x, y }))] }),
})
const read = (roads: Row[], names: Row[] = []) => readLayers({ transportation: layer(roads), transportation_name: layer(names) })

describe('street tiles as the backup road source', () => {
  it('names each street along its length, not from whichever name is close at a crossing', () => {
    const [main] = read(
      [[{ class: 'primary', oneway: 1 }, [[100, 1000], [500, 1000], [900, 1000]]]],
      [[{ class: 'minor', name: 'Cross St' }, [[500, 900], [500, 1100]]], [{ class: 'primary', name: 'Main Ave', ref: '92' }, [[0, 1000], [1000, 1000]]]],
    )
    expect(main.tags).toEqual({ highway: 'primary', oneway: 'yes', name: 'Main Ave', ref: '92' })
  })

  it('splits a joined line where the street name changes', () => {
    const lines = read(
      [[{ class: 'minor' }, [[100, 100], [100, 500], [100, 900]]]],
      [[{ class: 'minor', name: 'First' }, [[100, 100], [100, 500]]], [{ class: 'minor', name: 'Second' }, [[100, 500], [100, 900]]]],
    )
    expect(lines.map((l) => [l.tags.name, l.pts.length])).toEqual([['First', 2], ['Second', 2]])
  })

  it('shares a vertex where a driveway ends on a straight road', () => {
    const [road] = read([[{ class: 'primary' }, [[100, 1000], [900, 1000]]], [{ class: 'service', service: 'driveway' }, [[400, 1000], [400, 1100]]]])
    expect(road.pts).toContainEqual([400, 1000])
  })

  it('turns a reversed one-way line into travel order and cuts lines at the tile edge', () => {
    const [line] = read([[{ class: 'primary', oneway: -1 }, [[4000, 50], [4160, 50]]]])
    expect(line.pts).toEqual([[4096, 50], [4000, 50]])
  })
})
