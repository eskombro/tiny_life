/**
 * Predators: hunters of organisms, added by hand with the predator tool.
 *
 * Deliberately simple for a first step:
 *   - every predator is the same (no genes: config.predator is all there is to one);
 *   - it hunts the nearest organism it can see, steering like an organism does (movement.ts);
 *   - unless a rival is within config.predator.crowdRadius: then it turns away from it instead (D45), so
 *     crowded predators spread out and catch less, and their numbers level off before the prey run out;
 *   - a catch removes the organism and feeds the predator, which then rests to digest;
 *   - it burns a flat upkeep every tick, and dies when it runs out of energy or grows old;
 *   - once grown up and well fed, it splits in two, like an organism but far more slowly (config.predator).
 *     The child is an exact copy: predators have no genes, so nothing to inherit or mutate.
 * Prey flee a predator once it comes within their caution gene's share of their vision (world.ts step,
 * movement.ts steerAway).
 */

import { clamp } from './math.ts'
import { moveForward, steerAway, steerTowards } from './movement.ts'
import type { Organism, World } from './world.ts'

export interface Predator {
  /** From the world's id counter: unique for the run, shared with organisms and food. */
  id: number
  x: number
  y: number
  /** Direction of travel in radians (0 = right, π/2 = down). */
  heading: number
  energy: number
  /** Ticks lived so far. */
  age: number
  /** Ticks left digesting after a catch: 0 = hunting. */
  restTicks: number
}

/**
 * A predator at (x, y), facing a random way: the user adding one by hand.
 * The heading comes from the world's RNG, so an addition is part of the run like a food drop:
 * the same additions at the same ticks give the same run. Kept inside the world.
 */
export function addPredator(world: World, x: number, y: number): Predator {
  const { config } = world
  const predator: Predator = {
    id: world.nextId++,
    x: clamp(x, 0, config.width),
    y: clamp(y, 0, config.height),
    heading: world.rng.range(0, 2 * Math.PI),
    energy: config.predator.initialEnergy,
    age: 0,
    restTicks: 0,
  }
  world.predators.push(predator)
  return predator
}

/**
 * One tick for every predator, in array order: hunt (or digest), burn, age, perhaps split. Then the
 * starved and the old are removed, and the newborns join at the end (they act from the next tick).
 * A world without predators draws nothing from the RNG here, so worlds where none was ever added
 * run exactly as they did before predators existed.
 */
export function stepPredators(world: World): void {
  if (world.predators.length === 0) return
  const { config, rng } = world
  const params = config.predator
  const newborns: Predator[] = []

  for (const predator of world.predators) {
    if (predator.restTicks > 0) {
      predator.restTicks--
    } else {
      // A rival too close comes first: turn away from it rather than hunt (interference, D45).
      const rival = params.crowdRadius > 0 ? findNearestPredator(world, predator.x, predator.y, params.crowdRadius, predator) : null
      const prey = rival ? null : findNearestPrey(world, predator)
      let distance = params.speed
      if (rival) {
        distance = steerAway(predator, rival.x, rival.y, params.speed, config.maxTurn)
      } else if (prey) {
        distance = steerTowards(predator, prey.x, prey.y, params.speed, config.maxTurn)
      } else {
        predator.heading += rng.gaussian(0, config.wanderTurn)
      }
      moveForward(predator, distance, config.width, config.height)

      if (prey && Math.hypot(prey.x - predator.x, prey.y - predator.y) <= params.radius + config.organismRadius) {
        // The catch: the organism is gone at once (it can't also be caught by the next predator).
        world.organisms.splice(world.organisms.indexOf(prey), 1)
        predator.energy += params.energyPerCatch
        predator.restTicks = params.digestTicks
      }
    }
    predator.energy -= params.upkeep
    predator.age++

    if (predator.energy >= params.breedThreshold && predator.age >= params.maturity) {
      newborns.push(splitPredator(world, predator))
    }
  }

  world.predators = world.predators.filter((p) => p.energy > 0 && p.age < params.maxAge)
  world.predators.push(...newborns)
}

/**
 * Split a predator in two, as organisms split: the parent pays the fixed cost, then what is left is
 * shared equally. The child starts beside its parent, heading away from it, and hunts at once.
 * No rest after splitting: a predator usually crosses the threshold with a catch, and digests then.
 */
function splitPredator(world: World, parent: Predator): Predator {
  const { config } = world
  parent.energy = (parent.energy - config.predator.breedCost) / 2
  const angle = world.rng.range(0, 2 * Math.PI)
  const gap = 2 * config.predator.radius
  return {
    id: world.nextId++,
    x: clamp(parent.x + Math.cos(angle) * gap, 0, config.width),
    y: clamp(parent.y + Math.sin(angle) * gap, 0, config.height),
    heading: angle,
    energy: parent.energy,
    age: 0,
    restTicks: 0,
  }
}

/**
 * The nearest predator within `range` of (x, y), or null: what an organism flees (range = its vision ×
 * its caution), or a predator's nearest rival (`except` = itself). A plain scan, like
 * findNearestPrey; with no predators it returns at once (and so changes nothing in a world without any).
 */
export function findNearestPredator(world: World, x: number, y: number, range: number, except?: Predator): Predator | null {
  let best: Predator | null = null
  let bestDistance = range
  for (const predator of world.predators) {
    if (predator === except) continue
    const d = Math.hypot(predator.x - x, predator.y - y)
    if (d <= bestDistance) {
      best = predator
      bestDistance = d
    }
  }
  return best
}

/**
 * The nearest organism within vision, or null. A plain scan of every organism: fine for a handful of
 * predators. Many predators would call for a spatial grid over organisms, like the one over food.
 */
function findNearestPrey(world: World, predator: Predator): Organism | null {
  let best: Organism | null = null
  let bestDistance = world.config.predator.vision
  for (const org of world.organisms) {
    const d = Math.hypot(org.x - predator.x, org.y - predator.y)
    if (d <= bestDistance) {
      best = org
      bestDistance = d
    }
  }
  return best
}
