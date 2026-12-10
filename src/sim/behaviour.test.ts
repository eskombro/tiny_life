/**
 * Behaviour tests use hand-built scenes: an empty world, then organisms and pellets placed exactly
 * where we want them. Each test checks one rule in isolation.
 */
import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from './config.ts'
import { energyFromPellet } from './energy.ts'
import { express, type Genes } from './genome.ts'
import { createWorld, placeFood, step, type Organism, type World } from './world.ts'

const MID_GENES: Genes = { speed: 0.5, vision: 0.5, metabolism: 0.5, reproductionThreshold: 0.5, caution: 0.5, hue: 0.5 }

function emptyWorld(): World {
  const noGrowth = { kind: 'uniform', pelletsPerTick: 0 } as const
  return createWorld({ ...DEFAULT_CONFIG, initialPopulation: 0, initialFood: 0, foodGrowth: noGrowth }, 1)
}

function addOrganism(world: World, x: number, y: number, heading = 0): Organism {
  const org: Organism = {
    id: world.nextId++,
    x,
    y,
    heading,
    energy: 50, // below the threshold even after a meal, so these scenes never reproduce
    age: 0,
    restTicks: 0,
    lastSplitTick: -1,
    generation: 0,
    parentId: null,
    family: 0,
    genes: MID_GENES,
    traits: express(MID_GENES),
  }
  world.organisms.push(org)
  return org
}

/** Through the engine's placeFood, so the pellet is also registered in the food grid. */
function addFood(world: World, x: number, y: number) {
  return placeFood(world, x, y)
}

describe('seeking food', () => {
  it('turns towards a visible pellet', () => {
    const world = emptyWorld()
    const org = addOrganism(world, 500, 350, 0) // facing right
    addFood(world, 500, 350 - 40) // straight "up" (negative y), well within vision
    step(world)
    expect(org.heading).toBeLessThan(0) // turned towards negative angles, i.e. upwards…
    expect(org.heading).toBeCloseTo(-DEFAULT_CONFIG.maxTurn) // …but by at most maxTurn
  })

  it('ignores a pellet beyond its vision radius', () => {
    const world = emptyWorld()
    const org = addOrganism(world, 100, 350, 0)
    addFood(world, 100 + org.traits.vision + 50, 350)
    step(world)
    expect(world.food).toHaveLength(1)
    // With nothing in sight it wanders: its heading changes randomly, not by exactly 0 or maxTurn.
    expect(Math.abs(org.heading)).not.toBeCloseTo(DEFAULT_CONFIG.maxTurn)
  })

  it('goes for the nearest of several visible pellets', () => {
    const world = emptyWorld()
    addOrganism(world, 500, 350, 0)
    const near = addFood(world, 510, 350)
    const far = addFood(world, 530, 350)
    while (world.food.length === 2 && world.tick < 100) step(world) // until the first meal
    expect(world.food).toEqual([far]) // the near one was eaten first
    expect(world.food).not.toContain(near)
  })

  it('slows down to turn: full stride straight ahead, a short one when the pellet is beside it', () => {
    const ahead = emptyWorld()
    const straight = addOrganism(ahead, 500, 350, 0)
    addFood(ahead, 560, 350)
    step(ahead)
    expect(straight.x - 500).toBeCloseTo(straight.traits.speed)

    const beside = emptyWorld()
    const turning = addOrganism(beside, 500, 350, 0)
    addFood(beside, 500, 350 - 40) // 90° off its heading
    step(beside)
    const stride = Math.hypot(turning.x - 500, turning.y - 350)
    expect(stride).toBeCloseTo(turning.traits.speed * Math.cos(Math.PI / 2 - DEFAULT_CONFIG.maxTurn))
  })

  it('a fast organism reaches a pellet right beside it instead of circling it (D40)', () => {
    const world = emptyWorld()
    const fast = { ...MID_GENES, speed: 1 } // the fastest: its turning circle is 12 units, its reach 5
    const org = addOrganism(world, 500, 350, 0)
    org.genes = fast
    org.traits = express(fast)
    addFood(world, 500, 350 - 8) // beside it, inside its full-speed turning circle
    while (world.food.length === 1 && world.tick < 40) step(world)
    expect(world.food).toHaveLength(0)
    expect(world.tick).toBeLessThan(15) // pivots and eats; a loop would take ~25 ticks
  })
})

describe('eating', () => {
  it('eats a reached pellet: the pellet disappears and energy goes up', () => {
    const world = emptyWorld()
    const org = addOrganism(world, 500, 350, 0)
    addFood(world, 501, 350) // already within reach
    step(world)
    expect(world.food).toHaveLength(0)
    // Gained a pellet, paid one tick of costs: clearly more than it started with.
    expect(org.energy).toBeGreaterThan(50 + energyFromPellet(org.traits, DEFAULT_CONFIG.energy) - 1)
  })

  it('reaches and eats a pellet a few strides away', () => {
    const world = emptyWorld()
    const org = addOrganism(world, 500, 350, 0)
    addFood(world, 500 + 6 * org.traits.speed, 350) // straight ahead, ~6 strides
    for (let i = 0; i < 10; i++) step(world)
    expect(world.food).toHaveLength(0)
  })

  it('lets only one organism eat a contested pellet', () => {
    const world = emptyWorld()
    const first = addOrganism(world, 499, 350, 0)
    const second = addOrganism(world, 501, 350, Math.PI)
    addFood(world, 500, 350) // equally close to both
    step(world)
    expect(world.food).toHaveLength(0)
    // Array order decides (the known bias): the first organism ate, the second did not.
    expect(first.energy).toBeGreaterThan(second.energy)
  })
})

describe('the point of eating', () => {
  it('organisms live longer in a world with food than in a barren one', () => {
    const ticksUntilExtinct = (initialFood: number) => {
      // No regrowth: with it, the population might never die out and this would loop forever.
      const noGrowth = { kind: 'uniform', pelletsPerTick: 0 } as const
      const world = createWorld({ ...DEFAULT_CONFIG, initialFood, foodGrowth: noGrowth }, 7)
      // Safety limit: a test should fail, never hang.
      while (world.organisms.length > 0 && world.tick < 100_000) step(world)
      return world.tick
    }
    expect(ticksUntilExtinct(400)).toBeGreaterThan(ticksUntilExtinct(0))
  })
})
