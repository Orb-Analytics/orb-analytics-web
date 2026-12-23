import { closureOptions, resolveDevice } from '../lib/fdot/engine'
import { bufferLength, MIN_BUFFER } from '../lib/fdot/tables'
import type { Closure, Duration, Median, SiteConfig } from '../lib/fdot/types'
import { canFlip, flip, loadSample, milesOf, MIN_WORK, setConfig, setProject, settle, setWork, startPicking, updateDetour, useDerived, useStore } from '../state'
import { Check, Field, NumberField, Segmented, SelectField } from './fields'

const CLOSURES: [Closure, string, string][] = [
  ['outside', 'Outside lane', '102-613'], ['inside', 'Inside lane', '102-613'], ['lane_shift', 'Inside lane with lane shift', '102-613 Sh 4'], ['flagging', 'Two-lane flagging', '102-603'], ['full', 'Full road closure', 'Detour'],
]
const SPEEDS = [25, 30, 35, 40, 45, 50, 55, 60, 65, 70]
const MEDIANS: [Median, string][] = [['divided', 'Divided'], ['undivided', 'Undivided'], ['twltl', 'Center turn lane'], ['oneway', 'One-way street']]
const OPPOSITE = { NB: 'SB', SB: 'NB', EB: 'WB', WB: 'EB' } as const
type Way = keyof typeof OPPOSITE

function DetourStatus() {
  const { detourStatus, detours } = useStore()
  const direction = useDerived()?.direction ?? ''
  if (detourStatus === 'loading') return <p className="hint">Tracing a detour on nearby streets.</p>
  if (detourStatus === 'failed') return <p className="hint warn">Street data did not load, so no detour is drawn. <button type="button" className="link" onClick={() => void updateDetour()}>Try again</button></p>
  if (detourStatus === 'none') return <p className="hint warn">No detour was found within about 1.4 miles. Plan the route by hand.</p>
  if (detourStatus !== 'ready') return null
  const row = (label: string, r: NonNullable<typeof detours>['ours']) => (
    <li><strong>{label}</strong> {r ? `${milesOf(r.lengthFt)} mi by ${r.streets.join(', ')}` : 'No route found. Plan it by hand.'}</li>
  )
  return (
    <div className="detour">
      <ul>{row(direction, detours!.ours)}{row('Opposing', detours!.opposing)}</ul>
      <p className="hint">Suggested from OpenStreetMap, preferring arterials. Truck limits, bridges and turn bans are not checked.</p>
    </div>
  )
}

