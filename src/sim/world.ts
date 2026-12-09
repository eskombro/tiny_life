/**
 * The world: its data, how it is created, and how it advances by one tick.
 *
 * `step()` MUTATES the world in place, for speed: copying thousands of organisms every tick
 * would waste memory and time. Code outside the engine (render, UI) never sees the live world,
 * only snapshots of it (see docs/decisions.md, D8).
 */

import type { SimConfig } from './config.ts'
import { energyBurned, energyFromPellet } from './energy.ts'
import { angleDiff, clamp } from './math.ts'
import { express, mutate, randomGenes, type Genes, type Traits } from './genome.ts'
import { Rng } from './rng.ts'

export interface Organism {
  /** Unique for the whole run, never reused. */
  id: number
  x: number
  y: number
  /** Direction of travel in radians (0 = right, π/2 = down: canvas y grows downwards). */
  heading: number
  energy: number
  /** Ticks lived so far. */
  age: number
  /** 0 for the initial population, parent's generation + 1 for offspring. */
  generation: number
  /** The parent's id, or null for the initial population. The basis for lineages later. */
  parentId: number | null
  genes: Genes
  /** Expressed once at birth from `genes`: traits never change during a life. */
  traits: Traits
}

export interface Food {
  id: number
  x: number
  y: number
}

export interface World {
  config: SimConfig
  /** Simulation time. The only clock the engine knows (D3). */
  tick: number
  /** The world's single source of randomness. */
  rng: Rng
  /** Next id to hand out. A counter, so ids are deterministic too. */
  nextId: number
  organisms: Organism[]
  food: Food[]
}

/** Build a fresh world. Same config + same seed ⇒ the very same world. */
export function createWorld(config: SimConfig, seed: number): World {
  const world: World = {
    config,
    tick: 0,
    rng: Rng.fromSeed(seed),
    nextId: 1,
    organisms: [],
    food: [],
  }
  // Order matters for determinism: food first, then organisms, each in a fixed loop.
  for (let i = 0; i < config.initialFood; i++) world.food.push(spawnFood(world))
  for (let i = 0; i < config.initialPopulation; i++) world.organisms.push(spawnInitialOrganism(world))
  return world
}

/**
 * Advance the world by one tick. The order of operations is part of the rules:
 *   1. each organism, in array order:
 *        sense (nearest visible food) -> steer -> move -> bounce off walls -> eat -> burn energy -> age
 *        -> reproduce (newborns are set aside, not added yet)
 *   2. remove the dead: out of energy, or too old
 *   3. add this tick's newborns at the end of the array (they act from the next tick)
 *   4. grow new food
 *
 * Known bias: organisms earlier in the array act first, so they win ties for the same pellet.
 * Deterministic, but not fair. Shuffling the order each tick (with the seeded RNG) would fix it.
 */
export function step(world: World): void {
  const { config, rng } = world
  // Births are collected here and added after the loop: pushing into `organisms` while iterating
  // over it would make newborns act in the tick they were born (and is a classic source of bugs).
  const newborns: Organism[] = []

  for (const org of world.organisms) {
    // Sense: the nearest pellet within vision, if any.
    const target = findNearestFood(world, org)

    // Steer: curve towards the target (limited turn rate), or wander if nothing is in sight.
    let distance = org.traits.speed
    if (target) {
      const dx = target.x - org.x
      const dy = target.y - org.y
      const turn = angleDiff(Math.atan2(dy, dx), org.heading)
      org.heading += clamp(turn, -config.maxTurn, config.maxTurn)
      // Don't overshoot: if the pellet is closer than a full stride, only cover the remaining distance.
      distance = Math.min(distance, Math.hypot(dx, dy))
    } else {
      // Wander: a small random turn, mostly tiny, occasionally sharp.
      org.heading += rng.gaussian(0, config.wanderTurn)
    }

    // Move.
    org.x += Math.cos(org.heading) * distance
    org.y += Math.sin(org.heading) * distance
    bounceOffWalls(org, config.width, config.height)

    // Eat the target if we reached it.
    if (target && Math.hypot(target.x - org.x, target.y - org.y) <= config.organismRadius) {
      org.energy += energyFromPellet(org.traits, config.energy)
      // Removing from `food` is safe here: we are iterating `organisms`, not `food`.
      world.food.splice(world.food.indexOf(target), 1)
    }

    // Pay for this tick: living, seeing, and the distance actually moved.
    org.energy -= energyBurned(org.traits, distance, config.energy)
    org.age++

    // Reproduce once energy reaches this organism's (inherited) threshold.
    if (org.energy > 0 && org.energy >= org.traits.reproductionThreshold) newborns.push(reproduce(world, org))
  }

  // filter() keeps survivors in their original order: removal never reshuffles anyone.
  world.organisms = world.organisms.filter((org) => org.energy > 0 && org.age < config.maxAge)
  world.organisms.push(...newborns)

  growFood(world)

  world.tick++
}

