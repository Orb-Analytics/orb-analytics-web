import { useEffect, useMemo, useRef } from 'react'
import { clearingShifts, KIND_NAME, type Conflict } from '../lib/conflicts'
import type { FeatureKind } from '../lib/road/network'
import { SEVERITY_COLOR, SEVERITY_NAME } from '../lib/palette'
import { cancelMode, derive, removeConflict, setNote, shiftWork, useDerived, useStore } from '../state'
import { Cites } from './NumbersTab'

const KINDS: FeatureKind[] = ['driveway', 'side_street', 'median_opening', 'crosswalk', 'ramp', 'railroad']

function Shift({ conflict, count }: { conflict: Conflict; count: number }) {
  const s = useStore()
  const layout = useDerived()!.layout
  const options = useMemo(() => {
    const { upstream, downstream } = clearingShifts(conflict, layout)
    return [[upstream, 'upstream'], [downstream, 'downstream']].map(([by, way]) => {
      const start = s.workStart + (by as number)
      if (!s.site || start < 0 || start + s.workLength > s.site.alignment.length) return null
      const left = derive({ ...s, workStart: start })!.conflicts.length
      return { by: by as number, way: way as string, left }
    }).filter((o) => !!o)
  }, [conflict, layout, s.workStart, s.workLength, s.config, s.site, s.userFeatures])
  return (
    <div className="shift">
      <span>Move the work zone to clear it</span>
      {options.map((o) => (
        <button key={o.way} type="button" onClick={() => shiftWork(o.by)}>
          {Math.abs(o.by).toLocaleString()} ft {o.way}<small>{o.left} conflict{o.left === 1 ? '' : 's'} left{o.left > count ? ', more than now' : ''}</small>
        </button>
      ))}
    </div>
  )
}

export function ConflictsTab() {
  const { selected, notes, mode, addKind, userFeatures } = useStore()
  const d = useDerived()
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    list.current?.querySelector('[data-open=true]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selected])
  if (!d) return null
  const open = (c: Conflict) => useStore.setState((s) => (s.selected === c.id ? { selected: null } : { selected: c.id, focus: { n: s.focus.n + 1, kind: 'point', at: c.coord, zoom: 19 } }))
  return (
    <>
      <p className="field-check">Mapped features only. OpenStreetMap misses many driveways, so walk the site and add what is missing.</p>
      <div className="add">
        <select aria-label="Type of conflict to add" value={addKind} onChange={(e) => useStore.setState({ addKind: e.target.value as FeatureKind })}>
          {KINDS.map((k) => <option key={k} value={k}>{KIND_NAME[k]}</option>)}
        </select>
        <button type="button" aria-pressed={mode === 'add-conflict'} onClick={() => (mode === 'add-conflict' ? cancelMode() : useStore.setState({ mode: 'add-conflict' }))}>{mode === 'add-conflict' ? 'Cancel' : 'Add on map'}</button>
      </div>
      {!d.conflicts.length && <p className="empty">No mapped driveway, street, median opening or crosswalk meets this layout.</p>}
      <ol className="conflicts" ref={list}>
        {d.conflicts.map((c, i) => (
          <li key={c.id} data-open={c.id === selected}>
            <button type="button" className="conflict" aria-expanded={c.id === selected} onClick={() => open(c)}>
              <i style={{ background: SEVERITY_COLOR[c.severity] }}>{i + 1}</i>
              <span><strong>{c.name}</strong><small>Station {c.station}, {c.zone.toLowerCase()}</small></span>
              <em style={{ color: SEVERITY_COLOR[c.severity] }}>{SEVERITY_NAME[c.severity]}</em>
            </button>
            {c.id !== selected && notes[c.id] && <p className="note-line">{notes[c.id]}</p>}
            {c.id === selected && (
              <div className="conflict-body">
                <p>{c.advice}</p>
                <Cites cites={c.cites} />
                <label>Field mitigation note<textarea rows={2} value={notes[c.id] ?? ''} placeholder="Printed on the PDF and KML" onChange={(e) => setNote(c.id, e.target.value)} /></label>
                <Shift conflict={c} count={d.conflicts.length} />
                {userFeatures.some((f) => f.id === c.id) && <button type="button" className="link" onClick={() => removeConflict(c.id)}>Remove this conflict</button>}
              </div>
            )}
          </li>
        ))}
      </ol>
    </>
  )
}
