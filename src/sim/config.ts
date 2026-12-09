/**
 * Every tunable number of the simulation, in one place.
 * UI sliders will edit this; scenarios (famine, abundance…) will simply be different configs.
 */

export interface EnergyParams {
  /** Energy burned per tick just by being alive, before the metabolism multiplier. */
  basal: number
  /** Cost coefficient for moving: moveCost × distance^speedExponent. */
  moveCost: number
  /** 1 = linear (cost per distance is the same at any speed), 2 = quadratic (fast is costly). */
  speedExponent: number
  /** Cost coefficient for seeing: visionCost × radius^visionExponent. */
  visionCost: number
  /** 1 = linear in vision radius. */
  visionExponent: number
  /** Base energy in one food pellet, before the metabolism bonus. */
  pelletEnergy: number
}

export interface SimConfig {
  /** World size in world units. Organisms bounce off the edges. */
  width: number
  height: number
  initialPopulation: number
  initialFood: number
  /** Energy each organism starts with. */
  initialEnergy: number
  /** Standard deviation of the random heading change per tick, in radians (how "wiggly" wandering is). */
  wanderTurn: number
  energy: EnergyParams
}

export const DEFAULT_CONFIG: SimConfig = {
  width: 1000,
  height: 700,
  initialPopulation: 60,
  initialFood: 200,
  initialEnergy: 100,
  wanderTurn: 0.15,
  energy: {
    basal: 0.05,
    moveCost: 0.05,
    speedExponent: 1,
    visionCost: 0.001,
    visionExponent: 1,
    pelletEnergy: 30,
  },
}
