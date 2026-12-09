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
import type { Snapshot } from '../sim/snapshot.ts'

/** Page → worker. */
export type ToWorker =
  | { type: 'init'; config: SimConfig; seed: number }
  | { type: 'requestSnapshot' }

/** Worker → page. */
export type FromWorker = {
  type: 'snapshot'
  /** The seed of the world this snapshot comes from (it changes when an extinct world restarts). */
  seed: number
  snapshot: Snapshot
}

/**
 * The buffers to transfer with a message. Transferring moves the memory to the other thread
 * instantly, whatever its size; the sender's arrays become empty (length 0) afterwards. That's fine:
 * the worker makes a fresh snapshot each time and never looks at an old one again.
 */
export function transferables(msg: FromWorker): ArrayBuffer[] {
  return [msg.snapshot.organisms.buffer, msg.snapshot.food.buffer]
}
