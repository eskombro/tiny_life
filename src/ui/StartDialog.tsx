import { useState } from 'react'
import { SCENARIOS, type Scenario } from '../sim/scenarios.ts'
import { FoldTitle } from './FoldTitle.tsx'
import { StartCritters } from './StartCritters.tsx'

/** What the first world is made from: the start window's Settings. */
export interface StartOptions {
  seed: number
  population: number
}

/** The Population slider's range (New world, EnvironmentPanel): the same limits here. */
const POPULATION_MIN = 1
const POPULATION_MAX = 300
/** Seeds are 32-bit integers (rng.ts); kept to the positive half so what you type is what runs. */
const SEED_MAX = 2 ** 31 - 1

/** A whole number from a text field, clamped to [min, max]; `fallback` if it isn't a number. */
function parseWhole(text: string, min: number, max: number, fallback: number): number {
  const value = Math.round(Number(text))
  if (text.trim() === '' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

/**
 * The start window: floats over the page (an empty dish; the side panel and the charts folded) until
 * the visitor creates life. The page behind it is `inert` meanwhile (App), so it can be seen but not
 * used; this is a modal dialog in the ARIA sense, and says so.
 *
 * Settings (folded, so the window stays one sentence and one button for whoever just wants to start):
 *   - the scenario, chosen before the world exists: it's the one choice that is costly to make later
 *     (choosing one afterwards replaces the world). It is App's state, so the side panel behind shows
 *     the same scenario and its settings as it changes; no world is made until Create life. Everything
 *     else (food, energy…) can be changed live once the world runs;
 *   - the seed the world will grow from, and how many organisms it starts with. Both are prefilled
 *     (a random seed, the scenario's population) and can be changed; choosing another scenario refills
 *     the population with that scenario's. The fields keep the text as typed; it's read as numbers
 *     only on Create life, so typing is never fought mid-number.
 */
export function StartDialog(props: {
  initial: StartOptions
  scenario: Scenario
  onScenarioChange: (id: string) => void
  onStart: (options: StartOptions) => void
}) {
  const { initial, scenario, onScenarioChange, onStart } = props
  const [settingsOpen, setSettingsOpen] = useState(false)
  // The button has focus from the start (so Enter works), which would draw its focus ring before
  // anyone touches the keyboard. The ring shows only once the visitor presses Tab (index.css).
  const [tabbed, setTabbed] = useState(false)
  const [seedText, setSeedText] = useState(String(initial.seed))
  const [populationText, setPopulationText] = useState(String(initial.population))

  const start = () =>
    onStart({
      seed: parseWhole(seedText, 0, SEED_MAX, initial.seed),
      population: parseWhole(populationText, POPULATION_MIN, POPULATION_MAX, initial.population),
    })

  return (
    // The layer covers the page (the side panel is folded to a strip meanwhile), and centres the window in it.
    <div className="start-layer">
      <section
        className={tabbed ? 'start-dialog tabbed' : 'start-dialog'}
        onKeyDown={(event) => {
          if (event.key === 'Tab') setTabbed(true)
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="start-title"
        aria-describedby="start-text"
      >
        <StartCritters />
        <h1 id="start-title" className="start-title">
          Tiny Life
        </h1>
        <p id="start-text" className="start-text">
          A dish of tiny organisms that eat, split and pass on their traits. Change their world and
          watch evolution happen.
        </p>
        {/* A form: Enter in a field creates life too. autoFocus: Enter or Space starts at once. */}
        <form
          onSubmit={(event) => {
            event.preventDefault()
            start()
          }}
        >
          <button type="submit" className="start-button" autoFocus>
            Create life
          </button>
          <div className="start-advanced">
            <FoldTitle open={settingsOpen} onToggle={() => setSettingsOpen(!settingsOpen)} controls="start-settings">
              Settings
            </FoldTitle>
            <div id="start-settings" className="start-settings" hidden={!settingsOpen}>
              <div className="start-scenario">
                <label>
                  <span>Scenario</span>
                  <select
                    value={scenario.id}
                    onChange={(event) => {
                      const next = SCENARIOS.find((s) => s.id === event.target.value)!
                      onScenarioChange(next.id)
                      setPopulationText(String(next.config.initialPopulation))
                    }}
                  >
                    {SCENARIOS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="start-scenario-description" aria-live="polite">
                  {scenario.description}
                </p>
              </div>
              <div className="start-fields">
                <label>
                  <span>Seed</span>
                  <input type="number" inputMode="numeric" min={0} max={SEED_MAX} step={1} value={seedText} onChange={(event) => setSeedText(event.target.value)} />
                </label>
                <label>
                  <span>Starting population</span>
                  <input type="number" inputMode="numeric" min={POPULATION_MIN} max={POPULATION_MAX} step={1} value={populationText} onChange={(event) => setPopulationText(event.target.value)} />
                </label>
              </div>
            </div>
          </div>
        </form>
      </section>
    </div>
  )
}
