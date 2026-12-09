import { useCallback, useEffect, useState } from 'react'
import type { SimConfig } from '../sim/config.ts'
import { SCENARIOS, findScenario } from '../sim/scenarios.ts'
import { Controls } from './Controls.tsx'
import { EnvironmentPanel } from './EnvironmentPanel.tsx'
import { Inspector } from './Inspector.tsx'
import { FloatingButtons, MobileMenu } from './MobileMenu.tsx'
import { ScenarioPicker } from './ScenarioPicker.tsx'
import { SimulationCanvas } from './SimulationCanvas.tsx'
import { StatsPanel } from './StatsPanel.tsx'
import { randomSeed } from './seed.ts'
import { SimulationClient } from './simulationClient.ts'
import { useMediaQuery } from './useMediaQuery.ts'
import { useSimControls } from './useSimControls.ts'

const FIRST_SCENARIO = SCENARIOS[0]

/** Below this width, the phone layout: a full-screen dish, everything else in a menu. */
const NARROW = '(max-width: 800px)'

/**
 * Root component. Owns the SimulationClient (shared by everything that talks to the worker), the
 * chosen scenario, the config the sliders edit, and the run controls' state.
 *
 * Two layouts of the same components (D24):
 *   - wide:   dish, controls and charts on the left, scenario and environment on the right;
 *   - narrow: the dish fills the screen; play/pause and a menu button float over it; the menu holds
 *             everything else.
 * Switching between them (rotating a tablet, resizing a window) remounts components, but loses
 * nothing: the state they show lives here, in useSimControls, or in the worker.
 */
export function App() {
  // useState with an initializer: created once, and the same object on every render.
  // Creating it has no side effects; the effect below starts and stops the worker.
  const [client] = useState(() => new SimulationClient())
  const [scenarioId, setScenarioId] = useState(FIRST_SCENARIO.id)
  const [config, setConfig] = useState<SimConfig>(FIRST_SCENARIO.config)
  const scenario = findScenario(scenarioId)
  const controls = useSimControls(client, config)

  const narrow = useMediaQuery(NARROW)
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuSection, setMenuSection] = useState('charts')
  // useCallback: the same function every render, so the menu's Escape listener isn't re-attached each time.
  const closeMenu = useCallback(() => setMenuOpen(false), [])

  useEffect(() => {
    client.start(FIRST_SCENARIO.config, 1)
    return () => client.stop()
  }, [client])

  // Same pattern as the controls (D15): the handler updates the state AND tells the worker.
  const changeConfig = (next: SimConfig) => {
    setConfig(next)
    client.send({ type: 'setConfig', config: next })
  }

  /** A scenario is a fresh start: its settings, its timeline from tick 0, a new world. */
  const chooseScenario = (id: string) => {
    const next = findScenario(id)
    setScenarioId(id)
    setConfig(next.config)
    client.send({ type: 'init', config: next.config, seed: randomSeed() })
  }

  const scenarioPicker = <ScenarioPicker scenario={scenario} onChoose={chooseScenario} />
  const environment = <EnvironmentPanel config={config} baseline={scenario.config} onChange={changeConfig} />

  if (narrow) {
    return (
      <main className="app app-narrow">
        <SimulationCanvas client={client} />
        <Inspector client={client} />
        <FloatingButtons controls={controls} menuOpen={menuOpen} onToggleMenu={() => setMenuOpen(!menuOpen)} />
        {menuOpen && (
          <MobileMenu
            top={<Controls controls={controls} />}
            active={menuSection}
            onSelect={setMenuSection}
            onClose={closeMenu}
            sections={[
              { id: 'charts', label: 'Charts', content: <StatsPanel client={client} /> },
              { id: 'scenario', label: 'Scenario', content: <div className="panel">{scenarioPicker}</div> },
              { id: 'environment', label: 'Environment', content: <div className="panel">{environment}</div> },
            ]}
          />
        )}
      </main>
    )
  }

  return (
    <main className="app">
      <SimulationCanvas client={client} />
      <Inspector client={client} />
      <Controls controls={controls} />
      <StatsPanel client={client} />
      <aside className="panel" aria-label="Scenario and environment">
        {scenarioPicker}
        {environment}
      </aside>
    </main>
  )
}
