import { useEffect, useRef, useState } from 'react'
import { AttributionControl, LngLatBounds, Map as MapLibre, Marker, NavigationControl, Popup, ScaleControl, setWorkerUrl, type GeoJSONSource, type MapMouseEvent } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { lineString, nearestPointOnLine, point } from '@turf/turf'
import type { FeatureCollection, LineString, MultiLineString } from 'geojson'
import type { LngLat } from '../../lib/geo'
import { signFontReady } from '../../lib/signart'
import { addConflict, cancelMode, pick, settle, setWork, useDerived, useStore, type Derived } from '../../state'
import { LayerPanel } from './LayerPanel'
import { mapImages, mapStyle, OVERLAY_SOURCES } from './style'

setWorkerUrl(workerUrl)

const SNAP_PX = 28
const TAMPA: LngLat = [-82.4735, 27.996]

/** Nearest mapped centerline to the pointer, from the street tiles already on screen. */
function snapTo(map: MapLibre, e: { point: { x: number; y: number }; lngLat: { lng: number; lat: number } }): { at: LngLat; snapped: boolean } {
  const raw: LngLat = [e.lngLat.lng, e.lngLat.lat]
  const { x, y } = e.point
  const hits = map.queryRenderedFeatures([[x - SNAP_PX, y - SNAP_PX], [x + SNAP_PX, y + SNAP_PX]], { layers: ['snap'] })
  let best = { at: raw, px: SNAP_PX, snapped: false }
  for (const f of hits) {
    const g = f.geometry as LineString | MultiLineString
    for (const c of g.type === 'LineString' ? [g.coordinates] : g.coordinates) {
      if (c.length < 2) continue
      const near = nearestPointOnLine(lineString(c), point(raw)).geometry.coordinates as LngLat
      const p = map.project(near)
      const px = Math.hypot(p.x - x, p.y - y)
      if (px < best.px) best = { at: near, px, snapped: true }
    }
  }
  return best
}

/** Moves each sign face off the pavement in screen space, so curb and median signs never hide each other. */
function withOffsets(d: Derived, mapBearing: number): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: d.overlay.signs.features.map((f) => {
      const p = f.properties!
      if (p.group !== 'main' || p.mount !== 'stand') return { ...f, properties: { ...p, off: [0, 0], textOff: [0, 2.2] } }
      const a = ((d.projector.bearing(p.s) + 90 * p.outward - mapBearing) * Math.PI) / 180
      const off = [Math.sin(a) * 36, -Math.cos(a) * 36]
      return { ...f, properties: { ...p, off, textOff: [off[0] / 11, off[1] / 11 + (off[1] < 0 ? -2.7 : 2.7)] } }
    }),
  }
}

function handle(kind: 'start' | 'end' | 'move', label: string) {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = `handle handle-${kind}`
  el.setAttribute('aria-label', kind === 'move' ? 'Move the work zone along the road. Arrow keys move it 10 feet.' : `Drag the ${label.toLowerCase()} of the work area. Arrow keys move it 10 feet.`)
  el.innerHTML = `<span>${label}</span>`
  return el
}

