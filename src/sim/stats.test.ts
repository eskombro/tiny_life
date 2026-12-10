import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from './config.ts'
import { measure, STAT } from './stats.ts'
import { createWorld } from './world.ts'

describe('measure', () => {
  it('counts organisms, predators and food, and reads the timeline factor', () => {
    const world = createWorld({ ...DEFAULT_CONFIG, initialPredators: 2 }, 1)
    world.foodFactor = 0.2
    const row = new Float64Array(STAT.stride)
    measure(world, row)
    expect(row[STAT.population]).toBe(DEFAULT_CONFIG.initialPopulation)
    expect(row[STAT.populationMin]).toBe(DEFAULT_CONFIG.initialPopulation)
    expect(row[STAT.populationMax]).toBe(DEFAULT_CONFIG.initialPopulation)
    expect(row[STAT.food]).toBe(DEFAULT_CONFIG.initialFood)
    expect(row[STAT.predators]).toBe(2)
    expect(row[STAT.foodFactor]).toBe(0.2)
    expect(row[STAT.generation]).toBe(0) // all founders
  })

  it('computes the mean and spread of each tracked trait', () => {
    const world = createWorld({ ...DEFAULT_CONFIG, initialPopulation: 2 }, 1)
    const [a, b] = world.organisms
    a.traits.speed = 1
    b.traits.speed = 3
    a.generation = 4
    b.generation = 6
    const row = new Float64Array(STAT.stride)
    measure(world, row)
    expect(row[STAT.speed]).toBe(2)
    expect(row[STAT.speedSd]).toBe(1) // both are 1 away from the mean
    expect(row[STAT.generation]).toBe(5)
  })

  it('gives NaN (not 0) for averages over an empty population', () => {
    const world = createWorld({ ...DEFAULT_CONFIG, initialPopulation: 0 }, 1)
    const row = new Float64Array(STAT.stride)
    measure(world, row)
    expect(row[STAT.population]).toBe(0)
    expect(row[STAT.speed]).toBeNaN()
    expect(row[STAT.generation]).toBeNaN()
  })
})
