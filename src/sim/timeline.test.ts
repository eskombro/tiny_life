import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, type SimConfig } from './config.ts'
import { SCENARIOS } from './scenarios.ts'
import { takeSnapshot } from './snapshot.ts'
import { createWorld, setConfig, step } from './world.ts'

/** No organisms (so nothing eats) and a known food growth: food count = pellets grown. */
const GARDEN: SimConfig = {
  ...DEFAULT_CONFIG,
  initialPopulation: 0,
  initialFood: 0,
  maxFood: 1_000_000,
  foodGrowth: { kind: 'uniform', pelletsPerTick: 1 },
}

describe('timeline', () => {
  it('applies each event at its exact tick, and no earlier', () => {
    const world = createWorld(
      {
        ...GARDEN,
        timeline: [
          { tick: 3, label: 'A', foodFactor: 0.5 },
          { tick: 5, label: 'B', foodFactor: 0 },
        ],
      },
      1,
    )
    const seen: [number, string | null, number][] = []
    for (let i = 0; i <= 6; i++) {
      seen.push([world.tick, world.eventLabel, world.foodFactor])
      step(world)
    }
    expect(seen).toEqual([
      [0, null, 1],
      [1, null, 1],
      [2, null, 1],
      [3, 'A', 0.5],
      [4, 'A', 0.5],
      [5, 'B', 0],
      [6, 'B', 0],
    ])
  })

  it('applies events scheduled for tick 0 when the world is created', () => {
    const world = createWorld({ ...GARDEN, timeline: [{ tick: 0, label: 'Start', foodFactor: 3 }] }, 1)
    expect(world.foodFactor).toBe(3)
    expect(world.eventLabel).toBe('Start')
  })

  it('multiplies food growth by foodFactor (0 ⇒ no growth at all)', () => {
    const world = createWorld({ ...GARDEN, timeline: [{ tick: 10, label: 'Stop', foodFactor: 0 }] }, 1)
    for (let i = 0; i < 10; i++) step(world)
    const grown = world.food.length
    expect(grown).toBe(10) // 1 pellet per tick, exactly (stochastic rounding of 1 is always 1)
    for (let i = 0; i < 100; i++) step(world)
    expect(world.food.length).toBe(grown)
  })

  it('is untouched by live config changes (the user and the timeline own different state)', () => {
    const world = createWorld({ ...GARDEN, timeline: [{ tick: 2, label: 'A', foodFactor: 0.5 }] }, 1)
    step(world)
    step(world)
    setConfig(world, { ...world.config, timeline: [], maxFood: 10 }) // a slider move, timeline gone from config
    expect(world.foodFactor).toBe(0.5)
    expect(world.timeline).toHaveLength(1) // the world keeps the timeline it was created with
  })

  it('is deterministic: same seed and timeline ⇒ same run', () => {
    const famine = SCENARIOS.find((s) => s.id === 'famine')!.config
    const a = createWorld(famine, 4)
    const b = createWorld(famine, 4)
    for (let i = 0; i < 3500; i++) {
      step(a)
      step(b)
    }
    expect(a.eventLabel).toBe('Famine')
    expect(takeSnapshot(a)).toEqual(takeSnapshot(b))
  })
})

describe('scenarios', () => {
  it('have unique ids and timelines sorted by tick, with non-negative factors', () => {
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length)
    for (const { config } of SCENARIOS) {
      config.timeline.forEach((event, i) => {
        expect(event.foodFactor).toBeGreaterThanOrEqual(0)
        if (i > 0) expect(event.tick).toBeGreaterThan(config.timeline[i - 1].tick)
      })
    }
  })

  it('each run without errors', () => {
    for (const { config } of SCENARIOS) {
      const world = createWorld(config, 1)
      for (let i = 0; i < 300; i++) step(world)
      expect(world.tick).toBe(300)
    }
  })
})
