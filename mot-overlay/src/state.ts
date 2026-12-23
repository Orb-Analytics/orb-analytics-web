import { create } from 'zustand'
import { useMemo } from 'react'
import type { Plan, Project } from './lib/export/plan'
import { findConflicts, type Conflict } from './lib/conflicts'
import { computeDetours, detourBox, type Detours } from './lib/detour'
import { closureOptions, computeLayout, defaultClosure } from './lib/fdot/engine'
import type { Layout, SiteConfig } from './lib/fdot/types'
import { compass, dist, type LngLat } from './lib/geo'
import { buildOverlay, Projector, type Overlay } from './lib/overlay'
import type { FeatureKind, OsmNet, OsmWay, RoadFeature } from './lib/road/network'
import { fetchCorridor, fetchNearbyRoads, fetchStreets } from './lib/road/overpass'
import { fetchTileNet } from './lib/road/tiles'
import { fetchRci, type RciFacts } from './lib/road/rci'
import { sideStreetSigns, type SideStreetSign } from './lib/sidestreets'
import { buildSite, DEFAULT_CONFIG, deriveConfig, flipSite, seedNear, type RoadSite, type Sources } from './lib/site'
import { buildTakeoff, type TakeoffRow } from './lib/takeoff'

export type LayerKey = 'signs' | 'equipment' | 'tapers' | 'buffer' | 'work' | 'downstream' | 'devices' | 'dims' | 'lanes' | 'conflicts'
export type Tab = 'setup' | 'numbers' | 'conflicts' | 'takeoff'
export type Mode = 'idle' | 'pick-start' | 'pick-end' | 'add-conflict'

export const IMAGERY = {
  esri: { name: 'Esri World Imagery', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false', maxzoom: 20, credit: 'Esri, Vantor, Earthstar Geographics, and the GIS User Community' },
  usgs: { name: 'USGS Imagery', url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', maxzoom: 16, credit: 'USGS The National Map' },
}
export type ImageryKey = keyof typeof IMAGERY

interface Saved {
  v: 1
  net: OsmNet
  seedId: number
  reverse: boolean
  config: SiteConfig
  sources: Sources
  project: Project
  workStart: number
  workLength: number
  userFeatures: RoadFeature[]
  notes: Record<string, string>
}

export interface State {
  site: RoadSite | null
  reverse: boolean
  config: SiteConfig
  sources: Sources
  project: Project
  workStart: number
  workLength: number
  userFeatures: RoadFeature[]
  notes: Record<string, string>
  streets: { net: OsmNet; key: string } | null
  detours: Detours | null
  detourStatus: 'idle' | 'loading' | 'none' | 'failed' | 'ready'

  mode: Mode
  firstPick: LngLat | null
  addKind: FeatureKind
  busy: string | null
  error: string | null
  dragging: boolean
  layers: Record<LayerKey, boolean>
  imagery: ImageryKey
  tab: Tab
  selected: string | null
  /** Bumping `n` asks the map to move there. */
  focus: { n: number; kind: 'plan' | 'work' | 'point'; at?: LngLat; zoom?: number }
}

const STORAGE = 'mot-overlay:project'
const today = () => new Date().toLocaleDateString('en-CA')
const emptyProject = (): Project => ({ name: '', location: '', date: today(), certificate: '', contractor: '', preparedBy: '' })
const ALL_LAYERS: Record<LayerKey, boolean> = { signs: true, equipment: true, tapers: true, buffer: true, work: true, downstream: true, devices: true, dims: true, lanes: true, conflicts: true }

export const useStore = create<State>(() => ({
  site: null, reverse: false, config: DEFAULT_CONFIG, sources: {}, project: emptyProject(), workStart: 0, workLength: 300, userFeatures: [], notes: {},
  streets: null, detours: null, detourStatus: 'idle',
  mode: 'idle', firstPick: null, addKind: 'driveway', busy: 'Loading the Tampa sample', error: null, dragging: false,
  layers: ALL_LAYERS, imagery: 'esri', tab: 'setup', selected: null, focus: { n: 0, kind: 'plan' },
}))
const { getState: get, setState: set } = useStore
const focusOn = (f: Omit<State['focus'], 'n'>) => ({ n: get().focus.n + 1, ...f })

export const MIN_WORK = 10
const MAX_WORK = 15000
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export const directionOf = (site: RoadSite, ch: number) => compass(site.alignment.bearing(ch))
/** Real data for the other direction exists when the road is two-way or its other carriageway was found. */
export const canFlip = (site: RoadSite) => !!site.opposing || site.chain.seed.tags.oneway !== 'yes'

const SAMPLE = {
  start: [-82.4749, 27.99602] as LngLat,
  length: 290,
  project: (): Project => ({
    name: 'Hillsborough Ave WB at Rome Ave', location: 'W Hillsborough Ave (US 92) approaching N Rome Ave, Tampa, FL', date: today(),
    certificate: '', contractor: '', preparedBy: '',
  }),
}

export async function loadSample() {
  cancelRoad()
  set({ busy: 'Loading the Tampa sample', error: null })
  const { default: raw } = await import('./data/sample-road.json')
  const { net, seedId, rci } = raw as unknown as { net: OsmNet; seedId: number; rci: RciFacts }
  const site = buildSite(net, net.ways.find((w) => w.id === seedId)!, false, SAMPLE.start)
  const { config, sources } = deriveConfig(site, rci, DEFAULT_CONFIG)
  set({
    site, config, sources, reverse: false, project: SAMPLE.project(), workStart: site.alignment.project(SAMPLE.start).ch, workLength: SAMPLE.length,
    userFeatures: [], notes: {}, streets: null, detours: null, detourStatus: 'idle', mode: 'idle', firstPick: null, busy: null, selected: null, tab: 'setup',
    layers: ALL_LAYERS, focus: focusOn({ kind: 'plan' }),
  })
}

export function restore(): boolean {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE) ?? 'null') as Saved | null
    if (s?.v !== 1) return false
    const seed = s.net.ways.find((w) => w.id === s.seedId)
    if (!seed) return false
    const site = buildSite(s.net, seed, s.reverse, s.net.center)
    set({
      site, reverse: s.reverse, config: { ...DEFAULT_CONFIG, ...s.config }, sources: s.sources, project: s.project, workStart: s.workStart, workLength: s.workLength,
      userFeatures: s.userFeatures, notes: s.notes, busy: null, focus: focusOn({ kind: 'plan' }),
    })
    void updateDetour()
    return true
  } catch {
    return false
  }
}

