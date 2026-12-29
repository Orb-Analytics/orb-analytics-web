/** Work area begins at station 100+00 so advance signs never go negative. */
export function stationLabel(s: number): string {
  const v = Math.round(10000 + s)
  return `${Math.floor(v / 100)}+${String(v % 100).padStart(2, '0')}`
}
