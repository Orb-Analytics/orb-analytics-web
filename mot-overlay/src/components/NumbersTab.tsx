import type { Citation } from '../lib/fdot/tables'
import { useDerived } from '../state'

export const Cites = ({ cites }: { cites: Citation[] }) => (
  <span className="cites">{cites.map((c) => (c.url ? <a key={c.ref} href={c.url} target="_blank" rel="noreferrer">{c.ref}</a> : <span key={c.ref}>{c.ref}</span>))}</span>
)

export function NumbersTab() {
  const d = useDerived()
  if (!d) return null
  const { calcs, notices } = d.layout
  return (
    <>
      {notices.length > 0 && (
        <ul className="notes">
          {notices.map((n) => <li key={n.text} data-level={n.level}>{n.text} <Cites cites={n.cites} /></li>)}
        </ul>
      )}
      <ul className="calcs">
        {calcs.map((c) => (
          <li key={c.id}>
            <div><span>{c.label}</span><strong>{c.value}</strong></div>
            <p>{c.basis}</p>
            <Cites cites={c.cites} />
          </li>
        ))}
      </ul>
    </>
  )
}
