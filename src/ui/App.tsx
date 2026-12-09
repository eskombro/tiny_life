import { useEffect, useState } from 'react'
import { DEFAULT_CONFIG, type SimConfig } from '../sim/config.ts'
import { Controls } from './Controls.tsx'
import { EnvironmentPanel } from './EnvironmentPanel.tsx'
import { Inspector } from './Inspector.tsx'
import { SimulationCanvas } from './SimulationCanvas.tsx'
import { SimulationClient } from './simulationClient.ts'

/**
 * Root component. Owns the SimulationClient (shared by everything that talks to the worker) and the
 * config the sliders edit (shared by the environment panel and the Reset button).
 */
export function App() {
  // useState with an initializer: created once, and the same object on every render.
  // Creating it has no side effects; the effect below starts and stops the worker.
  const [client] = useState(() => new SimulationClient())
  const [config, setConfig] = useState<SimConfig>(DEFAULT_CONFIG)

  useEffect(() => {
    client.start(DEFAULT_CONFIG, 1)
    return () => client.stop()
  }, [client])

  // Same pattern as the controls (D15): the change handler updates the state AND tells the worker.
  const changeConfig = (next: SimConfig) => {
    setConfig(next)
    client.send({ type: 'setConfig', config: next })
  }

  return (
    <main className="app">
      <SimulationCanvas client={client} />
      <Inspector client={client} />
      <Controls client={client} config={config} />
      <EnvironmentPanel config={config} onChange={changeConfig} />
    </main>
  )
}