let saveTimer: ReturnType<typeof setTimeout>
useStore.subscribe((s, p) => {
  if (!s.site || (s.site === p.site && s.config === p.config && s.project === p.project && s.workStart === p.workStart && s.workLength === p.workLength && s.userFeatures === p.userFeatures && s.notes === p.notes)) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    const { site, reverse, config, sources, project, workStart, workLength, userFeatures, notes } = get()
    if (!site) return
    const saved: Saved = { v: 1, net: site.net, seedId: site.chain.seed.id, reverse, config, sources, project, workStart, workLength, userFeatures, notes }
    try {
      localStorage.setItem(STORAGE, JSON.stringify(saved))
    } catch {
      // Storage full or blocked: the session still works, it just will not be restored.
    }
  }, 500)
})

// ---- Picking a road ----

const TILE_REACH_M = 2400
let road: AbortController | null = null
let nearby: Promise<OsmNet> | null = null
function cancelRoad() {
  road?.abort()
  road = null
}

export function startPicking() {
  cancelRoad()
  set({ mode: 'pick-start', firstPick: null, error: null, busy: null, selected: null })
}
export function cancelMode() {
  if (get().mode.startsWith('pick')) cancelRoad()
  set({ mode: 'idle', firstPick: null })
}

export function pick(at: LngLat) {
  const { mode, firstPick } = get()
  if (mode === 'pick-start') {
    road = new AbortController()
    nearby = fetchNearbyRoads(at, road.signal)
    nearby.catch(() => {})
    set({ mode: 'pick-end', firstPick: at })
  } else if (mode === 'pick-end' && firstPick) {
    set({ mode: 'idle' })
    void openRoad(firstPick, at)
  }
}

/** How long to wait for the richer Overpass data before settling for street tiles. */
const PATIENCE_MS = 15000

/** Takes Overpass if it answers in time, otherwise the tile version. Fails only when both do. */
function orTiles(full: Promise<OsmNet>, tiles: () => Promise<OsmNet>): Promise<OsmNet> {
  return new Promise((resolve, reject) => {
    let backup: Promise<void> | undefined
    const settle = (reason?: Error) => (backup ??= tiles().then(resolve, (e: Error) => {
      if (reason) reject(e)
      else full.catch(() => reject(e))
    }))
    const timer = setTimeout(settle, PATIENCE_MS)
    full.then(resolve, (e: Error) => {
      if (e.name === 'AbortError') reject(e)
      else void settle(e)
    }).finally(() => clearTimeout(timer))
  })
}

