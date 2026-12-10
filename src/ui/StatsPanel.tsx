import { useEffect, useMemo, useState } from 'react'
import { familiesAlive, familiesChart, populationChart, traitCharts } from '../render/historyCharts.ts'
import type { HistoryData } from '../sim/history.ts'
import type { SimulationClient } from './simulationClient.ts'
import type { Lens } from '../render/lens.ts'
import { FoldIcon } from './FoldIcon.tsx'
import { LensPicker } from './Lens.tsx'
import { keepFocus } from './keepFocus.ts'
import { TimeChart } from './TimeChart.tsx'

/** How often the charts ask the worker for the history. A chart needs far fewer updates than the dish. */
const REFRESH_MS = 250

const VIEWS = [
  { id: 'population', label: 'Population' },
  { id: 'traits', label: 'Traits' },
  { id: 'families', label: 'Families' },
] as const
type View = (typeof VIEWS)[number]['id']

/**
 * The charts under the dish, in two views (tabs), so the dish keeps its room:
 *   - Population: organisms and food.
 *   - Traits: one small chart per evolving trait. Their units differ (speed ≈ 2, vision ≈ 60), so they
 *     can't share a y axis; side-by-side charts with a common time axis compare them honestly.
 *   - Families: the living descendants of each founder, stacked (D47).
 * Pulls the stats history from the worker a few times a second (D19).
 *
 * Foldable (on desktop): folded, only the tab row stays, the dish takes the room, and the history is
 * no longer fetched (nobody is looking at it).
 */
export function StatsPanel(props: {
  client: SimulationClient
  folded?: boolean
  onToggleFold?: () => void
  lens?: Lens
  onLensChange?: (lens: Lens) => void
}) {
  const { client, folded = false, onToggleFold, lens, onLensChange } = props
  const [history, setHistory] = useState<HistoryData | null>(null)
  const [view, setView] = useState<View>('population')

  useEffect(() => {
    if (folded) return
    const timer = setInterval(() => {
      client.requestHistory() // the reply arrives later; meanwhile, show the previous one
      setHistory(client.history) // a new object only when a new reply arrived: otherwise no re-render
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [client, folded])

  // Build chart data only when a new history arrives (or the view changes), not on every hover.
  const population = useMemo(() => (history && view === 'population' ? populationChart(history) : null), [history, view])
  const traits = useMemo(() => (history && view === 'traits' ? traitCharts(history) : null), [history, view])
  const families = useMemo(() => (history && view === 'families' ? familiesChart(history) : null), [history, view])

  // Unfolding from a tab opens that view; the fold button keeps the current one.
  const choose = (id: View) => {
    setView(id)
    if (folded) onToggleFold?.()
  }

  return (
    <section className={folded ? 'stats folded' : 'stats'} aria-label="Statistics">
      <div className="stats-tabs" role="tablist" aria-label="Charts">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            role="tab"
            aria-selected={!folded && view === v.id}
            className={!folded && view === v.id ? 'active' : undefined}
            onMouseDown={keepFocus}
            onClick={() => choose(v.id)}
          >
            {v.label}
          </button>
        ))}
        {lens && onLensChange && <LensPicker lens={lens} onChange={onLensChange} />}
        {onToggleFold && (
          <button
            type="button"
            className="fold-button"
            onMouseDown={keepFocus}
            onClick={onToggleFold}
            aria-expanded={!folded}
            title={folded ? 'Show the charts' : 'Hide the charts: a bigger dish'}
            aria-label={folded ? 'Show charts' : 'Hide charts'}
          >
            {/* The words go when the row is short of room (index.css); the label and tooltip stay. */}
            <span className="fold-label">{folded ? 'Show charts' : 'Hide charts'}</span>
            <FoldIcon direction={folded ? 'up' : 'down'} />
          </button>
        )}
      </div>
      {!folded && view === 'traits' && (
        <p className="stats-note">Line: mean of the living. Shading: ±1 standard deviation. Axes: each trait’s full genetic range.</p>
      )}
      {!folded && !history && <p className="muted">Collecting…</p>}
      {!folded && population && <TimeChart title={population.series.length > 2 ? "Organisms, predators and food" : "Organisms and food"} data={population} />}
      {!folded && families && (
        <TimeChart
          title={`Founder families · ${history ? familiesAlive(history) : 0} of ${history?.familyHues.length ?? 0} left`}
          note={
            families.offChart
              ? `The ${families.series.length} largest; ${Math.round(families.offChart.values[families.x.length - 1] ?? 0)} organisms in smaller families not drawn`
              : 'Living descendants of each founder, stacked; each in its founder’s colour'
          }
          data={families}
        />
      )}
      {!folded && traits && (
        <div className="stats-grid">
          {traits.map((c) => (
            <TimeChart key={c.trait} title={c.title} note={c.unit} data={c.data} />
          ))}
        </div>
      )}
    </section>
  )
}
