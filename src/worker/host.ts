/**
 * Everything the simulation Worker does, as a plain class that knows nothing about Workers.
 *
 * The worker file itself (step 4.3) is a few lines of glue: it forwards incoming messages to
 * `handle()`, calls `advance()` on a timer, and posts back whatever `handle()` returns.
 * Keeping the logic here means it can be tested in Node, without a browser or a real thread:
 * the same reason src/sim stays pure.
 */

import { takeSnapshot } from '../sim/snapshot.ts'
import { createWorld, step, type World } from '../sim/world.ts'
import { FixedStepClock } from './clock.ts'
import type { FromWorker, ToWorker } from './protocol.ts'

export const TICKS_PER_SECOND = 60
/** Cap on ticks per advance() call, so a stalled timer never triggers a huge catch-up burst. */
export const MAX_TICKS_PER_ADVANCE = 10

export class SimulationHost {
  private world: World | null = null
  private seed = 0
  private readonly clock = new FixedStepClock(TICKS_PER_SECOND, MAX_TICKS_PER_ADVANCE)

  /** React to one message from the page. Returns the reply to post back, if any. */
  handle(msg: ToWorker): FromWorker | null {
    switch (msg.type) {
      case 'init':
        this.seed = msg.seed
        this.world = createWorld(msg.config, msg.seed)
        return null
      case 'requestSnapshot':
        // Messages arrive in the order they were sent, so 'init' always comes first in practice.
        if (!this.world) return null
        return { type: 'snapshot', seed: this.seed, snapshot: takeSnapshot(this.world) }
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
    const ticks = this.clock.advance(now)
    if (!this.world) return 0
    for (let i = 0; i < ticks; i++) step(this.world)

    // If the population dies out, start a fresh world with the next seed.
    if (this.world.organisms.length === 0) this.world = createWorld(this.world.config, ++this.seed)
    return ticks
  }
}
