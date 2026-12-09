import { useEffect, useMemo, useState } from 'react'
import { populationChart } from '../render/historyCharts.ts'
import type { HistoryData } from '../sim/history.ts'
import type { SimulationClient } from './simulationClient.ts'
import { TimeChart } from './TimeChart.tsx'

/** How often the charts ask the worker for the history. A chart needs far fewer updates than the dish. */
const REFRESH_MS = 250

/** The charts under the dish. Pulls the stats history from the worker a few times a second (D19). */
export function StatsPanel({ client }: { client: SimulationClient }) {
  const [history, setHistory] = useState<HistoryData | null>(null)

  useEffect(() => {
    const timer = setInterval(() => {
      client.requestHistory() // the reply arrives later; meanwhile, show the previous one
      setHistory(client.history) // a new object only when a new reply arrived: otherwise no re-render
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [client])

  // Build chart data only when a new history arrives, not on every hover re-render.
  const population = useMemo(() => (history ? populationChart(history) : null), [history])

  return (
    <section className="stats" aria-label="Statistics">
      {population ? <TimeChart title="Population" data={population} /> : <p className="muted">Collecting…</p>}
    </section>
  )
}
