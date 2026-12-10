/**
 * Statistics: one row of numbers describing the whole world at one tick.
 *
 * Laid out like a snapshot (D4): a row of a Float64Array, with STAT naming the column offsets, so a
 * long series of rows is one flat array that can be transferred between threads without copying.
 */

import type { GeneName } from './genome.ts'
import type { World } from './world.ts'

/**
 * The traits whose evolution we track: mean and standard deviation (spread) of each.
 * Hue is left out on purpose: it has no effect on survival (a neutral marker), and it's an angle,
 * so an ordinary mean is meaningless (the mean of 350° and 10° is 180°, the opposite colour).
 */
export const TRACKED_TRAITS = ['speed', 'vision', 'metabolism', 'reproductionThreshold', 'caution'] as const satisfies readonly GeneName[]
export type TrackedTrait = (typeof TRACKED_TRAITS)[number]

/** Column offsets within one stats row. `stride` is the row length. */
export const STAT = {
  population: 0,
  /** Lowest and highest population within the time a row covers (see History: rows are merged). */
  populationMin: 1,
  populationMax: 2,
  food: 3,
  /** Predators alive (a mean, once rows are merged: see History). */
  predators: 4,
  /** The timeline's food multiplier (1 without events). Lets charts shade famine or winter periods. */
  foodFactor: 5,
  /** Mean generation of the living: how many births separate them, on average, from the founders. */
  generation: 6,
  speed: 7,
  speedSd: 8,
  vision: 9,
  visionSd: 10,
  metabolism: 11,
  metabolismSd: 12,
  reproductionThreshold: 13,
  reproductionThresholdSd: 14,
  caution: 15,
  cautionSd: 16,
  stride: 17,
} as const

export type StatName = Exclude<keyof typeof STAT, 'stride'>

/**
 * Write the world's current statistics into `out` (a row of STAT.stride numbers).
 * Writes into an existing array rather than returning a new one: it runs often, for the whole run.
 * With no organisms, the per-organism columns (generation, traits) are NaN: there is nothing to average.
 */
export function measure(world: World, out: Float64Array): void {
  const orgs = world.organisms
  const n = orgs.length

  out[STAT.population] = n
  out[STAT.populationMin] = n
  out[STAT.populationMax] = n
  out[STAT.food] = world.food.length
  out[STAT.predators] = world.predators.length
  out[STAT.foodFactor] = world.foodFactor

  let generations = 0
  for (const org of orgs) generations += org.generation
  out[STAT.generation] = generations / n // 0 / 0 = NaN when n = 0

  for (const trait of TRACKED_TRAITS) {
    // Two passes (mean, then spread around it): simple, and numerically safer than one-pass formulas.
    let sum = 0
    for (const org of orgs) sum += org.traits[trait]
    const mean = sum / n
    let squares = 0
    for (const org of orgs) squares += (org.traits[trait] - mean) ** 2
    out[STAT[trait]] = mean
    out[STAT[`${trait}Sd`]] = Math.sqrt(squares / n) // spread of the population itself, not an estimate
  }
}

/**
 * Write the number of living members of each founder family into `out`, from `offset` on: one column
 * per family, in founding order (world.families). Kept apart from STAT because the number of families
 * differs from world to world (D47).
 */
export function measureFamilies(world: World, out: Float64Array, offset: number): void {
  out.fill(0, offset, offset + world.families.length)
  for (const org of world.organisms) out[offset + org.family]++
}
