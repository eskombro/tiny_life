/**
 * The messages exchanged between the page (main thread) and the simulation Worker.
 *
 * The two threads share no variables: the ONLY way to communicate is postMessage(), and everything
 * sent is copied (structured clone), except ArrayBuffers listed as "transferables", which are moved.
 * Writing every message type down here, as discriminated unions, means TypeScript checks both sides.
 *
 * Flow (pull, at most one snapshot in flight):
 *
 *     page                                   worker
 *      │ ── init { config, seed } ──────────▶ │  creates the world, starts ticking on its own timer
 *      │ ── requestSnapshot ────────────────▶ │
 *      │ ◀──────────────── snapshot { … } ─── │  (typed arrays transferred, not copied)
 *      │    draws it, then on a later frame:  │
 *      │ ── requestSnapshot ────────────────▶ │  …
 *
 * The page asks for a new snapshot only once the previous one has arrived, so a slow page never
 * piles up unread snapshots, and the worker never builds snapshots nobody will draw.
 */

import type { SimConfig } from '../sim/config.ts'
import type { HistoryData } from '../sim/history.ts'
import type { OrganismDetails } from '../sim/inspect.ts'
import type { Snapshot } from '../sim/snapshot.ts'
import type { RunSummary } from '../sim/summary.ts'

/** Normal speed, in simulation ticks per real second. Speed controls are multiples of it. */
export const TICKS_PER_SECOND = 60

/** Page → worker. */
export type ToWorker =
  /** Create a new world (at startup, and for "reset"). Keeps the pause state and speed. Ends nothing by itself: the old world is just replaced. */
  | { type: 'init'; config: SimConfig; seed: number }
  | { type: 'requestSnapshot' }
  /**
   * Ask for the stats history (sim/history.ts). Pulled like snapshots, but only by whoever shows
   * charts, and far less often: a few times per second is plenty for a chart.
   */
  | { type: 'requestHistory' }
  | { type: 'setPaused'; paused: boolean }
  /** Simulation ticks per real second (TICKS_PER_SECOND = normal). Must be > 0: pausing is separate. */
  | { type: 'setSpeed'; ticksPerSecond: number }
  /** Run exactly one tick, typically while paused. */
  | { type: 'stepOnce' }
  /**
   * Replace the running world's config (sliders). The size must stay the same; fields only read at
   * creation (initialPopulation, …) take effect at the next init. See sim's setConfig.
   */
  | { type: 'setConfig'; config: SimConfig }
  /** Follow one organism (its details come with every snapshot), or stop following (null). */
  | { type: 'select'; id: number | null }
  /** Scatter a few pellets around a point, in world units (a click on empty dish). */
  | { type: 'dropFood'; x: number; y: number }
  /** Add one predator at a point, in world units (the predator tool). */
  | { type: 'addPredator'; x: number; y: number }

/**
 * The organism being followed. After it dies, `alive` turns false and `details` keep its last state.
 * Cleared (null) when a new world starts: ids restart at 1 in every world, so the same id would
 * point at a stranger.
 */
export interface Selection {
  id: number
  alive: boolean
  /** Null only if the id was never seen alive (e.g. selected just as it died). */
  details: OrganismDetails | null
}

/**
 * How the simulation is running right now. Sent with each snapshot, so the page can play snapshots
 * back smoothly (render/interpolation.ts) without guessing the speed from their arrival times.
 */
export interface RunState {
  ticksPerSecond: number
  paused: boolean
  /**
   * Null while anything is alive. Once no organism and no predator is left, the world stops ticking
   * and stays as it ended, and this holds the run's summary for the end window (D46). A new world
   * (init) clears it.
   */
  ended: RunSummary | null
}

/** Worker → page. The seed is in each snapshot (it changes with each new world). */
export type FromWorker =
  | { type: 'snapshot'; snapshot: Snapshot; selection: Selection | null; run: RunState }
  | { type: 'history'; history: HistoryData }

/**
 * The buffers to transfer with a message. Transferring moves the memory to the other thread
 * instantly, whatever its size; the sender's arrays become empty (length 0) afterwards. That's fine:
 * the worker makes a fresh snapshot each time and never looks at an old one again.
 */
export function transferables(msg: FromWorker): ArrayBuffer[] {
  switch (msg.type) {
    case 'snapshot':
      return [msg.snapshot.organisms.buffer, msg.snapshot.predators.buffer, msg.snapshot.food.buffer]
    case 'history':
      return [msg.history.rows.buffer]
  }
}
