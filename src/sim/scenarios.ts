/**
 * Scenarios: named starting points for experiments (D18).
 *
 * A scenario is just a config: its settings, plus an optional timeline of events that the engine
 * applies at exact ticks. Because the timeline is in the config, seed + scenario reproduce a run.
 */

import { DEFAULT_CONFIG, type SimConfig, type TimelineEvent } from './config.ts'

export interface Scenario {
  id: string
  name: string
  /** One or two sentences: what it sets up, and what to watch. */
  description: string
  config: SimConfig
}

/** Alternating summers and winters: food growth ×2, then ×0.3, every `length` ticks. */
function seasons(length: number, count: number): TimelineEvent[] {
  return Array.from({ length: count }, (_, i) =>
    i % 2 === 0
      ? { tick: i * length, label: 'Summer', foodFactor: 2 }
      : { tick: i * length, label: 'Winter', foodFactor: 0.3 },
  )
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'balanced',
    name: 'Balanced',
    description: 'The default settings: a steady supply of food that supports a modest population.',
    config: DEFAULT_CONFIG,
  },
  {
    id: 'abundance',
    name: 'Abundance',
    description:
      'Food everywhere. Populations boom; with little pressure to find food, watch whether vision and speed still pay for themselves.',
    config: {
      ...DEFAULT_CONFIG,
      maxFood: 800,
      foodGrowth: { kind: 'uniform', pelletsPerTick: 2 },
    },
  },
  {
    id: 'scarcity',
    name: 'Scarcity',
    description: 'Food is rare. Only efficient organisms survive; extinction is possible.',
    config: {
      ...DEFAULT_CONFIG,
      maxFood: 150,
      foodGrowth: { kind: 'uniform', pelletsPerTick: 0.25 },
    },
  },
  {
    id: 'patches',
    name: 'Patches',
    description:
      'As much food as Balanced, but it grows in clumps: new pellets sprout next to old ones. Patches grow, get eaten out, and start again elsewhere.',
    config: {
      ...DEFAULT_CONFIG,
      foodGrowth: { kind: 'spreading', pelletsPerTick: 0.5, spreadChance: 0.95, spreadRadius: 15 },
    },
  },
  {
    id: 'predators',
    name: 'Predators',
    description:
      'Balanced, with three predators from the start. Prey flee once a predator comes within their caution: watch speed and caution. Predators breed, far more slowly than prey: watch them boom and bust, and often die out (add more with the predator tool).',
    config: {
      ...DEFAULT_CONFIG,
      // Measured before predators bred (20 seeds, 6,000 ticks): even 4 from tick 0 never wiped out the
      // founders. With breeding (10 seeds, 30,000 ticks): predators died out in 8, prey in 1.
      initialPredators: 3,
    },
  },
  {
    id: 'famine',
    name: 'Famine',
    description:
      'Normal conditions, then food growth drops to a fifth at tick 3000 and recovers at tick 5000. Only a handful survive: which ones, and how fast does the population bounce back?',
    config: {
      ...DEFAULT_CONFIG,
      timeline: [
        // Measured over 10 seeds (D18): ×0.05 kills 6 worlds in 10; ×0.2 leaves ~5 survivors, none die out.
        { tick: 3000, label: 'Famine', foodFactor: 0.2 },
        { tick: 5000, label: 'Recovery', foodFactor: 1 },
      ],
    },
  },
  {
    id: 'seasons',
    name: 'Seasons',
    description: 'Summers with double food, winters with under a third, every 1500 ticks. Populations swell and shrink in rhythm.',
    config: {
      ...DEFAULT_CONFIG,
      timeline: seasons(1500, 200), // 300,000 ticks: well over an hour at 1×
    },
  },
]

export function findScenario(id: string): Scenario {
  const scenario = SCENARIOS.find((s) => s.id === id)
  if (!scenario) throw new Error(`Unknown scenario: ${id}`)
  return scenario
}
