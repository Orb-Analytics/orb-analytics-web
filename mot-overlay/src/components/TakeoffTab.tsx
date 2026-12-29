import { Fragment } from 'react'
import { SIDE_STREET_MPH } from '../lib/sidestreets'
import { useDerived } from '../state'

export function TakeoffTab() {
  const d = useDerived()
  if (!d) return null
  const groups = [...new Set(d.takeoff.map((r) => r.category))]
  return (
    <>
      <table className="takeoff">
        <thead><tr><th>Item</th><th>Qty</th></tr></thead>
        <tbody>
          {groups.map((g) => (
            <Fragment key={g}>
              <tr className="group"><th colSpan={2}>{g}</th></tr>
              {d.takeoff.filter((r) => r.category === g).map((r) => (
                <tr key={r.code + r.description}>
                  <td><strong>{r.code}</strong> {r.description}<small>{[r.size, r.basis].filter(Boolean).join('. ')}</small><small>{r.cite}</small></td>
                  <td>{r.qty}<small>{r.unit}</small></td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
      {d.sideSigns.length > 0 && <p className="hint">Includes {d.sideSigns.length} signs on side streets, spaced for {SIDE_STREET_MPH} mph. Check each street’s posted speed.</p>}
      <p className="hint">Counts match what is drawn. Spares, ballast and pavement markings are not included.</p>
    </>
  )
}
