import { useEffect, useId, useState, type ReactNode } from 'react'
import type { Source } from '../lib/site'

const SOURCE_TITLE: Record<Source, string> = {
  FDOT: 'From FDOT Roadway Characteristics Inventory', OSM: 'From OpenStreetMap', Assumed: 'No data found. Check this value.', Manual: 'You entered this',
}
export function Badge({ source }: { source?: Source }) {
  return source ? <span className={`badge badge-${source.toLowerCase()}`} title={SOURCE_TITLE[source]}>{source}</span> : null
}

export function Field({ label, source, hint, children, id }: { label: string; source?: Source; hint?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}<Badge source={source} /></label>
      {children}
      {hint && <p className="hint">{hint}</p>}
    </div>
  )
}

/** Number box that commits valid values while typing and snaps into range on blur. */
export function NumberField({ label, value, onChange, min, max, step = 1, unit = 'ft', source, hint }: {
  label: string; value: number; onChange: (n: number) => void; min: number; max: number; step?: number; unit?: string; source?: Source; hint?: ReactNode
}) {
  const id = useId()
  const [text, setText] = useState(String(value))
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    if (!editing) setText(String(value))
  }, [value, editing])
  const n = Number(text)
  const ok = text.trim() !== '' && Number.isFinite(n) && n >= min && n <= max
  return (
    <Field label={label} source={source} id={id} hint={ok || !editing ? hint : `Enter ${min} to ${max}${unit && ` ${unit}`}`}>
      <span className="number" data-bad={!ok}>
        <input id={id} type="number" inputMode="decimal" value={text} min={min} max={max} step={step} aria-invalid={!ok}
          onFocus={() => setEditing(true)}
          onChange={(e) => {
            setText(e.target.value)
            const v = Number(e.target.value)
            if (e.target.value.trim() !== '' && v >= min && v <= max) onChange(v)
          }}
          onBlur={() => {
            setEditing(false)
            if (!ok && Number.isFinite(n) && text.trim() !== '') onChange(Math.min(max, Math.max(min, n)))
          }} />
        {unit && <span>{unit}</span>}
      </span>
    </Field>
  )
}

export function SelectField<T extends string | number>({ label, value, options, onChange, source, hint }: {
  label: string; value: T; options: [T, string][]; onChange: (v: T) => void; source?: Source; hint?: ReactNode
}) {
  const id = useId()
  return (
    <Field label={label} source={source} id={id} hint={hint}>
      <select id={id} value={value} onChange={(e) => onChange(options.find(([v]) => String(v) === e.target.value)![0])}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </Field>
  )
}

export function Segmented<T extends string | boolean>({ label, value, options, onChange }: { label: string; value: T; options: [T, string, string?][]; onChange: (v: T) => void }) {
  return (
    <fieldset className="segmented">
      <legend>{label}</legend>
      <div>
        {options.map(([v, l, sub]) => (
          <button key={String(v)} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{l}{sub && <small>{sub}</small>}</button>
        ))}
      </div>
    </fieldset>
  )
}

export function Check({ label, checked, onChange, source, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; source?: Source; hint?: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}<Badge source={source} />{hint && <small>{hint}</small>}</span>
    </label>
  )
}
