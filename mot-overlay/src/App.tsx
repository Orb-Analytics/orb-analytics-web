import { ConflictsTab } from './components/ConflictsTab'
import { MapView } from './components/map/MapView'
import { NumbersTab } from './components/NumbersTab'
import { SetupTab } from './components/SetupTab'
import { Summary } from './components/Summary'
import { TakeoffTab } from './components/TakeoffTab'
import { TopBar } from './components/TopBar'
import { useDerived, useStore, type Tab } from './state'

const TABS: [Tab, string][] = [['setup', 'Setup'], ['numbers', 'Calculations'], ['conflicts', 'Conflicts'], ['takeoff', 'Takeoff']]

export function App() {
  const tab = useStore((s) => s.tab)
  const derived = useDerived()
  return (
    <div className="app">
      <TopBar />
      <main>
        <aside aria-label="Plan inputs and results">
          <Summary />
          <div className="tabs" role="tablist">
            {TABS.map(([key, label]) => (
              <button key={key} type="button" role="tab" id={`tab-${key}`} aria-controls="panel" aria-selected={tab === key} onClick={() => useStore.setState({ tab: key })}>
                {label}{key === 'conflicts' && !!derived?.conflicts.length && <b>{derived.conflicts.length}</b>}
              </button>
            ))}
          </div>
          <div className="panel" role="tabpanel" id="panel" aria-labelledby={`tab-${tab}`} key={tab}>
            {tab === 'setup' && <SetupTab />}
            {tab === 'numbers' && <NumbersTab />}
            {tab === 'conflicts' && <ConflictsTab />}
            {tab === 'takeoff' && <TakeoffTab />}
          </div>
        </aside>
        <MapView />
      </main>
    </div>
  )
}