/** Add this tick's new pellets, according to the configured growth kind, never beyond maxFood. */
function growFood(world: World): void {
  const { config, rng } = world
  const growth = config.foodGrowth
  switch (growth.kind) {
    case 'uniform': {
      const count = stochasticRound(growth.pelletsPerTick, rng)
      for (let i = 0; i < count && world.food.length < config.maxFood; i++) world.food.push(spawnFood(world))
      return
    }
    default: {
      // Exhaustiveness check: if a new kind is added to FoodGrowth but not handled above,
      // `growth` is not `never` here and TypeScript refuses to compile.
      const unhandled: never = growth.kind
      throw new Error(`Unknown food growth kind: ${unhandled}`)
    }
  }
}

/**
 * Round a fractional amount to a whole number, randomly but fair on average:
 * 2.3 -> 2 (70% of the time) or 3 (30%). Always draws exactly one random number, so the RNG
 * is consumed identically every tick whatever the result.
 */
function stochasticRound(x: number, rng: Rng): number {
  const whole = Math.floor(x)
  return whole + (rng.chance(x - whole) ? 1 : 0)
}

/**
 * The nearest pellet within the organism's vision radius, or null.
 * Checks every pellet: O(organisms × food) per tick. Fine for now; a spatial grid comes in step 3.4.
 * Compares squared distances (no square root needed to know which is smaller).
 * On an exact tie, the pellet earliest in the array wins (strict <), so the result is deterministic.
 */
function findNearestFood(world: World, org: Organism): Food | null {
  let nearest: Food | null = null
  let nearestDist2 = org.traits.vision ** 2
  for (const f of world.food) {
    const dx = f.x - org.x
    const dy = f.y - org.y
    const dist2 = dx * dx + dy * dy
    if (dist2 < nearestDist2) {
      nearest = f
      nearestDist2 = dist2
    }
  }
  return nearest
}

function spawnFood(world: World): Food {
  return {
    id: world.nextId++,
    x: world.rng.range(0, world.config.width),
    y: world.rng.range(0, world.config.height),
  }
}

/**
 * A member of the initial population: random genes, random place.
 * Ages are staggered (0 to maxAge/2): if everyone started at 0, the whole founding population
 * would die of old age on the same tick, an artefact of the setup rather than of evolution.
 */
function spawnInitialOrganism(world: World): Organism {
  const { rng, config } = world
  const genes = randomGenes(rng)
  return {
    id: world.nextId++,
    x: rng.range(0, config.width),
    y: rng.range(0, config.height),
    heading: rng.range(0, 2 * Math.PI),
    energy: config.initialEnergy,
    age: rng.int(0, Math.floor(config.maxAge / 2)),
    generation: 0,
    parentId: null,
    genes,
    traits: express(genes),
  }
}

/**
 * Split a parent in two. The parent pays the fixed reproduction cost, then what is left is shared
 * equally: half stays with the parent, half goes to the child. The child inherits mutated genes and
 * starts right next to its parent.
 */
function reproduce(world: World, parent: Organism): Organism {
  const { rng, config } = world
  parent.energy = (parent.energy - config.reproductionCost) / 2

  const genes: Genes = mutate(parent.genes, rng, config.mutation)
  const angle = rng.range(0, 2 * Math.PI)
  const gap = 2 * config.organismRadius
  return {
    id: world.nextId++,
    x: clamp(parent.x + Math.cos(angle) * gap, 0, config.width),
    y: clamp(parent.y + Math.sin(angle) * gap, 0, config.height),
    heading: angle, // moving away from its parent
    energy: parent.energy,
    age: 0,
    generation: parent.generation + 1,
    parentId: parent.id,
    genes,
    traits: express(genes),
  }
}

/**
 * Keep an organism inside the world by reflecting it off the edges, like a ball:
 * the position is mirrored back inside and the heading flips on the axis it hit.
 */
function bounceOffWalls(org: Organism, width: number, height: number): void {
  if (org.x < 0) {
    org.x = -org.x
    org.heading = Math.PI - org.heading
  } else if (org.x > width) {
    org.x = 2 * width - org.x
    org.heading = Math.PI - org.heading
  }
  if (org.y < 0) {
    org.y = -org.y
    org.heading = -org.heading
  } else if (org.y > height) {
    org.y = 2 * height - org.y
    org.heading = -org.heading
  }
}
