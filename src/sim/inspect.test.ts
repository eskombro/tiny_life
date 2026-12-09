import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from './config.ts'
import { describeOrganism, findOrganism } from './inspect.ts'
import { createWorld, step, type World } from './world.ts'

/** Run a default world until some organism has both a living parent and a living child. */
function worldWithFamilies(): World {
  const world = createWorld(DEFAULT_CONFIG, 1)
  for (let i = 0; i < 2000; i++) {
    step(world)
    const ids = new Set(world.organisms.map((o) => o.id))
    const hasThreeGenerations = world.organisms.some(
      (o) => o.parentId !== null && ids.has(o.parentId) && world.organisms.some((c) => c.parentId === o.id),
    )
    if (hasThreeGenerations) return world
  }
  throw new Error('no family found in 2000 ticks')
}

describe('findOrganism', () => {
  it('finds by id, and returns undefined for an unknown id', () => {
    const world = createWorld(DEFAULT_CONFIG, 1)
    const org = world.organisms[10]
    expect(findOrganism(world, org.id)).toBe(org)
    expect(findOrganism(world, -1)).toBeUndefined()
  })
})

describe('describeOrganism', () => {
  it('reports the organism, its family and the world tick', () => {
    const world = worldWithFamilies()
    const ids = new Set(world.organisms.map((o) => o.id))
    const org = world.organisms.find(
      (o) => o.parentId !== null && ids.has(o.parentId) && world.organisms.some((c) => c.parentId === o.id),
    )!
    const details = describeOrganism(world, org)

    expect(details).toMatchObject({
      id: org.id,
      tick: world.tick,
      energy: org.energy,
      age: org.age,
      maxAge: DEFAULT_CONFIG.maxAge,
      adultAge: DEFAULT_CONFIG.maturity * DEFAULT_CONFIG.maxAge,
      generation: org.generation,
      parentId: org.parentId,
      parentAlive: true,
    })
    expect(details.livingChildren).toBe(world.organisms.filter((c) => c.parentId === org.id).length)
    expect(details.livingChildren).toBeGreaterThan(0)
  })

  it('says the parent is not alive for founders', () => {
    const world = createWorld(DEFAULT_CONFIG, 1)
    const details = describeOrganism(world, world.organisms[0])
    expect(details.parentId).toBeNull()
    expect(details.parentAlive).toBe(false)
    expect(details.livingChildren).toBe(0)
  })

  it('is a copy: later ticks do not change it', () => {
    const world = createWorld(DEFAULT_CONFIG, 1)
    const org = world.organisms[0]
    const details = describeOrganism(world, org)
    const frozen = structuredClone(details)
    org.genes.speed = 0.123 // even a direct change to the organism must not leak into the details
    for (let i = 0; i < 10; i++) step(world)
    expect(details).toEqual(frozen)
  })
})
