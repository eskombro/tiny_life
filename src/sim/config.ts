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

/**
 * How food grows back. A discriminated union: each `kind` carries only the parameters it needs.
 * Planned later: 'spreading' (pellets sprout near existing ones) and 'regions' (fertile zones).
 */
export type FoodGrowth = {
  /** Pellets appear anywhere, at a constant average rate. */
  kind: 'uniform'
  /**
   * Average new pellets per tick (may be fractional: 0.4 = one pellet every 2.5 ticks on average).
   * Energy entering the world per tick = pelletsPerTick × pelletEnergy: this sets how many
   * organisms the world can support.
   */
  pelletsPerTick: number
}

export interface SimConfig {
  /** World size in world units. Organisms bounce off the edges. */
  width: number
  height: number
  initialPopulation: number
  initialFood: number
  /** Food stops growing at this many pellets. */
  maxFood: number
  foodGrowth: FoodGrowth
  /** Energy each organism starts with. */
  initialEnergy: number
  /** Body radius of every organism, in world units. A pellet within this distance can be eaten. */
  organismRadius: number
  /** Standard deviation of the random heading change per tick, in radians (how "wiggly" wandering is). */
  wanderTurn: number
  /** Maximum heading change per tick when steering towards food, in radians. */
  maxTurn: number
  energy: EnergyParams
}

export const DEFAULT_CONFIG: SimConfig = {
  width: 1000,
  height: 700,
  initialPopulation: 60,
  initialFood: 200,
  maxFood: 300,
  foodGrowth: { kind: 'uniform', pelletsPerTick: 0.5 },
  initialEnergy: 100,
  organismRadius: 5,
  wanderTurn: 0.15,
  maxTurn: 0.25,
  energy: {
    basal: 0.05,
    moveCost: 0.05,
    speedExponent: 1,
    visionCost: 0.001,
    visionExponent: 1,
    pelletEnergy: 30,
  },
}
