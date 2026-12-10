import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, type SimConfig } from './config.ts'
import { addPredator } from './predators.ts'
import { isLifeOver, SummaryRecorder } from './summary.ts'
import { createWorld, step } from './world.ts'

/** No food: everyone starves or grows old soon. */
const starving: SimConfig = { ...DEFAULT_CONFIG, initialFood: 0, foodGrowth: { kind: 'uniform', pelletsPerTick: 0 }, maxAge: 50 }

describe('run summary', () => {
  it('records the peak and when it was first reached', () => {
    const world = createWorld(DEFAULT_CONFIG, 1)
    const recorder = new SummaryRecorder()
    let peak = 0
    let peakTick = 0
    for (let t = 0; t < 2000; t++) {
      recorder.record(world)
      if (world.organisms.length > peak) {
        peak = world.organisms.length
        peakTick = world.tick
      }
      step(world)
    }
    const s = recorder.get()
    expect(s.peakOrganisms).toBe(peak)
    expect(s.peakOrganismsTick).toBe(peakTick)
    expect(s.generations).toBeGreaterThan(0)
    expect(s.peakPredators).toBe(0)
    expect(s.organismsGoneTick).toBeNull()
  })

  it('dates the end of each side, and only then is life over', () => {
    const world = createWorld(starving, 1)
    addPredator(world, 500, 350)
    const recorder = new SummaryRecorder()
    recorder.record(world)
    while (world.organisms.length > 0) {
      step(world)
      recorder.record(world)
    }
    expect(recorder.get().organismsGoneTick).toBe(world.tick)
    expect(isLifeOver(world)).toBe(false) // the predator is still alive
    while (!isLifeOver(world)) {
      step(world)
      recorder.record(world)
    }
    const s = recorder.get()
    expect(s.predatorsGoneTick).toBe(world.tick)
    expect(s.predatorsGoneTick!).toBeGreaterThan(s.organismsGoneTick!)
    expect(s.ticks).toBe(world.tick)
    expect(s.peakPredators).toBe(1)
  })

  it('forgets a die-out once predators are added again', () => {
    const world = createWorld(DEFAULT_CONFIG, 1)
    const recorder = new SummaryRecorder()
    const predator = addPredator(world, 500, 350)
    recorder.record(world)
    world.predators = [] // as if it had starved
    recorder.record(world)
    expect(recorder.get().predatorsGoneTick).toBe(world.tick)
    world.predators = [predator]
    recorder.record(world)
    expect(recorder.get().predatorsGoneTick).toBeNull()
  })

  it('hands out copies', () => {
    const recorder = new SummaryRecorder()
    const before = recorder.get()
    recorder.record(createWorld(DEFAULT_CONFIG, 1))
    expect(before.peakOrganisms).toBe(0)
  })
})
