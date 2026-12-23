import type { Overlay } from './overlay'
import type { Layout, SiteConfig } from './fdot/types'
import { SIGNS } from './fdot/signs'
import { CITE, idx } from './fdot/tables'

export interface TakeoffRow { category: string; code: string; description: string; size: string; qty: number; unit: string; basis: string; cite: string }

/** Counts come from the placed overlay features, so the takeoff always equals what is drawn. */
export function buildTakeoff(layout: Layout, overlay: Overlay, config: SiteConfig): TakeoffRow[] {
  if (!layout.valid) return []
  const rows: TakeoffRow[] = []
  const signs = new Map<string, { qty: number; cites: Set<string>; stand: number; barricade: number }>()
  for (const f of overlay.signs.features) {
    const p = f.properties as { code: string; cite: string; mount: string }
    const row = signs.get(p.code) ?? { qty: 0, cites: new Set(), stand: 0, barricade: 0 }
    row.qty++
    row.cites.add(p.cite)
    if (p.mount === 'barricade') row.barricade++
    else row.stand++
    signs.set(p.code, row)
  }
  let stands = 0
  let posts = 0
  for (const [code, r] of signs) {
    const spec = SIGNS[code]
    const [w, h] = code === 'G20-2' && config.limitedAccess ? [48, 24] : spec.size
    stands += r.stand
    posts += r.stand * spec.posts
    rows.push({ category: 'Signs', code, description: spec.legend, size: `${w} x ${h} in`, qty: r.qty, unit: 'EA', basis: r.barricade ? 'Barricade mounted' : 'As placed', cite: [...r.cites].join('; ') })
  }
  const postMounted = config.duration === 'multi'
  if (postMounted && posts) rows.push({ category: 'Sign supports', code: 'U-POST', description: 'Steel U-channel sign post', size: '', qty: posts, unit: 'EA', basis: 'Work over one day: posts per sign from Table 7', cite: CITE.signSupports.ref })
  if (!postMounted && stands) rows.push({ category: 'Sign supports', code: 'STAND', description: 'Portable sign stand (APL)', size: '', qty: stands, unit: 'EA', basis: 'One per sign, work of one day or less', cite: CITE.signSupports.ref })

  if (layout.devices.length) {
    const cone = layout.device === 'cone'
    rows.push({ category: 'Channelizing devices', code: cone ? 'CONE-36' : 'DRUM', description: cone ? `Traffic cone, 36 in${config.night ? ', reflective collars' : ''}` : 'Plastic drum with ballast', size: cone ? '36 in' : '36 x 18 in', qty: layout.devices.length, unit: 'EA', basis: 'As placed at Table 1 maximum spacing', cite: CITE.table1.ref })
  }
  const count = (k: string) => layout.equipment.filter((e) => e.kind === k).length
  const add = (n: number, r: Omit<TakeoffRow, 'qty'>) => n > 0 && rows.push({ ...r, qty: n })
  add(count('arrow_board'), { category: 'Equipment', code: 'ARROW-BD', description: 'Advance warning arrow board, trailer mounted', size: '', unit: 'EA', basis: 'One per merging taper', cite: CITE.arrowBoards.ref })
  const barricades = count('barricade') + overlay.signs.features.filter((f) => String(f.properties?.code).startsWith('M4-10')).length
  add(barricades, { category: 'Equipment', code: 'BARR-III', description: 'Type III barricade', size: '6 ft', unit: 'EA', basis: 'Across the roadway at both ends, plus one at each detour point', cite: idx('600', 10, 'Channelizing Device Note 2').ref })
  add(count('rumble'), { category: 'Equipment', code: 'TRRS', description: 'Temporary raised rumble strip set, portable, 3 strips', size: '', unit: 'SET', basis: 'One set per approach', cite: idx('603', 1, 'Note 4').ref })
  add(count('flagger'), { category: 'Personnel', code: 'FLAGGER', description: 'Certified flagger with STOP/SLOW paddle', size: '', unit: 'EA', basis: 'One per approach, excludes relief', cite: idx('603', 1, 'Flagger symbol').ref })
  add(count('officer'), { category: 'Personnel', code: 'TCO', description: 'Traffic control officer', size: '', unit: 'EA', basis: 'One per approach', cite: idx('625', 1, 'Traffic Control Officer').ref })
  if (config.night) add(count('flagger'), { category: 'Equipment', code: 'LIGHT', description: 'Flagger station lighting', size: '', unit: 'EA', basis: 'Night work', cite: idx('600', 4, 'Flagger Stations').ref })
  return rows
}
