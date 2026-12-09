import { useEffect, useState } from 'react'
import { DEFAULT_CONFIG } from '../sim/config.ts'
import { Controls } from './Controls.tsx'
import { SimulationCanvas } from './SimulationCanvas.tsx'
import { SimulationClient } from './simulationClient.ts'

/**
 * Root component. Owns the SimulationClient and hands it to the canvas (which draws snapshots)
 * and the controls (which send commands).
 */
export function App() {
  // useState with an initializer: created once, and the same object on every render.
  // Creating it has no side effects; the effect below starts and stops the worker.
  const [client] = useState(() => new SimulationClient())

  useEffect(() => {
    client.start(DEFAULT_CONFIG, 1)
    return () => client.stop()
  }, [client])

  return (
    <main className="app">
      <SimulationCanvas client={client} />
      <Controls client={client} />
    </main>
  )
}
