/**
 * Everything the simulation Worker does, as a plain class that knows nothing about Workers.
 *
 * The worker file (simulation.worker.ts) is a few lines of glue: it forwards incoming messages to
 * `handle()`, calls `advance()` on a timer, and posts back whatever `handle()` returns.
 * Keeping the logic here means it can be tested in Node, without a browser or a real thread:
 * the same reason src/sim stays pure.
 */

import { History, HISTORY_CAPACITY } from '../sim/history.ts'
import { describeOrganism, findOrganism } from '../sim/inspect.ts'
import { addPredator } from '../sim/predators.ts'
import { takeSnapshot } from '../sim/snapshot.ts'
import { isLifeOver, SummaryRecorder, type RunSummary } from '../sim/summary.ts'
import { createWorld, dropFood, setConfig, step, type World } from '../sim/world.ts'
import { FixedStepClock } from './clock.ts'
import { TICKS_PER_SECOND, type FromWorker, type Selection, type ToWorker } from './protocol.ts'

/**
 * Cap on ticks per advance() call at normal speed, so a stalled timer never triggers a huge
 * catch-up burst. At higher speeds the cap grows with the speed (see setSpeed).
 */
export const MAX_TICKS_PER_ADVANCE = 10

export class SimulationHost {
  private world: World | null = null
  private paused = false
  private selection: Selection | null = null
  private history = new History(HISTORY_CAPACITY)
  private summary = new SummaryRecorder()
  /** Set once nothing is left alive: the world then stays as it ended, and no longer ticks (D46). */
  private ended: RunSummary | null = null
  private readonly clock = new FixedStepClock(TICKS_PER_SECOND, MAX_TICKS_PER_ADVANCE)

  /** React to one message from the page. Returns the reply to post back, if any. */
  handle(msg: ToWorker): FromWorker | null {
    switch (msg.type) {
      case 'init':
        this.newWorld(createWorld(msg.config, msg.seed))
        return null
      case 'requestSnapshot':
        // Messages arrive in the order they were sent, so 'init' always comes first in practice.
        if (!this.world) return null
        return {
          type: 'snapshot',
          snapshot: takeSnapshot(this.world),
          selection: this.updateSelection(),
          run: { ticksPerSecond: this.clock.ticksPerSecond, paused: this.paused, ended: this.ended },
        }
      case 'requestHistory':
        if (!this.world) return null
        return { type: 'history', history: this.history.export(this.world) }
      case 'setPaused':
        this.paused = msg.paused
        return null
      case 'setSpeed':
        this.setSpeed(msg.ticksPerSecond)
        return null
      case 'stepOnce':
        this.run(1)
        return null
      case 'setConfig':
        if (this.world) setConfig(this.world, msg.config)
        return null
      case 'select':
        this.selection = msg.id === null ? null : { id: msg.id, alive: true, details: null }
        return null
      case 'dropFood':
        if (this.world) dropFood(this.world, msg.x, msg.y)
        return null
      case 'addPredator':
        if (this.world) addPredator(this.world, msg.x, msg.y)
        return null
      default: {
        const unhandled: never = msg
        throw new Error(`Unknown message: ${JSON.stringify(unhandled)}`)
      }
    }
  }

  /**
   * Run as many ticks as real time calls for (`now` in ms, e.g. performance.now()).
   * Returns the number of ticks run.
   */
  advance(now: number): number {
    // Ask the clock even while paused, and throw the answer away: otherwise the clock would count
    // the whole pause as time owed, and resuming would start with a burst of catch-up ticks.
    const ticks = this.clock.advance(now)
    if (this.paused) return 0
    return this.run(ticks)
  }

  private setSpeed(ticksPerSecond: number): void {
    if (!(ticksPerSecond > 0)) throw new RangeError(`ticksPerSecond must be > 0, got ${ticksPerSecond}`)
    this.clock.ticksPerSecond = ticksPerSecond
    // Allow catching up on ~1/6 s of ticks per call, so fast speeds aren't throttled by the cap.
    this.clock.maxTicksPerFrame = Math.max(MAX_TICKS_PER_ADVANCE, Math.ceil(ticksPerSecond / 6))
  }

  /**
   * Step the world `ticks` times, or fewer if life ends on the way: then it stops on the very tick the
   * last living thing died, so the summary and the charts end there too. Returns the ticks run.
   * A world with organisms gone but predators left keeps running: the predators starve on screen.
   */
  private run(ticks: number): number {
    if (!this.world || this.ended) return 0
    for (let i = 0; i < ticks; i++) {
      step(this.world)
      this.history.record(this.world)
      this.summary.record(this.world)
      if (isLifeOver(this.world)) {
        this.ended = this.summary.get()
        return i + 1
      }
    }
    return ticks
  }

  /** Every new world goes through here, so the selection, history and summary never outlive their world. */
  private newWorld(world: World): void {
    this.world = world
    this.selection = null
    this.history = new History(HISTORY_CAPACITY, world.families.length)
    this.history.record(world) // tick 0
    this.summary = new SummaryRecorder()
    this.summary.record(world)
    this.ended = null
  }

  /** Refresh the followed organism's details. Once it has died, keep its last details. */
  private updateSelection(): Selection | null {
    if (!this.world || !this.selection?.alive) return this.selection
    const org = findOrganism(this.world, this.selection.id)
    this.selection = org
      ? { id: org.id, alive: true, details: describeOrganism(this.world, org) }
      : { ...this.selection, alive: false }
    return this.selection
  }
}
