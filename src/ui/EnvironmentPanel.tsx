import { FoldTitle } from './FoldTitle.tsx'
import { useFold } from './useFold.ts'
import type { SimConfig } from '../sim/config.ts'

/**
 * One slider = one entry in this table: how to read its value from the config, and how to build a
 * new config with a new value. Configs are never modified in place (React compares objects to know
 * what changed, and the worker receives a copy anyway), hence the `{ ...c, … }` spreads.
 */
interface SliderDef {
  label: string
  min: number
  max: number
  step: number
  get: (c: SimConfig) => number
  set: (c: SimConfig, value: number) => SimConfig
  /** The value as shown; gets the whole config for values that depend on another (e.g. ages). */
  format: (value: number, config: SimConfig) => string
  /** One line shown on hover: what it does. */
  help: string
}

interface Section {
  title: string
  /** Shown under the title, e.g. for settings that wait for the next reset. */
  note?: string
  sliders: SliderDef[]
}

const SECTIONS: Section[] = [
  {
    title: 'Food',
    sliders: [
      {
        label: 'Growth',
        min: 0,
        max: 3,
        step: 0.05,
        get: (c) => c.foodGrowth.pelletsPerTick,
        set: (c, v) => ({ ...c, foodGrowth: { ...c.foodGrowth, pelletsPerTick: v } }),
        format: (v) => `${v.toFixed(2)} / tick`,
        help: 'New pellets appearing per tick, anywhere in the dish.',
      },
      {
        label: 'Max food',
        min: 0,
        max: 1000,
        step: 10,
        get: (c) => c.maxFood,
        set: (c, v) => ({ ...c, maxFood: v }),
        format: (v) => `${v}`,
        help: 'Food stops growing once the dish holds this many pellets.',
      },
      {
        label: 'Pellet energy',
        min: 5,
        max: 100,
        step: 1,
        get: (c) => c.energy.pelletEnergy,
        set: (c, v) => ({ ...c, energy: { ...c.energy, pelletEnergy: v } }),
        format: (v) => `${v}`,
        help: 'Energy in one pellet (before the eater’s metabolism bonus).',
      },
    ],
  },
  {
    title: 'Life',
    sliders: [
      {
        label: 'Lifespan',
        min: 500,
        max: 10000,
        step: 100,
        get: (c) => c.maxAge,
        set: (c, v) => ({ ...c, maxAge: v }),
        format: (v) => `${v} ticks`,
        help: 'Age at which an organism dies of old age.',
      },
      {
        label: 'Adult at',
        min: 0,
        max: 0.5,
        step: 0.05,
        get: (c) => c.maturity,
        set: (c, v) => ({ ...c, maturity: v }),
        format: (v, c) => `${Math.round(v * 100)}% · ${Math.round(v * c.maxAge)} ticks`,
        help: 'Share of the lifespan spent growing up: the young (drawn small) cannot split yet.',
      },
      {
        label: 'Birth cost',
        min: 0,
        max: 50,
        step: 1,
        get: (c) => c.reproductionCost,
        set: (c, v) => ({ ...c, reproductionCost: v }),
        format: (v) => `${v}`,
        help: 'Energy lost each time an organism splits in two.',
      },
      {
        label: 'Rest after birth',
        min: 0,
        max: 120,
        step: 5,
        get: (c) => c.breedingRest,
        set: (c, v) => ({ ...c, breedingRest: v }),
        format: (v) => `${v} ticks`,
        help: 'How long a parent stays put after splitting, before it moves on.',
      },
    ],
  },
  {
    title: 'Evolution',
    sliders: [
      {
        label: 'Mutation rate',
        min: 0,
        max: 1,
        step: 0.01,
        get: (c) => c.mutation.rate,
        set: (c, v) => ({ ...c, mutation: { ...c.mutation, rate: v } }),
        format: (v) => `${Math.round(v * 100)}%`,
        help: 'Chance that each gene mutates when an organism reproduces.',
      },
      {
        label: 'Mutation size',
        min: 0,
        max: 0.2,
        step: 0.005,
        get: (c) => c.mutation.size,
        set: (c, v) => ({ ...c, mutation: { ...c.mutation, size: v } }),
        format: (v) => v.toFixed(3),
        help: 'Typical size of a mutation, as a fraction of each gene’s range.',
      },
    ],
  },
  {
    title: 'New world',
    note: 'Applied on Reset',
    sliders: [
      {
        label: 'Population',
        min: 1,
        max: 300,
        step: 1,
        get: (c) => c.initialPopulation,
        set: (c, v) => ({ ...c, initialPopulation: v }),
        format: (v) => `${v}`,
        help: 'Organisms in a new world.',
      },
      {
        label: 'Food',
        min: 0,
        max: 1000,
        step: 10,
        get: (c) => c.initialFood,
        set: (c, v) => ({ ...c, initialFood: v }),
        format: (v) => `${v}`,
        help: 'Pellets in a new world.',
      },
    ],
  },
]

