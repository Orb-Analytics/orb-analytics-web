import { useState } from 'react'
import { DEVICE_COLOR, SEVERITY_COLOR, SIGN_ORANGE, ZONE_COLOR } from '../../lib/palette'
import { IMAGERY, useStore, type ImageryKey, type LayerKey } from '../../state'

const LAYERS: [LayerKey, string, string][] = [
  ['signs', 'Warning signs', SIGN_ORANGE], ['equipment', 'Arrow board, flaggers', '#ffd000'], ['tapers', 'Tapers', ZONE_COLOR.merge_taper], ['buffer', 'Buffer space', ZONE_COLOR.buffer],
  ['work', 'Work area', ZONE_COLOR.work], ['downstream', 'Downstream taper', ZONE_COLOR.downstream_taper], ['devices', 'Cones and drums', DEVICE_COLOR], ['dims', 'Dimensions', '#fff'],
  ['lanes', 'Lane lines', '#c8ced3'], ['conflicts', 'Conflicts', SEVERITY_COLOR.high],
]

export function LayerPanel() {
  const { layers, imagery, focus } = useStore()
  const [open, setOpen] = useState(() => window.innerWidth > 1100)
  const go = (kind: 'plan' | 'work') => useStore.setState({ focus: { n: focus.n + 1, kind } })
  return (
    <div className="layer-panel">
      <div className="zoom-buttons">
        <button type="button" onClick={() => go('plan')}>Full layout</button>
        <button type="button" onClick={() => go('work')}>Work zone</button>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>Layers</button>
      </div>
      {open && (
        <div className="layer-list">
          {LAYERS.map(([key, label, color]) => (
            <label key={key}>
              <input type="checkbox" checked={layers[key]} onChange={(e) => useStore.setState({ layers: { ...layers, [key]: e.target.checked } })} />
              <i style={{ background: color }} />{label}
            </label>
          ))}
          <label className="imagery">Imagery
            <select value={imagery} onChange={(e) => useStore.setState({ imagery: e.target.value as ImageryKey })}>
              {Object.entries(IMAGERY).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
            </select>
          </label>
        </div>
      )}
    </div>
  )
}
