import type { TakeoffRow } from '../takeoff'

/** Quotes every text field and defuses values a spreadsheet would run as a formula. */
const cell = (v: string | number) => {
  if (typeof v === 'number') return String(v)
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return `"${safe.replace(/"/g, '""')}"`
}

export function takeoffCsv(rows: TakeoffRow[]): string {
  const head = ['Item', 'Category', 'Code', 'Description', 'Size', 'Quantity', 'Unit', 'Basis', 'Source']
  const lines = [head.map(cell).join(','), ...rows.map((r, i) => [i + 1, r.category, r.code, r.description, r.size, r.qty, r.unit, r.basis, r.cite].map(cell).join(','))]
  // The byte-order mark makes Excel read the ≤ and ≥ signs as UTF-8.
  return `\uFEFF${lines.join('\r\n')}\r\n`
}
