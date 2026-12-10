/**
 * Every tunable number of the simulation, in one place.
 * UI sliders will edit this; scenarios (famine, abundance…) will simply be different configs.
 */

import type { MutationParams } from './genome.ts'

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
  /**
   * How a meal's energy grows with metabolism: pelletEnergy × metabolism^digestionExponent.
   * Below 1 on purpose: a faster body digests more, but not in proportion to what it burns.
   * 0.5 (D9) pinned metabolism to its floor; 0.85 lets it settle mid-range (D44).
   */
  digestionExponent: number
}

/**
 * How food grows back. A discriminated union: each `kind` carries only the parameters it needs.
 * Every kind has `pelletsPerTick`, so the world's energy income is set the same way whatever the
 * pattern (and the food slider works for all). Planned later: 'regions' (fertile zones).
 */
export type FoodGrowth =
  | {
      /** Pellets appear anywhere, at a constant average rate. */
      kind: 'uniform'
      /**
       * Average new pellets per tick (may be fractional: 0.4 = one pellet every 2.5 ticks on average).
       * Energy entering the world per tick = pelletsPerTick × pelletEnergy: this sets how many
       * organisms the world can support.
       */
      pelletsPerTick: number
    }
  | {
      /**
       * Pellets mostly sprout next to existing ones, so food gathers in patches that grow, get
       * eaten out, and start again elsewhere. Same income as 'uniform': only WHERE food appears changes.
       */
      kind: 'spreading'
      pelletsPerTick: number
      /** Chance (0–1) that a new pellet sprouts near an existing one; otherwise it lands anywhere, seeding a new patch. */
      spreadChance: number
      /** How far from its parent pellet a sprout can land (world units). */
      spreadRadius: number
    }

/**
 * Predators: hunters of organisms. Every predator is the same: no genes, so these numbers are the
 * whole of what a predator is. They eat organisms, never pellets. They breed like organisms (split
 * in two once they have enough energy), but far more slowly.
 */
export interface PredatorParams {
  /** Full stride per tick, in world units (organisms' speed trait spans 0.5–3). */
  speed: number
  /** How far it sees organisms, in world units. */
  vision: number
  /** Body radius. It catches an organism whose body touches its own (radius + organismRadius). */
  radius: number
  /** Energy a hand-added predator starts with. Also "full" for drawing: a hungry predator fades. */
  initialEnergy: number
  /** Energy burned every tick, moving or not. initialEnergy / upkeep = ticks it lasts without a catch. */
  upkeep: number
  /** Energy gained from each organism caught. */
  energyPerCatch: number
  /**
   * Ticks it rests after a catch, digesting: no hunting, no moving. Caps how fast one predator can
   * empty the dish (at most one catch per digestTicks), and gives prey nearby a moment to get away.
   */
  digestTicks: number
  /** Age (in ticks) at which a predator dies of old age. */
  maxAge: number
  /** Age (in ticks) before which a predator cannot split, however well fed. */
  maturity: number
  /** Energy needed to split. Well above initialEnergy: several catches must be saved up first. */
  breedThreshold: number
  /** Energy lost in each split, before the rest is shared equally with the child. */
  breedCost: number
  /**
   * Interference (D45): a predator with a rival closer than this (world units) turns away from it instead
   * of hunting. Crowded predators spread out and lose time, so each catches less the more of them
   * there are. 0 = predators ignore each other.
   */
  crowdRadius: number
}

export interface SimConfig {
  /** World size in world units. Organisms bounce off the edges. */
  width: number
  height: number
  initialPopulation: number
  /** Predators placed at random when a world is created (more can be added by hand). 0 = none. */
  initialPredators: number
  initialFood: number
  /** Food stops growing at this many pellets. */
  maxFood: number
  foodGrowth: FoodGrowth
  /** Energy each organism starts with. */
  initialEnergy: number
  /** Age (in ticks) at which an organism dies of old age. */
  maxAge: number
  /**
   * The share of the lifespan (0–1) an organism spends growing up: before maturity × maxAge ticks it
   * cannot split, whatever its energy. Also the age the renderer draws it fully grown (growth.ts), so
   * the small ones on screen are exactly the ones that can't breed yet.
   */
  maturity: number
  /**
   * Energy lost each time an organism reproduces, before the rest is split in half with its child.
   * A FIXED amount on purpose: it weighs more on low reproduction thresholds (10 of 40 = 25%) than
   * on high ones (10 of 200 = 5%), which makes the threshold a genuine trade-off.
   */
  reproductionCost: number
  /**
   * Ticks a parent rests where it is after splitting: no seeking, turning or moving (it still burns
   * its base energy and ages). 0 = no rest. Breeding then costs time as well as energy.
   */
  breedingRest: number
  mutation: MutationParams
  /** Body radius of every organism, in world units. A pellet within this distance can be eaten. */
  organismRadius: number
  /** Standard deviation of the random heading change per tick, in radians (how "wiggly" wandering is). */
  wanderTurn: number
  /** Maximum heading change per tick when steering towards food, in radians. */
  maxTurn: number
  energy: EnergyParams
  predator: PredatorParams
  /**
   * Scheduled events, sorted by tick. Only read when a world is created (like initialPopulation):
   * a new world replays it from the start. Part of the config so that seed + config reproduce a
   * scenario run exactly.
   */
  timeline: TimelineEvent[]
}

/**
 * A scheduled change in the environment (scenarios, D18). Events don't edit the config (the user
 * owns it, through the sliders): they set the world's own `foodFactor`, which multiplies food growth.
 */
export interface TimelineEvent {
  /** The tick from which the event is in effect. */
  tick: number
  /** Shown to the user, e.g. "Famine". */
  label: string
  /** Multiplier on food growth from this tick on (1 = normal, 0 = none). */
  foodFactor: number
}

export const DEFAULT_CONFIG: SimConfig = {
  width: 1000,
  height: 700,
  initialPopulation: 16, // D43 (was 8, D39)
  initialPredators: 0,
  initialFood: 200,
  maxFood: 300,
  foodGrowth: { kind: 'uniform', pelletsPerTick: 0.5 },
  initialEnergy: 100,
  maxAge: 3000,
  maturity: 0.2,
  reproductionCost: 10,
  breedingRest: 30,
  mutation: { rate: 0.2, size: 0.03 },
  organismRadius: 5,
  wanderTurn: 0.15,
  maxTurn: 0.25,
  energy: {
    basal: 0.05,
    moveCost: 0.05,
    speedExponent: 2,
    visionCost: 0.001,
    visionExponent: 1,
    pelletEnergy: 30,
    digestionExponent: 0.85, // D44 (was 0.5, D9)
  },
  predator: {
    speed: 2,
    vision: 90,
    radius: 7,
    initialEnergy: 100,
    upkeep: 0.1,
    energyPerCatch: 40,
    digestTicks: 120,
    maxAge: 6000,
    maturity: 1500,
    breedThreshold: 300,
    breedCost: 40,
    crowdRadius: 120, // D45
  },
  timeline: [],
}
