/**
 * A snapshot: a compact, read-only copy of the world, made for code outside the engine (D4, D8).
 *
 * Why not just hand out the World?
 *   - The World is mutated in place every tick (D8): whoever holds it sees it change under their feet.
 *   - The engine will run in a Web Worker (step 4). Messages between threads are COPIED, and copying a
 *     tree of objects (structured clone) is slow. A typed array's memory, though, can be TRANSFERRED:
 *     handed over to the other thread with no copy at all.
 *
 * So each organism is flattened into a row of numbers in one big Float64Array:
 *
 *     organisms = [ id, x, y, heading, ...  |  id, x, y, heading, ...  |  ... ]
 *                   └──── organism 0 ─────┘    └──── organism 1 ─────┘
 *
 * Field i of organism n is at `organisms[n * ORG.stride + i]`; ORG names the offsets.
 * Rows are in ascending id order (survivors keep their order, newborns get the next ids and go last),
 * so two snapshots can be matched organism by organism in one pass (see render/interpolation.ts).
 * The snapshot only carries what readers need. Adding a field = one line in ORG + one in takeSnapshot.
 */

import type { SimConfig } from './config.ts'
import type { World } from './world.ts'

/** Column offsets within one organism's row. `stride` is the row length. */
export const ORG = {
  id: 0,
  x: 1,
  y: 2,
  heading: 3,
  energy: 4,
  generation: 5,
  speed: 6,
  vision: 7,
  hue: 8,
  reproductionThreshold: 9,
  /** Ticks lived (the renderer draws the young smaller: see render/growth.ts). */
  age: 10,
  metabolism: 11,
  /** The tick of its latest split, -1 if none (the renderer marks fresh births). */
  lastSplit: 12,
  /** The caution gene's trait: how close (share of vision) a predator may come before it flees. */
  caution: 13,
  stride: 14,
} as const

/** Same idea for predators. Rows in ascending id order, like organisms. */
export const PRED = {
  id: 0,
  x: 1,
  y: 2,
  heading: 3,
  /** Energy as a share of a fresh predator's (0–1, capped): the renderer fades a hungry one. */
  fullness: 4,
  /** 1 while digesting a catch, else 0. */
  digesting: 5,
  stride: 6,
} as const

/** Same idea for food: [x, y, x, y, ...]. */
export const FOOD = {
  x: 0,
  y: 1,
  stride: 2,
} as const

export interface Snapshot {
  /** Which world this is a picture of (see World.seed). */
  seed: number
  tick: number
  /** The timeline's current effect (see World.foodFactor / eventLabel). */
  foodFactor: number
  eventLabel: string | null
  width: number
  height: number
  organismRadius: number
  /** The lifespan, in ticks (config.maxAge): with ORG.age, how far through its life an organism is. */
  maxAge: number
  /** The share of the lifespan spent growing up (config.maturity): the renderer draws childhood with it. */
  maturity: number
  organismCount: number
  /**
   * Float64 (not Float32) because ids keep growing for the whole run: Float32 only stores integers
   * exactly up to 2^24 ≈ 16.7 million, which a long run can pass. Float64 is exact up to 2^53.
   * `<ArrayBuffer>`: backed by a plain ArrayBuffer (not a SharedArrayBuffer), so it can be transferred.
   */
  organisms: Float64Array<ArrayBuffer>
  /** Body radius of every predator (config.predator.radius). */
  predatorRadius: number
  predatorCount: number
  predators: Float64Array<ArrayBuffer>
  foodCount: number
  /** Float32 is plenty for positions on screen, and halves the size. */
  food: Float32Array<ArrayBuffer>
}

/** Copy the world into a fresh snapshot. The snapshot shares no memory with the world. */
export function takeSnapshot(world: World): Snapshot {
  const { organisms: orgs, food: pellets, config } = world

  const organisms = new Float64Array(orgs.length * ORG.stride)
  for (let n = 0; n < orgs.length; n++) {
    const o = orgs[n]
    const row = n * ORG.stride
    organisms[row + ORG.id] = o.id
    organisms[row + ORG.x] = o.x
    organisms[row + ORG.y] = o.y
    organisms[row + ORG.heading] = o.heading
    organisms[row + ORG.energy] = o.energy
    organisms[row + ORG.generation] = o.generation
    organisms[row + ORG.speed] = o.traits.speed
    organisms[row + ORG.vision] = o.traits.vision
    organisms[row + ORG.hue] = o.traits.hue
    organisms[row + ORG.reproductionThreshold] = o.traits.reproductionThreshold
    organisms[row + ORG.age] = o.age
    organisms[row + ORG.metabolism] = o.traits.metabolism
    organisms[row + ORG.lastSplit] = o.lastSplitTick
    organisms[row + ORG.caution] = o.traits.caution
  }

  const predators = new Float64Array(world.predators.length * PRED.stride)
  for (let n = 0; n < world.predators.length; n++) {
    const p = world.predators[n]
    const row = n * PRED.stride
    predators[row + PRED.id] = p.id
    predators[row + PRED.x] = p.x
    predators[row + PRED.y] = p.y
    predators[row + PRED.heading] = p.heading
    predators[row + PRED.fullness] = Math.min(1, Math.max(0, p.energy / config.predator.initialEnergy))
    predators[row + PRED.digesting] = p.restTicks > 0 ? 1 : 0
  }

  const food = new Float32Array(pellets.length * FOOD.stride)
  for (let n = 0; n < pellets.length; n++) {
    food[n * FOOD.stride + FOOD.x] = pellets[n].x
    food[n * FOOD.stride + FOOD.y] = pellets[n].y
  }

  return {
    seed: world.seed,
    tick: world.tick,
    foodFactor: world.foodFactor,
    eventLabel: world.eventLabel,
    width: config.width,
    height: config.height,
    organismRadius: config.organismRadius,
    maxAge: config.maxAge,
    maturity: config.maturity,
    organismCount: orgs.length,
    organisms,
    predatorRadius: config.predator.radius,
    predatorCount: world.predators.length,
    predators,
    foodCount: pellets.length,
    food,
  }
}

/**
 * A snapshot of a dish with nothing in it, at tick 0: what the canvas shows before the first world
 * exists (behind the start window). Made from the config alone, so no world (and no worker) is needed.
 */
export function emptySnapshot(config: SimConfig): Snapshot {
  return {
    seed: 0,
    tick: 0,
    foodFactor: 1,
    eventLabel: null,
    width: config.width,
    height: config.height,
    organismRadius: config.organismRadius,
    maxAge: config.maxAge,
    maturity: config.maturity,
    organismCount: 0,
    organisms: new Float64Array(0),
    predatorRadius: config.predator.radius,
    predatorCount: 0,
    predators: new Float64Array(0),
    foodCount: 0,
    food: new Float32Array(0),
  }
}
