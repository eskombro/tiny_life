/**
 * The energy model: what living, moving and seeing cost, and what eating gives.
 * This is where the trade-offs between traits are defined (see docs/decisions.md, D9).
 *
 *   burn per tick = metabolism × (basal + moveCost × distance^speedExponent + visionCost × vision^visionExponent)
 *   gain per meal = pelletEnergy × √metabolism
 *
 * Metabolism multiplies every cost (it is "how fast the body runs") but its benefit grows only
 * with its square root (diminishing returns in digestion). This gives metabolism a best value
 * that depends on how much food is around, instead of always evolving to an extreme.
 */

import type { EnergyParams } from './config.ts'
import type { Traits } from './genome.ts'

/** Energy burned during one tick in which the organism moved `distance` world units. */
export function energyBurned(traits: Traits, distance: number, params: EnergyParams): number {
  const moving = params.moveCost * distance ** params.speedExponent
  const seeing = params.visionCost * traits.vision ** params.visionExponent
  return traits.metabolism * (params.basal + moving + seeing)
}

/** Energy gained by eating one food pellet. */
export function energyFromPellet(traits: Traits, params: EnergyParams): number {
  return params.pelletEnergy * Math.sqrt(traits.metabolism)
}
