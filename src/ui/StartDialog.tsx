import { useState } from 'react'
import { FoldTitle } from './FoldTitle.tsx'
import { StartCritters } from './StartCritters.tsx'

/** What the first world is made from: the start window's Advanced settings. */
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
 * The start window: floats over the page (an empty dish, the controls, the side panel) until the
 * visitor creates life. The page behind it is `inert` meanwhile (App), so it can be seen but not
 * used; this is a modal dialog in the ARIA sense, and says so.
 *
 * Advanced (folded): the seed the world will grow from, and how many organisms it starts with. Both
 * are prefilled (a random seed, the scenario's population) and can be changed. The fields keep the
 * text as typed; it's read as numbers only on Create life, so typing is never fought mid-number.
 */
export function StartDialog(props: { initial: StartOptions; onStart: (options: StartOptions) => void; beside?: boolean }) {
  const { initial, onStart, beside = false } = props
  const [advanced, setAdvanced] = useState(false)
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
    // The layer covers the dish's area (not the side panel, `beside`), and centres the window in it.
    <div className={beside ? 'start-layer beside' : 'start-layer'}>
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
            <FoldTitle open={advanced} onToggle={() => setAdvanced(!advanced)} controls="start-advanced">
              Advanced
            </FoldTitle>
            <div id="start-advanced" className="start-fields" hidden={!advanced}>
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
        </form>
      </section>
    </div>
  )
}
