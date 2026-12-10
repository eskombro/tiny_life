import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from './config.ts'
import { addPredator } from './predators.ts'
import { FOOD, ORG, PRED, takeSnapshot } from './snapshot.ts'
import { createWorld, step } from './world.ts'

describe('takeSnapshot', () => {
  it('copies every organism into its row, in world order', () => {
    const world = createWorld(DEFAULT_CONFIG, 1)
    for (let i = 0; i < 50; i++) step(world)
    const snap = takeSnapshot(world)

    expect(snap.tick).toBe(world.tick)
    expect(snap.maxAge).toBe(DEFAULT_CONFIG.maxAge)
    expect(snap.organismCount).toBe(world.organisms.length)
    expect(snap.organisms.length).toBe(world.organisms.length * ORG.stride)

    world.organisms.forEach((o, n) => {
      const row = n * ORG.stride
      expect(snap.organisms[row + ORG.id]).toBe(o.id)
      expect(snap.organisms[row + ORG.x]).toBe(o.x)
      expect(snap.organisms[row + ORG.y]).toBe(o.y)
      expect(snap.organisms[row + ORG.heading]).toBe(o.heading)
      expect(snap.organisms[row + ORG.energy]).toBe(o.energy)
      expect(snap.organisms[row + ORG.generation]).toBe(o.generation)
      expect(snap.organisms[row + ORG.speed]).toBe(o.traits.speed)
      expect(snap.organisms[row + ORG.vision]).toBe(o.traits.vision)
      expect(snap.organisms[row + ORG.hue]).toBe(o.traits.hue)
      expect(snap.organisms[row + ORG.reproductionThreshold]).toBe(o.traits.reproductionThreshold)
      expect(snap.organisms[row + ORG.age]).toBe(o.age)
      expect(snap.organisms[row + ORG.metabolism]).toBe(o.traits.metabolism)
      expect(snap.organisms[row + ORG.lastSplit]).toBe(o.lastSplitTick)
    })
  })

  it('copies every predator, with its fullness capped at 1 and whether it is digesting', () => {
    const world = createWorld(DEFAULT_CONFIG, 1)
    const hungry = addPredator(world, 100, 200)
    const fed = addPredator(world, 300, 400)
    hungry.energy = DEFAULT_CONFIG.predator.initialEnergy / 4
    fed.energy = DEFAULT_CONFIG.predator.initialEnergy * 3
    fed.restTicks = 5
    const snap = takeSnapshot(world)

    expect(snap.predatorCount).toBe(2)
    expect(snap.predatorRadius).toBe(DEFAULT_CONFIG.predator.radius)
    const row = (n: number) => Array.from(snap.predators.subarray(n * PRED.stride, (n + 1) * PRED.stride))
    expect(row(0)).toEqual([hungry.id, 100, 200, hungry.heading, 0.25, 0])
    expect(row(1)).toEqual([fed.id, 300, 400, fed.heading, 1, 1])
  })

  it('copies food positions (to Float32 precision)', () => {
    const world = createWorld(DEFAULT_CONFIG, 1)
    const snap = takeSnapshot(world)

    expect(snap.foodCount).toBe(world.food.length)
    world.food.forEach((f, n) => {
      expect(snap.food[n * FOOD.stride + FOOD.x]).toBeCloseTo(f.x, 3)
      expect(snap.food[n * FOOD.stride + FOOD.y]).toBeCloseTo(f.y, 3)
    })
  })

  it('is independent of the world: stepping the world does not change an old snapshot', () => {
    const world = createWorld(DEFAULT_CONFIG, 1)
    const snap = takeSnapshot(world)
    const frozen = { tick: snap.tick, organisms: snap.organisms.slice(), food: snap.food.slice() }

    for (let i = 0; i < 20; i++) step(world)

    expect(snap.tick).toBe(frozen.tick)
    expect(snap.organisms).toEqual(frozen.organisms)
    expect(snap.food).toEqual(frozen.food)
  })

  it('does not change the world (taking a snapshot must not affect determinism)', () => {
    const a = createWorld(DEFAULT_CONFIG, 7)
    const b = createWorld(DEFAULT_CONFIG, 7)
    for (let i = 0; i < 200; i++) {
      step(a)
      takeSnapshot(a) // b never gets snapshotted
      step(b)
    }
    expect(takeSnapshot(a)).toEqual(takeSnapshot(b))
  })

  it('keeps ids exact even beyond Float32 range', () => {
    const world = createWorld(DEFAULT_CONFIG, 1)
    world.organisms[0].id = 2 ** 24 + 1 // Float32 would round this to 2^24
    expect(takeSnapshot(world).organisms[ORG.id]).toBe(2 ** 24 + 1)
  })
})
