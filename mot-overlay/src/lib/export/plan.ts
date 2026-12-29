import type { Conflict } from '../conflicts'
import type { Detours } from '../detour'
import type { Layout, SiteConfig } from '../fdot/types'
import type { Overlay, Projector } from '../overlay'
import type { SideStreetSign } from '../sidestreets'
import type { RoadSite } from '../site'
import type { TakeoffRow } from '../takeoff'

export interface Project {
  name: string
  location: string
  /** ISO date, yyyy-mm-dd. */
  date: string
  certificate: string
  contractor: string
  preparedBy: string
}

/** Everything the exports need, taken from the same derived data the screen shows. */
export interface Plan {
  project: Project
  site: RoadSite
  config: SiteConfig
  direction: string
  layout: Layout
  projector: Projector
  overlay: Overlay
  conflicts: Conflict[]
  sideSigns: SideStreetSign[]
  detours: Detours | null
  takeoff: TakeoffRow[]
  notes: Record<string, string>
  imagery: { url: string; maxzoom: number; credit: string }
}

export function fileStem(p: Plan): string {
  const s = p.project.name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '')
  return s || 'MOT-plan'
}

export function saveBlob(name: string, blob: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000)
}
