import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, type SimConfig } from './config.ts'
import { createWorld, dropFood, FOOD_DROP_GAP, FOOD_DROP_MAX, FOOD_DROP_MIN, FOOD_DROP_SPREAD, step } from './world.ts'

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

describe('spreading food growth', () => {
  function spreading(pelletsPerTick: number, spreadChance: number, maxFood = 10_000): SimConfig {
    return { ...growthOnly(pelletsPerTick, maxFood), foodGrowth: { kind: 'spreading', pelletsPerTick, spreadChance, spreadRadius: 15 } }
  }

  /** Average distance from each pellet to its nearest other pellet: small = clumped. */
  function meanGap(food: { x: number; y: number }[]): number {
    let sum = 0
    for (const a of food) {
      let best = Infinity
      for (const b of food) if (a !== b) best = Math.min(best, Math.hypot(a.x - b.x, a.y - b.y))
      sum += best
    }
    return sum / food.length
  }

  it('brings in the same amount of food as uniform growth: only the places change', () => {
    expect(foodAfter(spreading(2, 0.95), 100)).toBe(200)
    // Long run: the average of a random 0-or-1 per tick settles slowly (±0.002 after 40,000 ticks).
    expect(foodAfter(spreading(0.25, 0.95), 40_000) / 40_000).toBeCloseTo(0.25, 2)
  })

  it('never exceeds maxFood', () => {
    expect(foodAfter(spreading(5, 0.95, 120), 1000)).toBe(120)
  })

  it('with spreadChance 1, every pellet after the first sprouts within spreadRadius of an earlier one', () => {
    const world = createWorld(spreading(1, 1), 1)
    for (let i = 0; i < 200; i++) step(world)
    const [first, ...rest] = world.food
    expect(first).toBeDefined()
    rest.forEach((f, i) => {
      const earlier = world.food.slice(0, i + 1)
      expect(Math.min(...earlier.map((e) => Math.hypot(e.x - f.x, e.y - f.y)))).toBeLessThanOrEqual(15)
    })
  })

  it('clumps: pellets sit far closer together than the same number grown uniformly', () => {
    const grown = (config: SimConfig) => {
      const world = createWorld(config, 2)
      for (let i = 0; i < 300; i++) step(world)
      return world.food
    }
    const clumped = meanGap(grown(spreading(1, 0.95)))
    const scattered = meanGap(grown(growthOnly(1)))
    expect(clumped).toBeLessThan(scattered / 3)
  })

  it('lays out the starting food in patches too, not scattered', () => {
    const start = (foodGrowth: SimConfig['foodGrowth']) =>
      createWorld({ ...DEFAULT_CONFIG, initialPopulation: 0, initialFood: 200, foodGrowth }, 3).food
    const patchy = start({ kind: 'spreading', pelletsPerTick: 0, spreadChance: 0.95, spreadRadius: 15 })
    const scattered = start({ kind: 'uniform', pelletsPerTick: 0 })
    expect(patchy).toHaveLength(200)
    expect(meanGap(patchy)).toBeLessThan(meanGap(scattered) / 3)
  })

  it('keeps sprouts inside the world, and in the food grid', () => {
    const world = createWorld(spreading(3, 0.95), 1)
    for (let i = 0; i < 500; i++) step(world)
    for (const f of world.food) {
      expect(f.x).toBeGreaterThanOrEqual(0)
      expect(f.x).toBeLessThan(DEFAULT_CONFIG.width)
      expect(f.y).toBeGreaterThanOrEqual(0)
      expect(f.y).toBeLessThan(DEFAULT_CONFIG.height)
      expect(world.foodGrid.nearest(f.x, f.y, 1e-3)).toBe(f)
    }
  })
})

describe('dropping food by hand', () => {
  it('drops 2 to 4 pellets close to the point, apart from each other', () => {
    const world = createWorld(growthOnly(0), 1)
    for (let i = 0; i < 50; i++) {
      const dropped = dropFood(world, 500, 350)
      expect(dropped.length).toBeGreaterThanOrEqual(FOOD_DROP_MIN)
      expect(dropped.length).toBeLessThanOrEqual(FOOD_DROP_MAX)
      for (const f of dropped) expect(Math.hypot(f.x - 500, f.y - 350)).toBeLessThanOrEqual(FOOD_DROP_SPREAD)
      for (const a of dropped)
        for (const b of dropped) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(FOOD_DROP_GAP)
    }
  })

  it('varies: every size of cluster turns up, and no two clusters have the same shape', () => {
    const world = createWorld(growthOnly(0), 1)
    const shapes = Array.from({ length: 30 }, () => dropFood(world, 500, 350).map((f) => `${f.x.toFixed(2)},${f.y.toFixed(2)}`).join(' '))
    expect(new Set(shapes).size).toBe(shapes.length)
    const sizes = new Set(shapes.map((s) => s.split(' ').length))
    expect([...sizes].sort()).toEqual([2, 3, 4])
  })

  it('registers the pellets in the food grid, so organisms can find them', () => {
    const world = createWorld(growthOnly(0), 1)
    const [first] = dropFood(world, 500, 350)
    expect(world.foodGrid.nearest(first.x, first.y, 1)).toBe(first)
  })

  it('keeps pellets dropped at an edge inside the world', () => {
    const world = createWorld(growthOnly(0), 1)
    for (let i = 0; i < 20; i++) {
      for (const f of dropFood(world, 0, DEFAULT_CONFIG.height)) {
        expect(f.x).toBeGreaterThanOrEqual(0)
        expect(f.y).toBeLessThan(DEFAULT_CONFIG.height)
      }
    }
  })

  it('ignores maxFood: the cap is for growth, not for the user', () => {
    const world = createWorld(growthOnly(0, 0), 1)
    const dropped = dropFood(world, 500, 350)
    expect(world.food).toHaveLength(dropped.length)
    expect(dropped.length).toBeGreaterThan(0)
  })

  it('is deterministic: the same drop in the same world lands in the same places', () => {
    const at = () => dropFood(createWorld(growthOnly(0), 7), 200, 200).map((f) => [f.x, f.y])
    expect(at()).toEqual(at())
  })
})
