import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, type SimConfig } from '../sim/config.ts'
import { takeSnapshot } from '../sim/snapshot.ts'
import { createWorld, step } from '../sim/world.ts'
import { MAX_TICKS_PER_ADVANCE, SimulationHost, TICKS_PER_SECOND } from './host.ts'
import { transferables, type FromWorker } from './protocol.ts'

/** Ask the host for a snapshot, failing the test if it doesn't send one. */
function snapshotOf(host: SimulationHost): FromWorker {
  const reply = host.handle({ type: 'requestSnapshot' })
  if (!reply) throw new Error('expected a snapshot reply')
  return reply
}

/** Call advance() like a timer firing every `intervalMs`, for `seconds` of real time. */
function runFor(host: SimulationHost, seconds: number, intervalMs = 1000 / 60): number {
  let ticks = 0
  for (let t = 0; t <= seconds * 1000 + 1e-9; t += intervalMs) ticks += host.advance(t)
  return ticks
}

describe('SimulationHost', () => {
  it('has nothing to send before init', () => {
    expect(new SimulationHost().handle({ type: 'requestSnapshot' })).toBeNull()
  })

  it('sends a snapshot of the fresh world after init', () => {
    const host = new SimulationHost()
    expect(host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 5 })).toBeNull() // init needs no reply
    const reply = snapshotOf(host)
    expect(reply.seed).toBe(5)
    expect(reply.snapshot.tick).toBe(0)
    expect(reply.snapshot.organismCount).toBe(DEFAULT_CONFIG.initialPopulation)
  })

  it('runs TICKS_PER_SECOND ticks per second of real time, whatever the timer interval', () => {
    for (const interval of [1000 / 60, 10, 25]) {
      const host = new SimulationHost()
      host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 1 })
      expect(runFor(host, 2, interval)).toBe(2 * TICKS_PER_SECOND)
    }
  })

  it('never runs more than MAX_TICKS_PER_ADVANCE ticks in one call', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 1 })
    host.advance(0)
    expect(host.advance(10_000)).toBe(MAX_TICKS_PER_ADVANCE) // 10 s stall: the backlog is dropped
  })

  it('does not change the simulation: same ticks as stepping the world directly', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 3 })
    const ticks = runFor(host, 5)

    const world = createWorld(DEFAULT_CONFIG, 3)
    for (let i = 0; i < ticks; i++) step(world)

    expect(snapshotOf(host).snapshot).toEqual(takeSnapshot(world))
  })

  it('restarts an extinct world with the next seed', () => {
    // No food and a very short life: everyone is dead within a few ticks.
    const doomed: SimConfig = {
      ...DEFAULT_CONFIG,
      initialFood: 0,
      foodGrowth: { kind: 'uniform', pelletsPerTick: 0 },
      maxAge: 2,
    }
    const host = new SimulationHost()
    host.handle({ type: 'init', config: doomed, seed: 10 })

    let t = 0
    host.advance(t)
    for (let i = 0; i < 100 && snapshotOf(host).seed === 10; i++) host.advance((t += 1000 / 60))

    const reply = snapshotOf(host)
    expect(reply.seed).toBe(11)
    expect(reply.snapshot.organismCount).toBe(doomed.initialPopulation) // a fresh population
  })
})

describe('transferables', () => {
  it('moves the snapshot buffers: the receiver gets the data, the sender keeps empty arrays', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 1 })
    const sent = snapshotOf(host)
    const before = { organisms: sent.snapshot.organisms.slice(), food: sent.snapshot.food.slice() }

    // structuredClone with `transfer` is exactly what postMessage does to a message.
    const received = structuredClone(sent, { transfer: transferables(sent) })

    expect(received.snapshot.organisms).toEqual(before.organisms)
    expect(received.snapshot.food).toEqual(before.food)
    expect(sent.snapshot.organisms.length).toBe(0) // "detached": the memory now belongs to the receiver
    expect(sent.snapshot.food.length).toBe(0)
  })
})