export function SetupTab() {
  const { site, config: c, sources: src, project: p, workLength, workStart, mode } = useStore()
  const d = useDerived()
  const put = <K extends keyof SiteConfig>(key: K) => (v: SiteConfig[K]) => setConfig({ [key]: v })
  if (!site || !d) return <div className="empty"><p>Search an address, or click two points along a road on the map.</p><button type="button" className="primary" onClick={startPicking}>Pick a work zone</button><button type="button" onClick={() => void loadSample()}>Load Tampa sample</button></div>
  const reasons = closureOptions(c)
  const dir = d.direction as Way
  const single = c.closure === 'outside' || c.closure === 'inside'
  const canOmit = single && c.duration === 'short' && c.postedSpeed <= 45 && c.lanesClosed === 1
  return (
    <>
      <section>
        <div className="road">
          <h2>{site.name}</h2>
          {site.ref && site.ref !== site.name && <span>{site.ref}</span>}
        </div>
        {site.net.source === 'tiles' && <p className="hint warn">The OpenStreetMap server was busy, so this road came from street tiles. Signals are missing and lane counts may be assumed. Pick again later for full data.</p>}
        <button type="button" className="wide" aria-pressed={mode.startsWith('pick')} onClick={startPicking}>Pick a new work zone on the map</button>
        <Segmented label="Direction of travel" value={dir} onChange={(v) => v !== dir && void flip()}
          options={canFlip(site) ? (['NB', 'EB'].includes(dir) ? [[dir, dir], [OPPOSITE[dir], OPPOSITE[dir]]] : [[OPPOSITE[dir], OPPOSITE[dir]], [dir, dir]]) : [[dir, `${dir} only`]]} />
      </section>

      <section>
        <fieldset className="choices">
          <legend>Closure type</legend>
          {CLOSURES.map(([key, label, tag]) => (
            <label key={key} data-off={!!reasons[key]}>
              <input type="radio" name="closure" checked={c.closure === key} disabled={!!reasons[key]} onChange={() => setConfig({ closure: key }, false)} />
              <span>{label}{reasons[key] && <small>{reasons[key]}</small>}</span><em>{tag}</em>
            </label>
          ))}
        </fieldset>
        {single && c.lanes > 2 && <SelectField label="Lanes closed" value={c.lanesClosed} onChange={put('lanesClosed')} options={Array.from({ length: Math.min(3, c.lanes - 1) }, (_, i) => [i + 1, `${i + 1} of ${c.lanes}`])} />}
        {c.closure === 'full' && <Check label="Stoppage of 5 minutes or less" hint="Daytime only, Index 102-625, no detour" checked={c.briefStoppage} onChange={(v) => setConfig({ briefStoppage: v, ...(v && { duration: 'short', night: false }) })} />}
        {c.closure === 'full' && !c.briefStoppage && <DetourStatus />}
      </section>

      <section>
        <NumberField label="Work area length" value={workLength} min={MIN_WORK} max={15000} onChange={(v) => {
          setWork(workStart, v)
          settle()
        }} hint="Measured along the road. Drag Begin, End or Move on the map." />
        <Segmented<Duration> label="Work duration" value={c.duration} onChange={put('duration')} options={[['short', 'Short-term', '60 min or less'], ['day', 'Daytime', '24 hr or less'], ['multi', 'Multi-day', 'over 24 hr']]} />
        {c.duration === 'multi' && <NumberField label="Days in place" value={c.days} min={2} max={999} unit="days" onChange={put('days')} />}
        <Segmented label="Light" value={c.night} onChange={put('night')} options={[[false, 'Daylight'], [true, 'Night']]} />
      </section>

      <section>
        <h3>Road</h3>
        <div className="grid">
          <SelectField label="Posted speed" value={c.postedSpeed} source={src.postedSpeed} onChange={put('postedSpeed')} options={(SPEEDS.includes(c.postedSpeed) ? SPEEDS : [...SPEEDS, c.postedSpeed].sort((a, b) => a - b)).map((v) => [v, `${v} mph`])} />
          <SelectField label="Median" value={c.median} source={src.median} onChange={(v) => setConfig({ median: v, opposingLanes: v === 'oneway' ? 0 : c.opposingLanes || c.lanes })} options={MEDIANS} />
          <SelectField label={`Lanes ${dir}`} value={c.lanes} source={src.lanes} onChange={put('lanes')} options={[1, 2, 3, 4, 5, 6].map((v) => [v, String(v)])} />
          {c.median !== 'oneway' && <SelectField label={`Lanes ${OPPOSITE[dir]}`} value={c.opposingLanes} source={src.opposingLanes} onChange={put('opposingLanes')} options={[1, 2, 3, 4, 5, 6].map((v) => [v, String(v)])} />}
          <NumberField label="Lane width" value={c.laneWidth} min={9} max={16} step={0.5} source={src.laneWidth} onChange={put('laneWidth')} />
          {c.median === 'divided' && <NumberField label="Median width" value={c.medianWidth} min={2} max={400} source={src.medianWidth} onChange={put('medianWidth')} />}
          <NumberField label="Right paved shoulder" value={c.shoulderRight} min={0} max={14} source={src.shoulderRight} onChange={put('shoulderRight')} />
          {c.median !== 'undivided' && c.median !== 'twltl' && <NumberField label="Left paved shoulder" value={c.shoulderLeft} min={0} max={14} source={src.shoulderLeft} onChange={put('shoulderLeft')} />}
        </div>
        <Check label="Curb and gutter" checked={c.curb} source={src.curb} onChange={put('curb')} />
        <Check label="Bike lane on the right shoulder" checked={c.bikeLane} source={src.bikeLane} onChange={put('bikeLane')} />
        <Check label="Limited access road" checked={c.limitedAccess} source={src.limitedAccess} onChange={put('limitedAccess')} />
      </section>

      <details>
        <summary>Layout options</summary>
        <SelectField label="Channelizing device" value={c.device} onChange={put('device')} options={[['auto', `Automatic (${resolveDevice({ ...c, device: 'auto' })}s)`], ['cone', 'Cones'], ['drum', 'Drums']]} hint="Automatic uses drums for multi-day work." />
        <SelectField label="Work zone speed" value={c.workZoneSpeed ?? 0} onChange={(v) => put('workZoneSpeed')(v || null)} options={[[0, 'Same as posted'], ...SPEEDS.filter((v) => v < c.postedSpeed).map((v): [number, string] => [v, `${v} mph`])]} />
        {c.duration !== 'multi' && !c.briefStoppage && <Check label="Keep optional signs" hint="SPEEDING FINES DOUBLED and END ROAD WORK may be left out at 24 hours or less" checked={c.keepOptionalSigns} onChange={put('keepOptionalSigns')} />}
        {canOmit && <Check label="Omit arrow board and buffer" hint="Allowed at 60 minutes or less and 45 mph or less" checked={c.omitArrowAndBuffer} onChange={put('omitArrowAndBuffer')} />}
        <Check label="Use UTILITY WORK AHEAD" hint="W21-7 replaces W20-1F" checked={c.utilityWorkSign} onChange={put('utilityWorkSign')} />
        {single && <Check label="Downstream taper" hint="Optional on Index 102-613" checked={c.downstreamTaper > 0} onChange={(v) => put('downstreamTaper')(v ? 100 : 0)} />}
        {single && c.downstreamTaper > 0 && <NumberField label="Downstream taper length" value={c.downstreamTaper} min={50} max={100} onChange={put('downstreamTaper')} />}
        {c.closure === 'flagging' && <NumberField label="Flagging taper length" value={c.flaggingTaper} min={50} max={100} onChange={put('flaggingTaper')} />}
        <NumberField label="Buffer length" value={c.bufferOverride ?? bufferLength(c.workZoneSpeed ?? c.postedSpeed)} min={MIN_BUFFER} max={bufferLength(c.workZoneSpeed ?? c.postedSpeed)}
          onChange={(v) => put('bufferOverride')(v >= bufferLength(c.workZoneSpeed ?? c.postedSpeed) ? null : v)} hint={`Shorten only where geometry prevents the full length. Never under ${MIN_BUFFER} ft.`} />
        <NumberField label="Slide layout sideways" value={c.lateralNudge} min={-40} max={40} onChange={put('lateralNudge')} hint="Lines the lanes up with the imagery. Positive moves right." />
      </details>

      <details>
        <summary>Title block</summary>
        {([['name', 'Project name'], ['location', 'Location'], ['certificate', 'MOT certificate #'], ['contractor', 'Contractor'], ['preparedBy', 'Prepared by']] as const).map(([key, label]) => (
          <Field key={key} label={label} id={`p-${key}`}><input id={`p-${key}`} value={p[key]} onChange={(e) => setProject({ [key]: e.target.value })} /></Field>
        ))}
        <Field label="Date" id="p-date"><input id="p-date" type="date" value={p.date} onChange={(e) => setProject({ date: e.target.value })} /></Field>
      </details>
    </>
  )
}
