import type { RunSummary } from '../sim/summary.ts'
import { TICKS_PER_SECOND } from '../worker/protocol.ts'

const count = (n: number) => n.toLocaleString('en-GB')

/** Ticks as time at normal speed: "45 s", "3 min 20 s". */
function duration(ticks: number): string {
  const seconds = Math.round(ticks / TICKS_PER_SECOND)
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  return seconds % 60 === 0 ? `${minutes} min` : `${minutes} min ${seconds % 60} s`
}

/** One sentence on how it ended: who went last, and by how much. */
function epitaph(s: RunSummary): string {
  if (s.peakPredators === 0 || s.predatorsGoneTick === null || s.organismsGoneTick === null) {
    return 'The last organism died, and the dish is empty.'
  }
  const gap = s.predatorsGoneTick - s.organismsGoneTick
  if (gap > 0) return `The predators outlived their last prey by ${count(gap)} ticks, then starved.`
  if (gap < 0) return `The predators died out first; the organisms lasted ${count(-gap)} ticks longer.`
  return 'The last organism and the last predator died on the same tick.'
}

/**
 * The end window (D46): shown once nothing is left alive, over the dish as it ended. A few figures
 * from the whole run (sim/summary.ts), and the way back to the start window. Like the start window,
 * the page behind it is inert meanwhile (App).
 */
export function EndDialog({ summary, scenarioName, seed, onBack }: { summary: RunSummary; scenarioName: string; seed: number; onBack: () => void }) {
  return (
    <div className="start-layer end-layer">
      <section className="start-dialog end-dialog" role="dialog" aria-modal="true" aria-labelledby="end-title" aria-describedby="end-text">
        <h1 id="end-title" className="end-title">
          Life has ended
        </h1>
        <p id="end-text" className="end-text">
          {epitaph(summary)}
        </p>
        <dl className="end-stats">
          <dt>Lasted</dt>
          <dd>
            {count(summary.ticks)} ticks <span className="end-note">({duration(summary.ticks)} at 1×)</span>
          </dd>
          <dt>Organisms</dt>
          <dd>
            peaked at {count(summary.peakOrganisms)} <span className="end-note">(tick {count(summary.peakOrganismsTick)})</span>
          </dd>
          <dt>Generations</dt>
          <dd>{count(summary.generations)}</dd>
          <dt>Predators</dt>
          <dd>
            {summary.peakPredators === 0 ? (
              'none'
            ) : (
              <>
                peaked at {count(summary.peakPredators)} <span className="end-note">(tick {count(summary.peakPredatorsTick)})</span>
              </>
            )}
          </dd>
        </dl>
        <p className="end-world">
          {scenarioName} · seed {seed}
        </p>
        <button type="button" className="start-button" onClick={onBack} autoFocus>
          Back to start
        </button>
      </section>
    </div>
  )
}
