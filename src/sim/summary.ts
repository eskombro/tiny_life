/**
 * The run summary: a handful of exact figures about a whole run, shown when life has ended (D46).
 *
 * Why not read them off the stats history? The history merges rows as the run grows (history.ts):
 * a long run's peak is averaged away with its neighbours. These few numbers are cheap to keep exactly,
 * so they are kept here, updated every tick.
 */

import type { World } from './world.ts'

export interface RunSummary {
  /** Ticks the run lasted: the tick at which the last living thing was gone. */
  ticks: number
  peakOrganisms: number
  peakOrganismsTick: number
  /** 0 if there never were predators. */
  peakPredators: number
  peakPredatorsTick: number
  /** The highest generation that ever lived (0: the founders never split). */
  generations: number
  /** The tick the last organism died, or null while some are alive. */
  organismsGoneTick: number | null
  /**
   * The tick the last predator died, or null while some are alive or if there never were any.
   * Predators can be added again after dying out: this is when the LAST of them died.
   */
  predatorsGoneTick: number | null
}

/** A run is over when nothing is left alive: no organisms AND no predators. */
export function isLifeOver(world: World): boolean {
  return world.organisms.length === 0 && world.predators.length === 0
}

/** Keeps a RunSummary up to date. Call record() after creating the world and after every step. */
export class SummaryRecorder {
  private readonly summary: RunSummary = {
    ticks: 0,
    peakOrganisms: 0,
    peakOrganismsTick: 0,
    peakPredators: 0,
    peakPredatorsTick: 0,
    generations: 0,
    organismsGoneTick: null,
    predatorsGoneTick: null,
  }

  record(world: World): void {
    const s = this.summary
    const organisms = world.organisms.length
    const predators = world.predators.length
    s.ticks = world.tick

    // Strictly greater: a peak is dated by when it was first reached.
    if (organisms > s.peakOrganisms) {
      s.peakOrganisms = organisms
      s.peakOrganismsTick = world.tick
    }
    if (predators > s.peakPredators) {
      s.peakPredators = predators
      s.peakPredatorsTick = world.tick
    }
    // Generations only grow by one per split, but the newest ones can be anywhere in the array.
    for (const org of world.organisms) if (org.generation > s.generations) s.generations = org.generation

    if (organisms === 0) s.organismsGoneTick ??= world.tick
    if (predators > 0) s.predatorsGoneTick = null
    else if (s.peakPredators > 0) s.predatorsGoneTick ??= world.tick
  }

  /** A copy: the recorder keeps updating its own. */
  get(): RunSummary {
    return { ...this.summary }
  }
}