/**
 * The environment's settings as sliders. Everything except "New world" acts on the running world
 * immediately (see setConfig in src/sim/world.ts).
 *
 * `baseline` is the current scenario's config: values that differ from it are highlighted, and
 * "Scenario defaults" puts every slider back to it.
 *
 * Foldable on its title, and so is each group (remembered). A folded part that holds a changed value
 * says so with a red dot on its title.
 */
export function EnvironmentPanel(props: {
  config: SimConfig
  baseline: SimConfig
  onChange: (next: SimConfig) => void
}) {
  const { config, baseline, onChange } = props
  const isBaseline = config === baseline
  const [open, toggle] = useFold('environment', true)
  const changedIn = (section: Section) => section.sliders.some((def) => def.get(config) !== def.get(baseline))

  return (
    <>
      <header className="panel-header">
        <h2>
          <FoldTitle open={open} onToggle={toggle} controls="environment-settings" changed={SECTIONS.some(changedIn)}>
            Environment
          </FoldTitle>
        </h2>
        <button type="button" onClick={() => onChange(baseline)} disabled={isBaseline}>
          Scenario defaults
        </button>
      </header>

      <div id="environment-settings" hidden={!open}>
        {SECTIONS.map((section) => (
          <SettingsGroup key={section.title} section={section} config={config} baseline={baseline} onChange={onChange} changed={changedIn(section)} />
        ))}
      </div>
    </>
  )
}

/**
 * The one group open on a first visit: food is the setting that changes a world the most, and the
 * others stay a click away (folded, they still show a red dot if changed).
 */
const OPEN_BY_DEFAULT = 'food'

/** One group of sliders (Food, Life, …), foldable on its title. A component of its own: one fold state each. */
function SettingsGroup(props: { section: Section; config: SimConfig; baseline: SimConfig; onChange: (next: SimConfig) => void; changed: boolean }) {
  const { section, config, baseline, onChange, changed } = props
  const key = section.title.toLowerCase().replace(/\s+/g, '-')
  const [open, toggle] = useFold(`environment.${key}`, key === OPEN_BY_DEFAULT)
  const id = `settings-${key}`
  return (
    <section className="panel-section">
      <h3>
        <FoldTitle open={open} onToggle={toggle} controls={id} changed={changed}>
          {section.title}
        </FoldTitle>
        {section.note && <span className="panel-note">{section.note}</span>}
      </h3>
      <div id={id} hidden={!open}>
        {section.sliders.map((def) => {
          const value = def.get(config)
          const isChanged = value !== def.get(baseline)
          return (
            <label key={def.label} className="setting" title={def.help}>
              <span className="setting-label">{def.label}</span>
              <span className={isChanged ? 'setting-value changed' : 'setting-value'}>{def.format(value, config)}</span>
              <input
                type="range"
                min={def.min}
                max={def.max}
                step={def.step}
                value={value}
                onChange={(event) => onChange(def.set(config, Number(event.target.value)))}
              />
            </label>
          )
        })}
      </div>
    </section>
  )
}
