import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, type SimConfig } from './config.ts'
import { energyBurned } from './energy.ts'
import { express, type Genes } from './genome.ts'
import { createWorld, step, type Organism, type World } from './world.ts'

/** threshold gene 0.5 -> reproductionThreshold 120 */
const GENES: Genes = { speed: 0.5, vision: 0.5, metabolism: 0.5, reproductionThreshold: 0.5, hue: 0.5 }
const THRESHOLD = express(GENES).reproductionThreshold

/** An empty world without food or growth: only the organisms we add, and only reproduction can happen. */
function emptyWorld(overrides: Partial<SimConfig> = {}): World {
  return createWorld(
    {
      ...DEFAULT_CONFIG,
      initialPopulation: 0,
      initialFood: 0,
      foodGrowth: { kind: 'uniform', pelletsPerTick: 0 },
      ...overrides,
    },
    1,
  )
}

function addOrganism(world: World, energy: number, age = 0): Organism {
  const org: Organism = {
    id: world.nextId++,
    x: 500,
    y: 350,
    heading: 0,
    energy,
    age,
    generation: 3,
    parentId: null,
    genes: GENES,
    traits: express(GENES),
  }
  world.organisms.push(org)
  return org
}

describe('reproduction', () => {
  it('does not reproduce below the threshold', () => {
    const world = emptyWorld()
    addOrganism(world, THRESHOLD - 10)
    step(world)
    expect(world.organisms).toHaveLength(1)
  })

  it('splits into two once energy reaches the threshold', () => {
    const world = emptyWorld()
    addOrganism(world, THRESHOLD + 10)
    step(world)
    expect(world.organisms).toHaveLength(2)
  })

  it('pays the fixed cost, then shares what is left equally', () => {
    const world = emptyWorld()
    const parent = addOrganism(world, 200)
    // Energy at the moment of reproducing = start - this tick's running cost.
    const atBirth = 200 - energyBurned(parent.traits, parent.traits.speed, DEFAULT_CONFIG.energy)
    step(world)
    const child = world.organisms[1]
    const expected = (atBirth - DEFAULT_CONFIG.reproductionCost) / 2
    expect(parent.energy).toBeCloseTo(expected)
    expect(child.energy).toBeCloseTo(expected)
  })

  it('gives the child a new id, its parent id, the next generation and age 0', () => {
    const world = emptyWorld()
    const parent = addOrganism(world, 200)
    step(world)
    const child = world.organisms[1]
    expect(child.id).not.toBe(parent.id)
    expect(child.parentId).toBe(parent.id)
    expect(child.generation).toBe(parent.generation + 1)
    expect(child.age).toBe(0) // born this tick and did not act yet
  })

  it('places the child next to its parent', () => {
    const world = emptyWorld()
    const parent = addOrganism(world, 200)
    step(world)
    const child = world.organisms[1]
    expect(Math.hypot(child.x - parent.x, child.y - parent.y)).toBeLessThan(4 * DEFAULT_CONFIG.organismRadius)
  })

  it('copies genes exactly with mutation off, and changes them with mutation on', () => {
    const exact = emptyWorld({ mutation: { rate: 0, size: 0.03 } })
    addOrganism(exact, 200)
    step(exact)
    expect(exact.organisms[1].genes).toEqual(GENES)

    const mutated = emptyWorld({ mutation: { rate: 1, size: 0.03 } })
    addOrganism(mutated, 200)
    step(mutated)
    expect(mutated.organisms[1].genes).not.toEqual(GENES)
    // Traits are expressed from the child's OWN genes, not copied from the parent.
    expect(mutated.organisms[1].traits).toEqual(express(mutated.organisms[1].genes))
  })
})

describe('ageing', () => {
  it('dies of old age at maxAge, even with plenty of energy', () => {
    const world = emptyWorld()
    addOrganism(world, 50, DEFAULT_CONFIG.maxAge - 2)
    step(world) // age maxAge - 1: still alive
    expect(world.organisms).toHaveLength(1)
    step(world) // age maxAge: dies
    expect(world.organisms).toHaveLength(0)
  })

  it('staggers the ages of the initial population so they do not all die on the same tick', () => {
    const world = createWorld(DEFAULT_CONFIG, 1)
    const ages = world.organisms.map((org) => org.age)
    expect(Math.max(...ages)).toBeLessThan(DEFAULT_CONFIG.maxAge / 2)
    expect(new Set(ages).size).toBeGreaterThan(DEFAULT_CONFIG.initialPopulation / 2)
  })
})

describe('evolution, end to end', () => {
  it('produces later generations and keeps the population alive for a while', () => {
    const world = createWorld(DEFAULT_CONFIG, 5)
    for (let i = 0; i < 6000; i++) step(world) // twice maxAge: the founders are all gone
    expect(world.organisms.length).toBeGreaterThan(0)
    expect(world.organisms.every((org) => org.generation > 0)).toBe(true)
  })
})
