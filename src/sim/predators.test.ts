import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, type SimConfig } from './config.ts'
import { addPredator, stepPredators } from './predators.ts'
import { createWorld, placeFood, step, type World } from './world.ts'

const P = DEFAULT_CONFIG.predator

/**
 * A dish with no food and prey pinned where we put them: each is left "resting" for ever, so it
 * neither moves nor breeds, and a test can aim a predator at it.
 */
function dish(preyAt: [number, number][], config: Partial<SimConfig> = {}): World {
  const world = createWorld(
    { ...DEFAULT_CONFIG, initialPopulation: preyAt.length, initialFood: 0, foodGrowth: { kind: 'uniform', pelletsPerTick: 0 }, ...config },
    1,
  )
  world.organisms.forEach((org, i) => {
    org.x = preyAt[i][0]
    org.y = preyAt[i][1]
    org.restTicks = 1_000_000
  })
  return world
}

/** Step until the dish has `prey` organisms left (or give up): the number of ticks it took. */
function stepUntilPrey(world: World, prey: number, maxTicks = 200): number {
  for (let t = 1; t <= maxTicks; t++) {
    step(world)
    if (world.organisms.length === prey) return t
  }
  throw new Error(`still ${world.organisms.length} prey after ${maxTicks} ticks`)
}

describe('predators', () => {
  it('catches an organism it can see, gains energy, then rests to digest', () => {
    const world = dish([[530, 350]])
    const predator = addPredator(world, 500, 350)
    const ticks = stepUntilPrey(world, 0)
    expect(predator.restTicks).toBe(P.digestTicks)
    expect(predator.energy).toBeCloseTo(P.initialEnergy + P.energyPerCatch - P.upkeep * ticks, 9)
  })

  it('goes for the nearest organism, even one behind it', () => {
    const world = dish([[540, 350], [470, 350]]) // 40 ahead (if it faces right) and 30 behind
    const [ahead, behind] = world.organisms
    const predator = addPredator(world, 500, 350)
    predator.heading = 0
    stepUntilPrey(world, 1)
    expect(world.organisms).toEqual([ahead])
    expect(world.organisms).not.toContain(behind)
  })

  it('only sees within its vision: beyond it, it swims on at full stride', () => {
    // Prey straight behind. In sight, the predator turns round and slows right down (D40);
    // out of sight, it wanders on at full speed.
    const strideWithPreyBehindAt = (gap: number) => {
      const world = dish([[500 - gap, 350]])
      const predator = addPredator(world, 500, 350)
      predator.heading = 0
      step(world)
      return Math.hypot(predator.x - 500, predator.y - 350)
    }
    expect(strideWithPreyBehindAt(P.vision - 1)).toBeCloseTo(P.speed * 0.1, 9)
    expect(strideWithPreyBehindAt(P.vision + 1)).toBeCloseTo(P.speed, 9)
  })

  it('stays put while digesting, then hunts again', () => {
    const world = dish([[530, 350], [600, 350]])
    const predator = addPredator(world, 500, 350)
    stepUntilPrey(world, 1)
    const at = { x: predator.x, y: predator.y }
    for (let i = 0; i < P.digestTicks; i++) step(world)
    expect(predator).toMatchObject({ ...at, restTicks: 0 })
    stepUntilPrey(world, 0)
  })

  it('starves without prey', () => {
    const world = dish([], { predator: { ...P, initialEnergy: 10, upkeep: 1 } })
    addPredator(world, 500, 350)
    for (let i = 0; i < 9; i++) step(world)
    expect(world.predators).toHaveLength(1)
    step(world)
    expect(world.predators).toHaveLength(0)
  })

  it('dies of old age, however well fed', () => {
    const world = dish([], { predator: { ...P, maxAge: 5 } })
    addPredator(world, 500, 350)
    for (let i = 0; i < 4; i++) step(world)
    expect(world.predators).toHaveLength(1)
    step(world)
    expect(world.predators).toHaveLength(0)
  })

  it('starts in the world when the config asks for some (config.initialPredators)', () => {
    const world = createWorld({ ...DEFAULT_CONFIG, initialPredators: 3 }, 1)
    expect(world.predators).toHaveLength(3)
    for (const p of world.predators) {
      expect(p).toMatchObject({ energy: P.initialEnergy, age: 0, restTicks: 0 })
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThanOrEqual(DEFAULT_CONFIG.width)
    }
    // Placed after the organisms: the organisms are exactly those of the same world without predators.
    const plain = createWorld(DEFAULT_CONFIG, 1)
    expect(world.organisms).toEqual(plain.organisms)
  })

  it('splits once grown up and fed past the threshold: the cost is paid, the rest shared', () => {
    const world = dish([])
    const parent = addPredator(world, 500, 350)
    parent.age = P.maturity
    parent.energy = P.breedThreshold + 60
    step(world)
    expect(world.predators).toHaveLength(2)
    const [, child] = world.predators
    const shared = (P.breedThreshold + 60 - P.upkeep - P.breedCost) / 2
    expect(parent.energy).toBeCloseTo(shared, 9)
    expect(child).toMatchObject({ energy: parent.energy, age: 0, restTicks: 0 })
    expect(child.id).toBeGreaterThan(parent.id)
    expect(Math.hypot(child.x - parent.x, child.y - parent.y)).toBeCloseTo(2 * P.radius, 6)
  })

  it('does not split while young, however well fed', () => {
    const world = dish([])
    const young = addPredator(world, 500, 350)
    young.age = P.maturity - 10
    young.energy = P.breedThreshold * 3
    for (let i = 0; i < 9; i++) step(world)
    expect(world.predators).toHaveLength(1)
    step(world) // comes of age
    expect(world.predators).toHaveLength(2)
  })

  it('is added inside the world, with a fresh id', () => {
    const world = dish([[100, 100]])
    const predator = addPredator(world, -20, 99_999)
    expect(predator).toMatchObject({ x: 0, y: DEFAULT_CONFIG.height, energy: P.initialEnergy, age: 0, restTicks: 0 })
    expect(world.organisms[0].id).not.toBe(predator.id)
  })

  it('without predators, draws nothing from the RNG: worlds without any run as before', () => {
    const a = createWorld(DEFAULT_CONFIG, 3)
    const b = createWorld(DEFAULT_CONFIG, 3)
    stepPredators(a)
    expect(a.rng.float()).toBe(b.rng.float())
  })

  it('is deterministic: the same additions at the same ticks give the same run', () => {
    const run = () => {
      const world = createWorld(DEFAULT_CONFIG, 5)
      for (let i = 0; i < 500; i++) step(world)
      addPredator(world, 300, 300)
      addPredator(world, 700, 400)
      for (let i = 0; i < 1500; i++) step(world)
      return JSON.stringify([world.organisms.map((o) => [o.id, o.x, o.y]), world.predators])
    }
    expect(run()).toBe(run())
  })
})

