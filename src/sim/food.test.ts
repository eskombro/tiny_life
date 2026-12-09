import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, type SimConfig } from './config.ts'
import { createWorld, step } from './world.ts'

/** No organisms (nothing eats), no initial food: we watch growth alone. */
function growthOnly(pelletsPerTick: number, maxFood = 10_000): SimConfig {
  return { ...DEFAULT_CONFIG, initialPopulation: 0, initialFood: 0, maxFood, foodGrowth: { kind: 'uniform', pelletsPerTick } }
}

function foodAfter(config: SimConfig, ticks: number, seed = 1): number {
  const world = createWorld(config, seed)
  for (let i = 0; i < ticks; i++) step(world)
  return world.food.length
}

describe('uniform food growth', () => {
  it('grows nothing when the rate is 0', () => {
    expect(foodAfter(growthOnly(0), 1000)).toBe(0)
  })

  it('grows exactly the rate per tick when the rate is a whole number', () => {
    expect(foodAfter(growthOnly(2), 100)).toBe(200)
  })

  it('grows a fractional rate correctly on average (stochastic rounding)', () => {
    // 0.25 per tick over 10,000 ticks ≈ 2,500 pellets.
    expect(foodAfter(growthOnly(0.25), 10_000) / 10_000).toBeCloseTo(0.25, 2)
  })

  it('never exceeds maxFood', () => {
    expect(foodAfter(growthOnly(5, 120), 1000)).toBe(120)
  })

  it('places new pellets inside the world', () => {
    const world = createWorld(growthOnly(3), 1)
    for (let i = 0; i < 300; i++) step(world)
    for (const f of world.food) {
      expect(f.x).toBeGreaterThanOrEqual(0)
      expect(f.x).toBeLessThan(DEFAULT_CONFIG.width)
      expect(f.y).toBeGreaterThanOrEqual(0)
      expect(f.y).toBeLessThan(DEFAULT_CONFIG.height)
    }
  })

  it('regrows food after organisms eat it', () => {
    const world = createWorld(DEFAULT_CONFIG, 3)
    let lowest = world.food.length
    for (let i = 0; i < 3000; i++) {
      step(world)
      lowest = Math.min(lowest, world.food.length)
    }
    expect(world.food.length).toBeGreaterThan(lowest)
  })
})
