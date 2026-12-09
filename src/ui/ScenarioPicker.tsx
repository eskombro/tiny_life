import { climateOf, toneColor, toneOf } from '../render/climate.ts'
import { SCENARIOS, type Scenario } from '../sim/scenarios.ts'
import { FoldTitle } from './FoldTitle.tsx'
import { useFold } from './useFold.ts'

/** How many timeline events to list before summarising the rest. */
const MAX_EVENTS_SHOWN = 4

/**
 * Choose a scenario (which starts a new world), and see what it sets up.
 * Foldable on its title: folded, the picker stays (it IS the title row); the description and the
 * timeline go.
 */
export function ScenarioPicker(props: { scenario: Scenario; onChoose: (id: string) => void }) {
  const { scenario, onChoose } = props
  const { timeline } = scenario.config
  const hidden = timeline.length - MAX_EVENTS_SHOWN
  const [open, toggle] = useFold('scenario', false)

  return (
    <section className="scenario">
      <div className="scenario-select">
        <FoldTitle open={open} onToggle={toggle} controls="scenario-details">
          Scenario
        </FoldTitle>
        <select aria-label="Scenario" value={scenario.id} onChange={(event) => onChoose(event.target.value)}>
          {SCENARIOS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div id="scenario-details" hidden={!open}>
        <p className="scenario-description">{scenario.description}</p>

        {timeline.length > 0 && (
          <ol className="timeline">
            {timeline.slice(0, MAX_EVENTS_SHOWN).map((event) => (
              <li key={event.tick}>
                <span className="timeline-tick">tick {event.tick}</span>
                <span>
                  <ClimateDot foodFactor={event.foodFactor} />
                  {event.label}
                </span>
                <span className="timeline-factor">food ×{event.foodFactor}</span>
              </li>
            ))}
            {hidden > 0 && <li className="timeline-more">… and {hidden} more, alternating</li>}
          </ol>
        )}
      </div>
    </section>
  )
}

/** A dot in the event's climate tone, as on the dish's HUD and the charts' bands. Empty for ×1. */
function ClimateDot({ foodFactor }: { foodFactor: number }) {
  const tone = toneOf(climateOf(foodFactor))
  return <span className="climate-dot" style={tone ? { background: toneColor(tone.tone) } : undefined} />
}