const corridor = async (at: LngLat, near: Promise<OsmNet>, signal: AbortSignal): Promise<OsmNet> => {
  const seed = seedNear(await near, at)
  if (!seed) throw new Error('No road within 150 ft of that point. Click closer to the road centerline.')
  return fetchCorridor(at, seed.way.tags, seed.way.id, signal)
}

async function openRoad(a: LngLat, b: LngLat) {
  const control = road ?? new AbortController()
  road = control
  const { signal } = control
  set({ busy: 'Reading the road: lanes, driveways and side streets', error: null })
  try {
    const net = await orTiles(corridor(a, nearby!, signal), () => fetchTileNet(a, TILE_REACH_M, undefined, signal))
    const near = seedNear(net, a)
    if (!near || near.distance > 150) throw new Error('No road within 150 ft of that point. Click closer to the road centerline.')
    const seed = near.way
    const { site, reverse } = orient(net, seed, a, b)
    const p = site.alignment.project(a).ch
    const q = site.alignment.project(b).ch
    const start = Math.min(p, q)
    const length = clamp(Math.round(Math.abs(q - p)), MIN_WORK, MAX_WORK)
    set({ busy: 'Reading FDOT speed, lanes and median' })
    const rci = await fetchRci(site.alignment.offset(start, 0), site.alignment.bearing(start), signal).catch(() => null)
    if (signal.aborted) return
    const prev = get().config
    const { config, sources } = deriveConfig(site, rci, { ...DEFAULT_CONFIG, duration: prev.duration, days: prev.days, night: prev.night, device: prev.device })
    set({
      site, reverse, config, sources, workStart: start, workLength: length, userFeatures: [], notes: {}, streets: null, detours: null, detourStatus: 'idle',
      project: { ...emptyProject(), contractor: get().project.contractor, preparedBy: get().project.preparedBy, location: `${site.name}${site.ref && site.ref !== site.name ? ` (${site.ref})` : ''}`, name: `${site.name} ${directionOf(site, start)}` },
      busy: null, firstPick: null, selected: null, tab: 'setup', focus: focusOn({ kind: 'plan' }),
    })
    void updateDetour()
  } catch (e) {
    if (signal.aborted) return
    set({ busy: null, firstPick: null, error: (e as Error).message })
  }
}

/** On two-way roads the click order sets the direction of travel; a divided carriageway has only one. */
function orient(net: OsmNet, seed: OsmWay, a: LngLat, b: LngLat): { site: RoadSite; reverse: boolean } {
  const site = buildSite(net, seed, false, a)
  if (site.opposing || seed.tags.oneway === 'yes') return { site, reverse: false }
  const forward = site.alignment.project(b).ch >= site.alignment.project(a).ch
  return forward ? { site, reverse: false } : { site: buildSite(net, seed, true, a), reverse: true }
}

/** Loads more road when the layout has been dragged past what was read. */
async function extendRoad() {
  const { site, workStart, workLength, config } = get()
  if (!site || get().busy) return
  const layout = computeLayout(config, workLength)
  const a = site.alignment
  if (workStart + layout.footprint[0] >= 0 && workStart + layout.footprint[1] <= a.length) return
  const mid = a.offset(workStart + workLength / 2, 0)
  if (dist(a.frame.toXY(mid), a.frame.toXY(site.net.center)) < 1500) return
  cancelRoad()
  const control = new AbortController()
  road = control
  set({ busy: 'Reading more of the road' })
  try {
    const old = site.net.source ? undefined : seedNear(site.net, mid)?.way
    const net = await orTiles(
      old ? fetchCorridor(mid, old.tags, old.id, control.signal) : corridor(mid, fetchNearbyRoads(mid, control.signal), control.signal),
      () => fetchTileNet(mid, TILE_REACH_M, undefined, control.signal),
    )
    const seed = seedNear(net, mid)?.way
    if (!seed) throw new Error('No road found here.')
    const now = get()
    if (now.site !== site) return
    const start = a.offset(now.workStart, 0)
    const bearing = a.bearing(now.workStart)
    const next = [false, true].map((r) => ({ r, s: buildSite(net, seed, r, mid) }))
      .find(({ s }) => compass(s.alignment.bearing(s.alignment.project(start).ch)) === compass(bearing))
    if (next) set({ site: next.s, reverse: next.r, workStart: next.s.alignment.project(start).ch })
    set({ busy: null })
  } catch (e) {
    if (!control.signal.aborted) set({ busy: null, error: `Could not read more road: ${(e as Error).message}` })
  }
}

