import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, type SimConfig } from './config.ts'
import { energyBurned } from './energy.ts'
import { express, type Genes } from './genome.ts'
import { createWorld, step, type Organism, type World } from './world.ts'

/** threshold gene 0.5 -> reproductionThreshold 120 */
const GENES: Genes = { speed: 0.5, vision: 0.5, metabolism: 0.5, reproductionThreshold: 0.5, caution: 0.5, hue: 0.5 }
const THRESHOLD = express(GENES).reproductionThreshold

/** An empty world without food or growth: only the organisms we add, and only reproduction can happen. */
function emptyWorld(overrides: Partial<SimConfig> = {}): World {
  return createWorld(
    {
      ...DEFAULT_CONFIG,
      initialPopulation: 0,
      initialFood: 0,
      foodGrowth: { kind: 'uniform', pelletsPerTick: 0 },
      maturity: 0, // these tests are about splitting itself: any age may split (maturity has its own tests)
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
    restTicks: 0,
    lastSplitTick: -1,
    generation: 3,
    parentId: null,
    family: 0,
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

  it('passes the family down unchanged (D47)', () => {
    const world = emptyWorld()
    const parent = addOrganism(world, 200)
    parent.family = 4
    step(world)
    expect(world.organisms[1].family).toBe(4)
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
    const org = addOrganism(world, 50, DEFAULT_CONFIG.maxAge - 1.5 * express(GENES).metabolism)
    step(world) // half a tick's ageing short of maxAge: still alive
    expect(world.organisms).toHaveLength(1)
    step(world) // past maxAge: dies
    expect(world.organisms).toHaveLength(0)
    expect(org.age).toBeGreaterThanOrEqual(DEFAULT_CONFIG.maxAge)
  })

  it('ages by its metabolism each tick: a fast body grows old sooner (D44)', () => {
    const world = emptyWorld()
    const slow = addOrganism(world, 50)
    const fast = addOrganism(world, 50)
    slow.traits = { ...slow.traits, metabolism: 0.5 }
    fast.traits = { ...fast.traits, metabolism: 2 }
    for (let i = 0; i < 10; i++) step(world)
    expect(slow.age).toBeCloseTo(5)
    expect(fast.age).toBeCloseTo(20)
  })

  it('so a fast body comes of age in fewer ticks', () => {
    const ticksToSplit = (metabolism: number) => {
      const world = emptyWorld({ maturity: 0.2 })
      const org = addOrganism(world, THRESHOLD + 1000) // plenty: this is about time, not energy
      org.traits = { ...org.traits, metabolism }
      let ticks = 0
      while (world.organisms.length === 1) {
        step(world)
        ticks++
      }
      return ticks
    }
    expect(ticksToSplit(2)).toBe(Math.ceil((0.2 * DEFAULT_CONFIG.maxAge) / 2))
    expect(ticksToSplit(0.5)).toBe(4 * ticksToSplit(2))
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

describe('resting after a split (breedingRest)', () => {
  it('keeps the parent where it is for exactly that many ticks, then lets it move', () => {
    const world = emptyWorld({ breedingRest: 5 })
    const parent = addOrganism(world, THRESHOLD + 10)
    step(world) // moves one stride, then splits: the rest starts now
    const where = { x: parent.x, y: parent.y }
    expect(parent.restTicks).toBe(5)

    for (let i = 0; i < 5; i++) {
      step(world)
      expect({ x: parent.x, y: parent.y }).toEqual(where)
    }
    step(world)
    expect(Math.hypot(parent.x - where.x, parent.y - where.y)).toBeGreaterThan(0)
  })

  it('still burns its base energy and ages while resting, but no movement cost', () => {
    const world = emptyWorld({ breedingRest: 5 })
    const parent = addOrganism(world, THRESHOLD + 10)
    step(world)
    const { energy, age } = parent
    step(world)
    expect(parent.age).toBeCloseTo(age + parent.traits.metabolism)
    expect(parent.energy).toBeCloseTo(energy - energyBurned(parent.traits, 0, world.config.energy))
  })

  it('records the tick of the split on the parent only', () => {
    const world = emptyWorld({ breedingRest: 5 })
    const parent = addOrganism(world, THRESHOLD + 10)
    const tick = world.tick
    step(world)
    expect(parent.lastSplitTick).toBe(tick)
    expect(world.organisms[1].lastSplitTick).toBe(-1)
  })

  it('lets the child leave at once', () => {
    const world = emptyWorld({ breedingRest: 5 })
    addOrganism(world, THRESHOLD + 10)
    step(world)
    const child = world.organisms[1]
    expect(child.restTicks).toBe(0)
    const where = { x: child.x, y: child.y }
    step(world)
    expect(Math.hypot(child.x - where.x, child.y - where.y)).toBeGreaterThan(0)
  })

  it('does nothing when set to 0 (the old rule)', () => {
    const world = emptyWorld({ breedingRest: 0 })
    const parent = addOrganism(world, THRESHOLD + 10)
    step(world)
    const where = { x: parent.x, y: parent.y }
    step(world)
    expect(Math.hypot(parent.x - where.x, parent.y - where.y)).toBeGreaterThan(0)
  })
})

describe('maturity: the young cannot split', () => {
  const ADULT_AGE = 0.2 * DEFAULT_CONFIG.maxAge

  it('does not split before maturity, even with energy to spare', () => {
    const world = emptyWorld({ maturity: 0.2 })
    addOrganism(world, THRESHOLD + 50, ADULT_AGE - 10)
    step(world)
    expect(world.organisms).toHaveLength(1)
  })

  it('splits as soon as it comes of age', () => {
    const world = emptyWorld({ maturity: 0.2 })
    const org = addOrganism(world, THRESHOLD + 50, ADULT_AGE - 3)
    while (org.age < ADULT_AGE - 1) {
      step(world)
      expect(world.organisms).toHaveLength(1)
    }
    step(world) // ages to ADULT_AGE during this tick, then splits
    expect(world.organisms).toHaveLength(2)
  })
})
