import { SimulationCanvas } from './SimulationCanvas.tsx'

/** Root component. Controls and panels will sit around the canvas in step 5. */
export function App() {
  return (
    <main className="app">
      <SimulationCanvas />
    </main>
  )
}
