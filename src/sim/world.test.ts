import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, type SimConfig } from './config.ts'
import { createWorld, step, type World } from './world.ts'

/** A world with no food at all, and none growing: energy can only go down. */
const BARREN: SimConfig = { ...DEFAULT_CONFIG, initialFood: 0, foodGrowth: { kind: 'uniform', pelletsPerTick: 0 } }

function run(world: World, ticks: number): World {
  for (let i = 0; i < ticks; i++) step(world)
  return world
}

describe('createWorld', () => {
  it('creates the configured number of organisms and food pellets', () => {
    const world = createWorld(DEFAULT_CONFIG, 1)
    expect(world.organisms).toHaveLength(DEFAULT_CONFIG.initialPopulation)
    expect(world.food).toHaveLength(DEFAULT_CONFIG.initialFood)
    expect(world.tick).toBe(0)
  })

  it('gives every entity a unique id', () => {
    const world = createWorld(DEFAULT_CONFIG, 1)
    const ids = [...world.organisms, ...world.food].map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('step', () => {
  it('keeps organisms in ascending id order (snapshots promise it: the page matches them up by id)', () => {
    const world = createWorld(DEFAULT_CONFIG, 3)
    for (let t = 0; t < 2000; t++) {
      step(world)
      const ids = world.organisms.map((o) => o.id)
      expect(ids).toEqual([...ids].sort((a, b) => a - b))
    }
  })

  it('advances the tick counter', () => {
    expect(run(createWorld(DEFAULT_CONFIG, 1), 5).tick).toBe(5)
  })

  it('makes organisms lose energy and age', () => {
    const world = createWorld(BARREN, 1) // no food: energy can only go down
    const org = world.organisms[0]
    const { energy, age } = org
    step(world)
    expect(org.energy).toBeLessThan(energy)
    expect(org.age).toBeCloseTo(age + org.traits.metabolism) // biological age (D44)
  })

  it('keeps every organism inside the world', () => {
    const world = createWorld(DEFAULT_CONFIG, 2)
    for (let t = 0; t < 2000; t++) {
      step(world)
      for (const org of world.organisms) {
        expect(org.x).toBeGreaterThanOrEqual(0)
        expect(org.x).toBeLessThanOrEqual(DEFAULT_CONFIG.width)
        expect(org.y).toBeGreaterThanOrEqual(0)
        expect(org.y).toBeLessThanOrEqual(DEFAULT_CONFIG.height)
      }
    }
  })

  it('removes organisms when their energy runs out (no food, so everyone starves)', () => {
    const world = run(createWorld(BARREN, 3), 5000)
    expect(world.organisms).toHaveLength(0)
  })

  it('lets thrifty organisms outlive expensive ones', () => {
    const world = createWorld(BARREN, 4)
    // Make one organism cheap to run and one expensive, everything else equal.
    const [thrifty, wasteful] = world.organisms
    // Thresholds out of reach, so neither reproduces: only running costs differ.
    thrifty.traits = { ...thrifty.traits, speed: 0.5, vision: 10, metabolism: 0.5, reproductionThreshold: 1e6 }
    wasteful.traits = { ...wasteful.traits, speed: 3, vision: 120, metabolism: 2, reproductionThreshold: 1e6 }
    while (world.organisms.includes(wasteful)) step(world)
    expect(world.organisms).toContain(thrifty)
  })
})

describe('determinism (D3)', () => {
  it('two worlds with the same seed are identical after 1000 ticks', () => {
    const a = run(createWorld(DEFAULT_CONFIG, 42), 1000)
    const b = run(createWorld(DEFAULT_CONFIG, 42), 1000)
    // Make sure the comparison is meaningful: a living world in which reproduction happened.
    expect(a.organisms.length).toBeGreaterThan(0)
    expect(a.organisms.some((org) => org.generation > 0)).toBe(true)
    // toEqual compares everything, recursively: every position, energy, gene, and the RNG state.
    expect(a).toEqual(b)
  })

  it('two worlds with different seeds differ', () => {
    const a = run(createWorld(DEFAULT_CONFIG, 42), 10)
    const b = run(createWorld(DEFAULT_CONFIG, 43), 10)
    expect(a).not.toEqual(b)
  })
})
