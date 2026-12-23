import { useEffect, useRef, useState } from 'react'
import { takeoffCsv } from '../lib/export/csv'
import { planKml } from '../lib/export/kml'
import { fileStem, saveBlob } from '../lib/export/plan'
import { locate, suggest, type Place } from '../lib/search'
import { currentPlan, loadSample, startPicking, useDerived, useStore } from '../state'

function Search() {
  const [q, setQ] = useState('')
  const [places, setPlaces] = useState<Place[]>([])
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const typed = useRef(false)

  useEffect(() => {
    if (!typed.current || q.trim().length < 3) {
      setPlaces([])
      return
    }
    const c = new AbortController()
    const t = setTimeout(() => {
      suggest(q, c.signal).then((list) => {
        setPlaces(list)
        setActive(0)
        setOpen(true)
      }).catch(() => {})
    }, 220)
    return () => {
      clearTimeout(t)
      c.abort()
    }
  }, [q])

  const go = async (p: Place) => {
    typed.current = false
    if (p.key) setQ(p.label)
    setOpen(false)
    try {
      const at = await locate(p)
      startPicking()
      useStore.setState((s) => ({ focus: { n: s.focus.n + 1, kind: 'point', at, zoom: 18 } }))
    } catch (e) {
      useStore.setState({ error: (e as Error).message })
    }
  }
  return (
    <form className="search" role="search" onSubmit={(e) => {
      e.preventDefault()
      if (q.trim()) void go(open && places[active] ? places[active] : { label: q })
    }}>
      <input
        value={q} placeholder="Search a Florida address or intersection" aria-label="Search a Florida address or intersection" autoComplete="off"
        role="combobox" aria-expanded={open && places.length > 0} aria-controls="places" aria-activedescendant={open && places[active] ? `place-${active}` : undefined}
        onChange={(e) => {
          typed.current = true
          setQ(e.target.value)
        }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((a) => Math.min(places.length - 1, a + 1))
          else if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1))
          else if (e.key === 'Escape') setOpen(false)
          else return
          e.preventDefault()
        }}
      />
      {open && places.length > 0 && (
        <ul id="places" role="listbox">
          {places.map((p, i) => (
            <li key={p.label + i} id={`place-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()} onClick={() => void go(p)}>{p.label}</li>
          ))}
        </ul>
      )}
    </form>
  )
}

function Exports() {
  const ready = !!useDerived()?.layout.valid
  const [making, setMaking] = useState(false)
  const run = async (kind: 'pdf' | 'kml' | 'csv') => {
    const plan = currentPlan()
    if (!plan) return
    const stem = fileStem(plan)
    try {
      if (kind === 'csv') saveBlob(`${stem}-takeoff.csv`, new Blob([takeoffCsv(plan.takeoff)], { type: 'text/csv;charset=utf-8' }))
      if (kind === 'kml') saveBlob(`${stem}.kml`, new Blob([planKml(plan)], { type: 'application/vnd.google-earth.kml+xml' }))
      if (kind === 'pdf') {
        setMaking(true)
        const { planPdf } = await import('../lib/export/pdf')
        const { blob, imageryMissing } = await planPdf(plan)
        saveBlob(`${stem}.pdf`, blob)
        if (imageryMissing > 0.02) useStore.setState({ error: 'Some satellite tiles did not load, so parts of the PDF background are gray. Export again to retry.' })
      }
    } catch (e) {
      useStore.setState({ error: `The ${kind.toUpperCase()} could not be made: ${(e as Error).message}` })
    } finally {
      setMaking(false)
    }
  }
  return (
    <div className="exports">
      <button type="button" className="primary" disabled={!ready || making} onClick={() => void run('pdf')}>{making ? 'Making PDF' : 'PDF plan'}</button>
      <button type="button" disabled={!ready} onClick={() => void run('kml')}>KML</button>
      <button type="button" disabled={!ready} onClick={() => void run('csv')}>CSV takeoff</button>
    </div>
  )
}

export function TopBar() {
  return (
    <header>
      <h1><img src="./favicon.svg" alt="" />MOT Overlay</h1>
      <Search />
      <button type="button" className="ghost" onClick={() => void loadSample()}>Load Tampa sample</button>
      <Exports />
    </header>
  )
}
