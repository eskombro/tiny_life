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
import { express, randomGenes, type Genes, type Traits } from './genome.ts'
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
  for (let i = 0; i < config.initialPopulation; i++) world.organisms.push(spawnOrganism(world, randomGenes(world.rng)))
  return world
}

/**
 * Advance the world by one tick. The order of operations is part of the rules:
 *   1. each organism, in array order:
 *        sense (nearest visible food) -> steer -> move -> bounce off walls -> eat -> burn energy -> age
 *   2. remove organisms whose energy ran out
 *   3. grow new food
 *
 * Known bias: organisms earlier in the array act first, so they win ties for the same pellet.
 * Deterministic, but not fair. Shuffling the order each tick (with the seeded RNG) would fix it.
 */
export function step(world: World): void {
  const { config, rng } = world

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
  }

  // filter() keeps survivors in their original order: removal never reshuffles anyone.
  world.organisms = world.organisms.filter((org) => org.energy > 0)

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

function spawnOrganism(world: World, genes: Genes): Organism {
  const { rng, config } = world
  return {
    id: world.nextId++,
    x: rng.range(0, config.width),
    y: rng.range(0, config.height),
    heading: rng.range(0, 2 * Math.PI),
    energy: config.initialEnergy,
    age: 0,
    generation: 0,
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
