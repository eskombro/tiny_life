/**
 * The world: its data, how it is created, and how it advances by one tick.
 *
 * `step()` MUTATES the world in place, for speed: copying thousands of organisms every tick
 * would waste memory and time. Code outside the engine (render, UI) never sees the live world,
 * only snapshots of it (see docs/decisions.md, D8).
 */

import type { SimConfig } from './config.ts'
import { energyBurned } from './energy.ts'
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
 *   1. each organism, in array order: turn, move, bounce off walls, burn energy, age
 *   2. remove organisms whose energy ran out
 */
export function step(world: World): void {
  const { config, rng } = world

  for (const org of world.organisms) {
    // Wander: a small random turn, mostly tiny, occasionally sharp.
    org.heading += rng.gaussian(0, config.wanderTurn)

    // Move at full speed for now (seeking food and resting come later).
    const distance = org.traits.speed
    org.x += Math.cos(org.heading) * distance
    org.y += Math.sin(org.heading) * distance
    bounceOffWalls(org, config.width, config.height)

    org.energy -= energyBurned(org.traits, distance, config.energy)
    org.age++
  }

  // filter() keeps survivors in their original order: removal never reshuffles anyone.
  world.organisms = world.organisms.filter((org) => org.energy > 0)

  world.tick++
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