describe('prey fleeing predators', () => {
  /**
   * One organism at (500, 350) facing right (heading 0), free to move, with a set vision and caution;
   * a predator at (px, 350) facing away; and a pellet at (foodX, 350) if given. Returns the organism
   * after one tick. Caution 1 by default: it flees any predator it sees.
   */
  function oneTick(px: number, foodX: number | null = null, vision = 50, caution = 1) {
    const world = dish([[500, 350]])
    const org = world.organisms[0]
    org.restTicks = 0
    org.heading = 0
    org.traits = { ...org.traits, vision, caution }
    const predator = addPredator(world, px, 350)
    predator.heading = px < 500 ? Math.PI : 0
    predator.restTicks = 1000 // digesting: it stays put, so only the prey acts
    if (foodX !== null) placeFood(world, foodX, 350)
    step(world)
    return org
  }

  it('runs straight on, at full stride, from a predator behind it', () => {
    const org = oneTick(470)
    expect(org.heading).toBe(0)
    expect(org.x).toBeCloseTo(500 + org.traits.speed, 9)
  })

  it('turns away from a predator ahead, slowing to turn like any turn', () => {
    const org = oneTick(530)
    expect(Math.abs(org.heading)).toBeCloseTo(DEFAULT_CONFIG.maxTurn, 9)
    expect(Math.hypot(org.x - 500, org.y - 350)).toBeCloseTo(org.traits.speed * 0.1, 9)
  })

  it('flees rather than eat: a pellet in reach is left if a predator is in sight', () => {
    const fleeing = oneTick(540, 515) // pellet ahead, predator just behind it
    expect(Math.abs(fleeing.heading)).toBeCloseTo(DEFAULT_CONFIG.maxTurn, 9)
  })

  it('only sees predators within its vision: beyond it, it goes for the food', () => {
    const feeding = oneTick(560, 515, 50) // the predator 60 away, the organism sees 50
    expect(feeding.heading).toBe(0)
  })

  it('flees only once a predator is within caution × vision', () => {
    // Vision 50, caution 0.5: it flees within 25. The predator is 30 away, then 20.
    expect(oneTick(530, 515, 50, 0.5).heading).toBe(0) // seen, but not close enough to fear: it feeds
    expect(Math.abs(oneTick(520, 515, 50, 0.5).heading)).toBeCloseTo(DEFAULT_CONFIG.maxTurn, 9)
  })

  it('with caution 0 never flees: it keeps feeding beside a predator', () => {
    expect(oneTick(512, 506, 50, 0).heading).toBe(0)
  })
})

describe('predators get in each other’s way (D45)', () => {
  it('turns away from a rival within crowdRadius instead of chasing prey', () => {
    const world = dish([[540, 350]]) // prey 40 ahead
    const hunter = addPredator(world, 500, 350)
    const rival = addPredator(world, 500 + P.crowdRadius - 10, 350) // further ahead, but too close
    rival.restTicks = 1000 // digesting: it stays put, so only the hunter acts
    hunter.heading = 0
    for (let t = 0; t < 60; t++) stepPredators(world)
    expect(world.organisms).toHaveLength(1) // the prey was never caught...
    expect(hunter.x).toBeLessThan(500) // ...the hunter turned back, away from its rival
  })

  it('hunts as before once the rival is beyond crowdRadius', () => {
    const world = dish([[540, 350]])
    const hunter = addPredator(world, 500, 350)
    addPredator(world, 500 - P.crowdRadius - 50, 350) // behind, out of range (and drifting away)
    hunter.heading = 0
    stepUntilPrey(world, 0)
    expect(hunter.restTicks).toBe(P.digestTicks)
  })

  it('with crowdRadius 0, predators ignore each other', () => {
    const world = dish([[540, 350]], { predator: { ...P, crowdRadius: 0 } })
    const hunter = addPredator(world, 500, 350)
    addPredator(world, 520, 350)
    hunter.heading = 0
    stepUntilPrey(world, 0)
  })
})