export function MapView() {
  const box = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibre | null>(null)
  const derived = useDerived()
  const { mode, layers, imagery, selected, focus, busy, error, addKind } = useStore()
  const live = useRef<Derived | null>(null)
  live.current = derived

  useEffect(() => {
    const m = new MapLibre({
      container: box.current!, style: mapStyle(), center: TAMPA, zoom: 16, maxZoom: 21.5, attributionControl: false, dragRotate: true, canvasContextAttributes: { preserveDrawingBuffer: true },
    })
    m.addControl(new NavigationControl({ visualizePitch: false }), 'top-right')
    m.addControl(new ScaleControl({ unit: 'imperial', maxWidth: 140 }), 'bottom-left')
    m.addControl(new AttributionControl({ compact: true }), 'bottom-right')
    let gone = false
    const ready = async () => {
      await signFontReady().catch(() => {})
      if (gone) return
      for (const [id, img] of mapImages()) m.addImage(id, img, { pixelRatio: 2 })
      setMap(m)
    }
    m.once('style.load', () => void ready())
    const resize = new ResizeObserver(() => m.resize())
    resize.observe(box.current!)
    if (import.meta.env.DEV) Object.assign(window, { __map: m })
    return () => {
      gone = true
      resize.disconnect()
      m.remove()
    }
  }, [])

  // Overlay data
  useEffect(() => {
    if (!map) return
    for (const id of OVERLAY_SOURCES) {
      if (id === 'signs' || id === 'conflicts') continue
      ;(map.getSource(id) as GeoJSONSource).setData((derived?.overlay[id] ?? { type: 'FeatureCollection', features: [] }) as FeatureCollection)
    }
    const signs = () => (map.getSource('signs') as GeoJSONSource).setData(derived ? withOffsets(derived, map.getBearing()) : { type: 'FeatureCollection', features: [] })
    signs()
    map.on('rotate', signs)
    return () => void map.off('rotate', signs)
  }, [map, derived])

  useEffect(() => {
    if (!map) return
    const features = (derived?.overlay.conflicts.features ?? []).map((f) => ({ ...f, properties: { ...f.properties, on: f.properties!.id === selected } }))
    ;(map.getSource('conflicts') as GeoJSONSource).setData({ type: 'FeatureCollection', features })
  }, [map, derived, selected])

  // Visibility
  useEffect(() => {
    if (!map) return
    for (const l of map.getStyle().layers) {
      const group = l.id.split(':')[0]
      if (l.id.includes(':') && group in layers) map.setLayoutProperty(l.id, 'visibility', layers[group as keyof typeof layers] ? 'visible' : 'none')
    }
    map.setLayoutProperty('esri', 'visibility', imagery === 'esri' ? 'visible' : 'none')
    map.setLayoutProperty('usgs', 'visibility', imagery === 'usgs' ? 'visible' : 'none')
    map.setLayoutProperty('snap', 'visibility', mode.startsWith('pick') ? 'visible' : 'none')
  }, [map, layers, imagery, mode])

  // Camera
  useEffect(() => {
    if (!map) return
    const d = live.current
    if (focus.kind === 'point' && focus.at) {
      map.easeTo({ center: focus.at, zoom: Math.max(map.getZoom(), focus.zoom ?? 19), duration: 700 })
      return
    }
    if (!d) return
    const [a, b] = focus.kind === 'work' ? d.layout.closed : d.layout.footprint
    const bounds = new LngLatBounds()
    for (let i = 0; i <= 20; i++) bounds.extend(d.projector.at(a + ((b - a) * i) / 20, 0))
    for (const f of d.overlay.detour.features) for (const c of f.geometry.coordinates) bounds.extend(c as LngLat)
    const small = map.getContainer().clientWidth < 700
    const list = document.querySelector<HTMLElement>('.layer-list')?.offsetWidth ?? 0
    map.fitBounds(bounds, { padding: small ? 36 : { top: 90, bottom: 90, left: 70 + list, right: 70 }, maxZoom: 19.5, duration: focus.n <= 1 ? 0 : 700 })
  }, [map, focus])

  // Drag handles
  const markers = useRef<Record<'start' | 'end' | 'move', Marker> | null>(null)
  const shown = !!derived && !mode.startsWith('pick')
  useEffect(() => {
    if (!map || !shown) return
    const make = (kind: 'start' | 'end' | 'move', label: string) => {
      const el = handle(kind, label)
      const m = new Marker({ element: el, draggable: true, anchor: 'center' }).setLngLat(TAMPA).addTo(map)
      let grab = { ch: 0, start: 0, length: 0 }
      const chain = () => {
        const { lng, lat } = m.getLngLat()
        return useStore.getState().site!.alignment.project([lng, lat]).ch
      }
      const apply = (by: number) => {
        const { start, length } = grab
        if (kind === 'move') setWork(start + by, length)
        else if (kind === 'end') setWork(start, length + by)
        else {
          const moved = Math.min(by, length - 10)
          setWork(start + moved, length - moved)
        }
      }
      const begin = () => {
        const s = useStore.getState()
        grab = { ch: chain(), start: s.workStart, length: s.workLength }
      }
      m.on('dragstart', () => {
        begin()
        useStore.setState({ dragging: true })
      })
      m.on('drag', () => apply(chain() - grab.ch))
      m.on('dragend', settle)
      el.addEventListener('keydown', (e) => {
        const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
        if (!dir) return
        e.preventDefault()
        e.stopPropagation()
        begin()
        apply(dir * (e.shiftKey ? 50 : 10))
        settle()
      })
      return m
    }
    markers.current = { start: make('start', 'Begin'), end: make('end', 'End'), move: make('move', 'Move') }
    return () => {
      Object.values(markers.current ?? {}).forEach((m) => m.remove())
      markers.current = null
    }
  }, [map, shown])

  useEffect(() => {
    const m = markers.current
    if (!m || !derived) return
    const { layout, projector } = derived
    const side = layout.dims.filter((d) => d.row === 0).reduce((a, d) => a + d.side, 0) >= 0 ? -1 : 1
    const d = side === -1 ? layout.edges.left - 16 : layout.edges.right + 16
    const W = useStore.getState().workLength
    m.start.setLngLat(projector.at(0, d))
    m.end.setLngLat(projector.at(W, d))
    m.move.setLngLat(projector.at(W / 2, d))
    if (!map) return
    // A short work area seen from far out would stack all three handles, so spread them along the road.
    const spread = () => {
      const [a, b] = [map.project(projector.at(0, d)), map.project(projector.at(W, d))]
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const push = Math.max(0, (134 - len) / 2)
      const [x, y] = [((b.x - a.x) / len) * push, ((b.y - a.y) / len) * push]
      m.start.setOffset([-x, -y])
      m.end.setOffset([x, y])
    }
    spread()
    map.on('move', spread)
    return () => void map.off('move', spread)
  }, [map, derived, shown])

  // Pointer work: snapping, picking, inspecting
  useEffect(() => {
    if (!map) return
    const cursor = map.getSource('cursor') as GeoJSONSource
    const clear = { type: 'FeatureCollection' as const, features: [] }
    const canvas = map.getCanvas()
    const popup = new Popup({ closeButton: true, maxWidth: '280px', offset: 14 })

    const move = (e: MapMouseEvent) => {
      const s = useStore.getState()
      if (s.mode.startsWith('pick')) {
        const { at, snapped } = snapTo(map, e)
        const first = s.firstPick
        cursor.setData({
          type: 'FeatureCollection',
          features: [...(first ? [point(first)] : []), ...(first && snapped ? [lineString([first, at])] : []), ...(snapped ? [point(at)] : [])],
        })
        canvas.style.cursor = 'crosshair'
      } else if (s.mode === 'add-conflict') canvas.style.cursor = 'crosshair'
      else canvas.style.cursor = map.queryRenderedFeatures(e.point, { layers: ['conflicts:dot', 'signs:icon', 'equipment:icon'] }).length ? 'pointer' : ''
    }
    const click = (e: MapMouseEvent) => {
      const s = useStore.getState()
      if (s.mode.startsWith('pick')) {
        const { at } = snapTo(map, e)
        cursor.setData(s.mode === 'pick-start' ? { type: 'FeatureCollection', features: [point(at)] } : clear)
        pick(at)
        return
      }
      if (s.mode === 'add-conflict') {
        addConflict([e.lngLat.lng, e.lngLat.lat])
        return
      }
      const [hit] = map.queryRenderedFeatures(e.point, { layers: ['conflicts:dot', 'signs:icon', 'equipment:icon'] })
      if (!hit) return
      const p = hit.properties
      if (hit.layer.id === 'conflicts:dot') {
        useStore.setState({ selected: p.id, tab: 'conflicts' })
        return
      }
      const el = document.createElement('div')
      const line = (tag: string, text: string) => {
        if (text) el.append(Object.assign(document.createElement(tag), { textContent: text }))
      }
      line('strong', p.code ?? p.label)
      line('div', p.legend ?? '')
      line('div', p.station ? `Station ${p.station}` : '')
      line('small', p.cite ?? '')
      popup.setLngLat(e.lngLat).setDOMContent(el).addTo(map)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && useStore.getState().mode !== 'idle') cancelMode()
    }
    map.on('mousemove', move)
    map.on('click', click)
    window.addEventListener('keydown', key)
    if (!mode.startsWith('pick')) cursor.setData(clear)
    canvas.style.cursor = mode === 'idle' ? '' : 'crosshair'
    return () => {
      map.off('mousemove', move)
      map.off('click', click)
      window.removeEventListener('keydown', key)
      popup.remove()
    }
  }, [map, mode])

  const prompt = mode === 'pick-start' ? 'Click the road where the work area begins' : mode === 'pick-end' ? 'Click where the work area ends' : mode === 'add-conflict' ? `Click the map to add a ${addKind.replace('_', ' ')}` : null
  return (
    <div className="map">
      <div ref={box} className="map-canvas" data-ready={!!map} />
      <LayerPanel />
      <div className="map-notices" aria-live="polite">
        {prompt && <div className="notice notice-prompt">{prompt}<button type="button" onClick={cancelMode}>Cancel</button></div>}
        {busy && <div className="notice"><i className="spinner" />{busy}</div>}
        {error && <div className="notice notice-error" role="alert">{error}<button type="button" onClick={() => useStore.setState({ error: null })}>Dismiss</button></div>}
        {derived?.pastEnd && !busy && !error && <div className="notice">The layout runs past the mapped road, so its far end is drawn straight.</div>}
      </div>
    </div>
  )
}
