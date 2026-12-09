import { useEffect, useMemo, useState } from 'react'
import { populationChart, traitCharts } from '../render/historyCharts.ts'
import type { HistoryData } from '../sim/history.ts'
import type { SimulationClient } from './simulationClient.ts'
import { TimeChart } from './TimeChart.tsx'

/** How often the charts ask the worker for the history. A chart needs far fewer updates than the dish. */
const REFRESH_MS = 250

const VIEWS = [
  { id: 'population', label: 'Population' },
  { id: 'traits', label: 'Traits' },
] as const
type View = (typeof VIEWS)[number]['id']

/**
 * The charts under the dish, in two views (tabs), so the dish keeps its room:
 *   - Population: organisms and food.
 *   - Traits: one small chart per evolving trait. Their units differ (speed ≈ 2, vision ≈ 60), so they
 *     can't share a y axis; side-by-side charts with a common time axis compare them honestly.
 * Pulls the stats history from the worker a few times a second (D19).
 */
export function StatsPanel({ client }: { client: SimulationClient }) {
  const [history, setHistory] = useState<HistoryData | null>(null)
  const [view, setView] = useState<View>('population')

  useEffect(() => {
    const timer = setInterval(() => {
      client.requestHistory() // the reply arrives later; meanwhile, show the previous one
      setHistory(client.history) // a new object only when a new reply arrived: otherwise no re-render
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [client])

  // Build chart data only when a new history arrives (or the view changes), not on every hover.
  const population = useMemo(() => (history && view === 'population' ? populationChart(history) : null), [history, view])
  const traits = useMemo(() => (history && view === 'traits' ? traitCharts(history) : null), [history, view])

  return (
    <section className="stats" aria-label="Statistics">
      <div className="stats-tabs" role="tablist" aria-label="Charts">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            role="tab"
            aria-selected={view === v.id}
            className={view === v.id ? 'active' : undefined}
            onMouseDown={(e) => e.preventDefault()} // keep Space for pause (see Controls)
            onClick={() => setView(v.id)}
          >
            {v.label}
          </button>
        ))}
        {view === 'traits' && (
          <span className="stats-note">Line: mean of the living. Shading: ±1 standard deviation. Axes: each trait’s full genetic range.</span>
        )}
      </div>
      {!history && <p className="muted">Collecting…</p>}
      {population && <TimeChart title="Organisms and food" data={population} />}
      {traits && (
        <div className="stats-grid">
          {traits.map((c) => (
            <TimeChart key={c.trait} title={c.title} note={c.unit} data={c.data} />
          ))}
        </div>
      )}
    </section>
  )
}
