import { useEffect, useState } from 'react'
import type { SimConfig } from '../sim/config.ts'
import { SCENARIOS, findScenario } from '../sim/scenarios.ts'
import { Controls } from './Controls.tsx'
import { EnvironmentPanel } from './EnvironmentPanel.tsx'
import { Inspector } from './Inspector.tsx'
import { ScenarioPicker } from './ScenarioPicker.tsx'
import { SimulationCanvas } from './SimulationCanvas.tsx'
import { StatsPanel } from './StatsPanel.tsx'
import { randomSeed } from './seed.ts'
import { SimulationClient } from './simulationClient.ts'

const FIRST_SCENARIO = SCENARIOS[0]

/**
 * Root component. Owns the SimulationClient (shared by everything that talks to the worker), the
 * chosen scenario, and the config the sliders edit (shared by the panel and the Reset button).
 */
export function App() {
  // useState with an initializer: created once, and the same object on every render.
  // Creating it has no side effects; the effect below starts and stops the worker.
  const [client] = useState(() => new SimulationClient())
  const [scenarioId, setScenarioId] = useState(FIRST_SCENARIO.id)
  const [config, setConfig] = useState<SimConfig>(FIRST_SCENARIO.config)
  const scenario = findScenario(scenarioId)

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

  return (
    <main className="app">
      <SimulationCanvas client={client} />
      <Inspector client={client} />
      <Controls client={client} config={config} />
      <StatsPanel client={client} />
      <aside className="panel" aria-label="Scenario and environment">
        <ScenarioPicker scenario={scenario} onChoose={chooseScenario} />
        <EnvironmentPanel config={config} baseline={scenario.config} onChange={changeConfig} />
      </aside>
    </main>
  )
}