export async function flip() {
  const { site, workStart, workLength, config, sources, reverse } = get()
  if (!site) return
  const next = flipSite(site, site.alignment.offset(workStart + workLength / 2, 0))
  if (!next) return
  const start = next.alignment.project(site.alignment.offset(workStart + workLength, 0)).ch
  const swapped = { ...config, lanes: config.opposingLanes || config.lanes, opposingLanes: config.lanes, lateralNudge: 0 }
  if (closureOptions(swapped)[swapped.closure]) swapped.closure = defaultClosure(swapped)
  swapped.lanesClosed = Math.min(swapped.lanesClosed, Math.max(1, swapped.lanes - 1))
  set({ site: next, reverse: next.opposing ? false : !reverse, workStart: start, config: swapped, selected: null, detours: null, focus: focusOn({ kind: 'plan' }) })
  void updateDetour()
  const rci = await fetchRci(next.alignment.offset(start, 0), next.alignment.bearing(start)).catch(() => null)
  const now = get()
  if (!rci || now.site !== next) return
  const fresh = deriveConfig(next, rci, now.config)
  const merged = { ...now.config }
  const from = { ...sources }
  for (const key of ['lanes', 'opposingLanes', 'postedSpeed', 'shoulderRight', 'shoulderLeft', 'curb', 'bikeLane'] as const) {
    if (sources[key] === 'Manual') continue
    Object.assign(merged, { [key]: fresh.config[key] })
    from[key] = fresh.sources[key]
  }
  set({ config: merged, sources: from })
}

// ---- Editing ----

export function setConfig(patch: Partial<SiteConfig>, manual = true) {
  const { config, sources } = get()
  const next = { ...config, ...patch }
  next.lanesClosed = clamp(next.lanesClosed, 1, Math.max(1, Math.min(3, next.lanes - 1)))
  if (closureOptions(next)[next.closure]) next.closure = defaultClosure(next)
  const marks = manual ? Object.fromEntries(Object.keys(patch).map((k) => [k, 'Manual' as const])) : {}
  set({ config: next, sources: { ...sources, ...marks } })
  if (next.closure === 'full' && (config.closure !== 'full' || next.briefStoppage !== config.briefStoppage)) void updateDetour()
}
export const setProject = (patch: Partial<Project>) => set((s) => ({ project: { ...s.project, ...patch } }))

export function setWork(start: number, length: number) {
  const { site } = get()
  if (!site) return
  const len = clamp(Math.round(length), MIN_WORK, MAX_WORK)
  set({ workLength: len, workStart: clamp(start, 0, Math.max(0, site.alignment.length - len)) })
}
export function settle() {
  set({ dragging: false })
  void extendRoad()
  void updateDetour()
}
export function shiftWork(by: number) {
  const { workStart, workLength } = get()
  setWork(workStart + by, workLength)
  set((s) => ({ focus: focusOn({ kind: 'plan' }), selected: s.selected }))
  settle()
}

export function addConflict(at: LngLat) {
  const { site, addKind, userFeatures } = get()
  if (!site) return
  const { ch, d } = site.alignment.project(at)
  const names: Record<FeatureKind, string> = { driveway: 'Driveway', side_street: 'Side street', median_opening: 'Median opening', ramp: 'Ramp', crosswalk: 'Pedestrian crosswalk', railroad: 'Railroad crossing' }
  const id = `u${Date.now()}`
  const feature: RoadFeature = {
    id, kind: addKind, name: `${names[addKind]} (added)`, coord: site.alignment.offset(ch, 0), side: addKind === 'crosswalk' || addKind === 'railroad' ? 'both' : addKind === 'median_opening' ? 'left' : d >= 0 ? 'right' : 'left',
    signalized: false, approaches: [], source: 'user',
  }
  set({ userFeatures: [...userFeatures, feature], mode: 'idle', selected: id, tab: 'conflicts' })
}
export const removeConflict = (id: string) => set((s) => ({ userFeatures: s.userFeatures.filter((f) => f.id !== id), selected: null }))
export const setNote = (id: string, text: string) => set((s) => ({ notes: { ...s.notes, [id]: text } }))

