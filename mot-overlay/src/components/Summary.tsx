import { useDerived, useStore } from '../state'

export function Summary() {
  const d = useDerived()
  const length = useStore((s) => s.workLength)
  if (!d) return <div className="summary summary-empty">No work zone yet</div>
  const { layout, takeoff } = d
  const calc = (id: string) => layout.calcs.find((c) => c.id === id)?.value.replace(' ft', '') ?? '-'
  const taper = ['L', 'F'].find((id) => layout.calcs.some((c) => c.id === id))
  const count = (kind: string) => layout.equipment.filter((e) => e.kind === kind).length
  const signs = takeoff.filter((r) => r.category === 'Signs').reduce((a, r) => a + r.qty, 0)
  const cells: [string, string, string][] = [
    ['X', calc('X'), 'sign spacing, ft'], ...(taper ? [[taper === 'F' ? 'Taper' : 'L', calc(taper), 'taper, ft'] as [string, string, string]] : []), ['B', calc('B') === 'Omitted' ? '0' : calc('B'), 'buffer, ft'], ['Work', String(length), 'area, ft'],
    layout.devices.length ? [layout.device === 'cone' ? 'Cones' : 'Drums', String(layout.devices.length), 'placed'] : count('officer') ? ['Officers', String(count('officer')), 'on site'] : ['Barricades', String(count('barricade')), 'Type III'],
    ['Signs', String(signs), 'total'],
  ]
  return (
    <div className="summary" data-valid={layout.valid}>
      <a href={layout.index.url} target="_blank" rel="noreferrer" className="index">
        <strong>Index {layout.index.index}</strong>
        <span>{layout.index.sheet}. {layout.index.detail}</span>
      </a>
      {layout.valid
        ? <dl>{cells.map(([k, v, u]) => <div key={k}><dt>{k}</dt><dd>{v}</dd><small>{u}</small></div>)}</dl>
        : <p className="invalid">{layout.notices.find((n) => n.level === 'error')?.text}</p>}
    </div>
  )
}
