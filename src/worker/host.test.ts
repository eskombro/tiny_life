import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, type SimConfig } from '../sim/config.ts'
import type { HistoryData } from '../sim/history.ts'
import { takeSnapshot } from '../sim/snapshot.ts'
import { createWorld, step } from '../sim/world.ts'
import { MAX_TICKS_PER_ADVANCE, SimulationHost } from './host.ts'
import { TICKS_PER_SECOND, transferables, type FromWorker } from './protocol.ts'

/** Ask the host for a snapshot, failing the test if it doesn't send one. */
function snapshotOf(host: SimulationHost): Extract<FromWorker, { type: 'snapshot' }> {
  const reply = host.handle({ type: 'requestSnapshot' })
  if (reply?.type !== 'snapshot') throw new Error('expected a snapshot reply')
  return reply
}

/** Same for the stats history. */
function historyOf(host: SimulationHost): HistoryData {
  const reply = host.handle({ type: 'requestHistory' })
  if (reply?.type !== 'history') throw new Error('expected a history reply')
  return reply.history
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
    expect(reply.snapshot.seed).toBe(5)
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

  /** No food and a very short life: every organism is dead within a few ticks. */
  const doomed: SimConfig = {
    ...DEFAULT_CONFIG,
    initialFood: 0,
    foodGrowth: { kind: 'uniform', pelletsPerTick: 0 },
    maxAge: 2,
  }
  const stepUntilEnded = (host: SimulationHost, max = 100) => {
    for (let i = 0; i < max && !snapshotOf(host).run.ended; i++) host.handle({ type: 'stepOnce' })
  }

  it('stops a world once nothing is left alive, and reports its summary (D46)', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: doomed, seed: 10 })
    stepUntilEnded(host)

    const { snapshot, run } = snapshotOf(host)
    expect(run.ended).not.toBeNull()
    expect(run.ended!.ticks).toBe(snapshot.tick)
    expect(run.ended!.peakOrganisms).toBeGreaterThanOrEqual(doomed.initialPopulation) // some split before dying
    expect(snapshot.seed).toBe(10) // no restart: the world stays as it ended
    expect(snapshot.organismCount).toBe(0)

    host.handle({ type: 'stepOnce' })
    expect(runFor(host, 1)).toBe(0)
    expect(snapshotOf(host).snapshot.tick).toBe(snapshot.tick) // and it no longer ticks
  })

  it('keeps running while predators outlive the organisms: they starve on screen', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: { ...doomed, initialPredators: 1 }, seed: 10 })
    for (let i = 0; i < 20; i++) host.handle({ type: 'stepOnce' })
    const { snapshot, run } = snapshotOf(host)
    expect(snapshot.organismCount).toBe(0)
    expect(snapshot.predatorCount).toBe(1)
    expect(run.ended).toBeNull()
  })

  it('a new world clears the end', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: doomed, seed: 10 })
    stepUntilEnded(host)
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 11 })
    expect(snapshotOf(host).run.ended).toBeNull()
    host.handle({ type: 'stepOnce' })
    expect(snapshotOf(host).snapshot.tick).toBe(1)
  })
})

describe('SimulationHost controls', () => {
  /** A host with a world, whose clock has already seen time 0. */
  function startedHost(): SimulationHost {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 1 })
    host.advance(0)
    return host
  }
  const tickOf = (host: SimulationHost) => snapshotOf(host).snapshot.tick

  it('runs no ticks while paused', () => {
    const host = startedHost()
    host.handle({ type: 'setPaused', paused: true })
    for (let t = 0; t <= 2000; t += 10) expect(host.advance(t)).toBe(0)
    expect(tickOf(host)).toBe(0)
  })

  it('resumes smoothly: the paused time is not owed afterwards', () => {
    const host = startedHost()
    host.handle({ type: 'setPaused', paused: true })
    for (let t = 0; t <= 5000; t += 10) host.advance(t) // 5 s paused
    host.handle({ type: 'setPaused', paused: false })
    expect(host.advance(5010)).toBeLessThanOrEqual(1) // 10 ms later: at most one tick, no burst
  })

  it('runs exactly one tick on stepOnce, even while paused', () => {
    const host = startedHost()
    host.handle({ type: 'setPaused', paused: true })
    host.handle({ type: 'stepOnce' })
    host.handle({ type: 'stepOnce' })
    expect(tickOf(host)).toBe(2)
  })

  it('runs ticksPerSecond ticks per second after setSpeed, including fast speeds', () => {
    for (const ticksPerSecond of [30, 120, 480]) {
      const host = new SimulationHost()
      host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 1 })
      host.handle({ type: 'setSpeed', ticksPerSecond })
      expect(runFor(host, 2, 10)).toBe(2 * ticksPerSecond)
    }
  })

  it('rejects a speed of zero or less (pausing is a separate message)', () => {
    const host = startedHost()
    expect(() => host.handle({ type: 'setSpeed', ticksPerSecond: 0 })).toThrow(RangeError)
    expect(() => host.handle({ type: 'setSpeed', ticksPerSecond: -60 })).toThrow(RangeError)
  })

  it('init replaces the world but keeps the pause state', () => {
    const host = startedHost()
    host.handle({ type: 'setPaused', paused: true })
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 99 })
    host.advance(1000)
    const { snapshot } = snapshotOf(host)
    expect(snapshot.seed).toBe(99)
    expect(snapshot.tick).toBe(0) // still paused
  })
})