// ---- Detour ----

let detourRun = 0
export async function updateDetour() {
  const { site, config, workStart, workLength } = get()
  if (!site || config.closure !== 'full' || config.briefStoppage) return
  const run = ++detourRun
  const { closed } = computeLayout(config, workLength)
  const a = workStart + closed[0]
  const b = workStart + closed[1]
  let { streets } = get()
  const mid = site.alignment.offset((a + b) / 2, 0)
  const far = streets && dist(site.alignment.frame.toXY(mid), site.alignment.frame.toXY(streets.net.center)) > 800
  if (!streets || far) {
    set({ detourStatus: 'loading' })
    try {
      const net = get().project.name === SAMPLE.project().name && dist(site.alignment.frame.toXY(mid), site.alignment.frame.toXY(SAMPLE.start)) < 800
        ? ((await import('./data/sample-streets.json')).default as unknown as OsmNet)
        : await orTiles(fetchStreets(detourBox(site, a, b), detourBox(site, a, b, 2500)), () => fetchTileNet(mid, 3000, (t) => /^(trunk|primary|secondary|tertiary|residential)/.test(t.highway ?? '')))
      streets = { net, key: mid.join() }
    } catch {
      if (run === detourRun) set({ detourStatus: 'failed' })
      return
    }
    if (run !== detourRun) return
    set({ streets })
  }
  const detours = computeDetours(site, streets.net, workStart, closed)
  set({ detours, detourStatus: detours.ours || detours.opposing ? 'ready' : 'none' })
}

// ---- Everything computed from the inputs ----

export interface Derived {
  layout: Layout
  projector: Projector
  sideSigns: SideStreetSign[]
  conflicts: Conflict[]
  overlay: Overlay
  takeoff: TakeoffRow[]
  detours: Detours | null
  direction: string
  /** The layout runs past the road that could be read, so its ends are drawn straight. */
  pastEnd: boolean
}

type Inputs = Pick<State, 'site' | 'config' | 'workStart' | 'workLength' | 'userFeatures' | 'detours'>
export function derive({ site, config, workStart, workLength, userFeatures, detours }: Inputs): Derived | null {
  if (!site) return null
  const live = config.closure === 'full' && !config.briefStoppage ? detours : null
  const layout = computeLayout(config, workLength, {
    ours: live?.ours ? live.ours.leaveCh - workStart : undefined, opposing: live?.opposing ? live.opposing.leaveCh - workStart : undefined,
  })
  const projector = new Projector(site.alignment, workStart)
  const sideSigns = sideStreetSigns(site, userFeatures, layout, config, workStart)
  const conflicts = findConflicts(site, userFeatures, layout, config, workStart)
  const overlay = buildOverlay(projector, layout, config, conflicts, sideSigns, live)
  return {
    layout, projector, sideSigns, conflicts, overlay, takeoff: buildTakeoff(layout, overlay, config), detours: live, direction: directionOf(site, workStart),
    pastEnd: workStart + layout.footprint[0] < -5 || workStart + layout.footprint[1] > site.alignment.length + 5,
  }
}

let last: { key: unknown[]; value: Derived | null } | null = null
/** Shared by every component, so one change recomputes once. */
export function useDerived(): Derived | null {
  const site = useStore((s) => s.site)
  const config = useStore((s) => s.config)
  const workStart = useStore((s) => s.workStart)
  const workLength = useStore((s) => s.workLength)
  const userFeatures = useStore((s) => s.userFeatures)
  const detours = useStore((s) => s.detours)
  return useMemo(() => {
    const key = [site, config, workStart, workLength, userFeatures, detours]
    if (!last || last.key.some((v, i) => v !== key[i])) last = { key, value: derive({ site, config, workStart, workLength, userFeatures, detours }) }
    return last.value
  }, [site, config, workStart, workLength, userFeatures, detours])
}

export function currentPlan(): Plan | null {
  const s = get()
  const d = derive(s)
  if (!s.site || !d?.layout.valid) return null
  return { ...d, site: s.site, config: s.config, project: s.project, notes: s.notes, imagery: IMAGERY[s.imagery] }
}

export const milesOf = (ft: number) => (ft / 5280).toFixed(ft > 52800 ? 0 : 1)