describe('SimulationHost setConfig', () => {
  it('applies live changes from the next tick (no food growth ⇒ food never increases)', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 1 })
    host.handle({ type: 'setConfig', config: { ...DEFAULT_CONFIG, foodGrowth: { kind: 'uniform', pelletsPerTick: 0 } } })

    let food = snapshotOf(host).snapshot.foodCount
    for (let i = 0; i < 300; i++) {
      host.handle({ type: 'stepOnce' })
      const now = snapshotOf(host).snapshot.foodCount
      expect(now).toBeLessThanOrEqual(food)
      food = now
    }
  })

  it('refuses to resize a running world', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 1 })
    const bigger = { ...DEFAULT_CONFIG, width: DEFAULT_CONFIG.width * 2 }
    expect(() => host.handle({ type: 'setConfig', config: bigger })).toThrow(/size/)
  })
})

describe('SimulationHost dropFood', () => {
  it('adds pellets to the world, seen in the next snapshot', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 1 })
    const before = snapshotOf(host).snapshot.foodCount
    expect(host.handle({ type: 'dropFood', x: 500, y: 350 })).toBeNull()
    expect(snapshotOf(host).snapshot.foodCount).toBeGreaterThan(before)
  })

  it('is ignored before the first world exists', () => {
    expect(new SimulationHost().handle({ type: 'dropFood', x: 1, y: 1 })).toBeNull()
  })
})

describe('SimulationHost addPredator', () => {
  it('adds a predator to the world, seen in the next snapshot', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 1 })
    expect(host.handle({ type: 'addPredator', x: 500, y: 350 })).toBeNull()
    expect(snapshotOf(host).snapshot.predatorCount).toBe(1)
  })

  it('is ignored before the first world exists', () => {
    expect(new SimulationHost().handle({ type: 'addPredator', x: 1, y: 1 })).toBeNull()
  })
})

describe('SimulationHost selection', () => {
  /** A started host, and the id and age of the oldest organism (nobody else shares its age). */
  function hostAndOldest() {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 1 })
    const { snapshot } = snapshotOf(host)
    // Ages aren't in the snapshot: recreate the same world to read them (same seed ⇒ same world).
    const oldest = createWorld(DEFAULT_CONFIG, 1).organisms.reduce((a, b) => (b.age > a.age ? b : a))
    expect(snapshot.organismCount).toBe(DEFAULT_CONFIG.initialPopulation)
    return { host, id: oldest.id, age: oldest.age }
  }
  const selectionOf = (host: SimulationHost) => snapshotOf(host).selection

  it('sends no selection until something is selected', () => {
    expect(selectionOf(hostAndOldest().host)).toBeNull()
  })

  it('sends the selected organism’s details with every snapshot, kept up to date', () => {
    const { host, id } = hostAndOldest()
    host.handle({ type: 'select', id })
    const first = selectionOf(host)
    expect(first).toMatchObject({ id, alive: true, details: { id, tick: 0 } })

    host.handle({ type: 'stepOnce' })
    expect(selectionOf(host)?.details?.tick).toBe(1)
  })

  it('keeps the last details, marked dead, once the organism dies', () => {
    const { host, id, age } = hostAndOldest()
    host.handle({ type: 'select', id })
    const lastAlive = selectionOf(host)?.details

    // Only the oldest organism reaches this lifespan on the next tick.
    host.handle({ type: 'setConfig', config: { ...DEFAULT_CONFIG, maxAge: age + 1 } })
    host.handle({ type: 'stepOnce' })

    const selection = selectionOf(host)
    expect(selection).toMatchObject({ id, alive: false })
    expect(selection?.details).toEqual(lastAlive)
    expect(snapshotOf(host).snapshot.organismCount).toBeGreaterThan(0) // the world goes on
  })

  it('stops following on select(null)', () => {
    const { host, id } = hostAndOldest()
    host.handle({ type: 'select', id })
    host.handle({ type: 'select', id: null })
    expect(selectionOf(host)).toBeNull()
  })

  it('clears the selection when a new world starts (ids restart at 1 in every world)', () => {
    const { host, id } = hostAndOldest()
    host.handle({ type: 'select', id })
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 2 })
    expect(selectionOf(host)).toBeNull()
  })
})

describe('SimulationHost run state', () => {
  it('reports its speed and pause state with each snapshot', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 1 })
    expect(snapshotOf(host).run).toEqual({ ticksPerSecond: TICKS_PER_SECOND, paused: false, ended: null })
    host.handle({ type: 'setSpeed', ticksPerSecond: 240 })
    host.handle({ type: 'setPaused', paused: true })
    expect(snapshotOf(host).run).toEqual({ ticksPerSecond: 240, paused: true, ended: null })
  })
})

describe('SimulationHost history', () => {
  it('records from tick 0 and sends it on request', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 4 })
    for (let i = 0; i < 25; i++) host.handle({ type: 'stepOnce' })
    const history = historyOf(host)
    expect(history.seed).toBe(4)
    expect(history.length).toBe(3) // ticks 0, 10, 20
  })

  it('starts a new history with a new world', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 4 })
    for (let i = 0; i < 25; i++) host.handle({ type: 'stepOnce' })
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 5 })
    const history = historyOf(host)
    expect(history.seed).toBe(5)
    expect(history.length).toBe(1)
  })

  it('has nothing to send before init', () => {
    expect(new SimulationHost().handle({ type: 'requestHistory' })).toBeNull()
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

  it('moves the history rows', () => {
    const host = new SimulationHost()
    host.handle({ type: 'init', config: DEFAULT_CONFIG, seed: 1 })
    const sent = host.handle({ type: 'requestHistory' })!
    if (sent.type !== 'history') throw new Error('expected history')
    const received = structuredClone(sent, { transfer: transferables(sent) })
    expect(received.history.length).toBe(1)
    expect(sent.history.rows.length).toBe(0)
  })
})
