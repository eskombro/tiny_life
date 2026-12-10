/**
 * Smooth motion: showing the world BETWEEN snapshots.
 *
 * The problem. The simulation moves in whole ticks, and they don't line up with screen frames:
 *   - at ½× (30 ticks/s on a 60 Hz screen), organisms move on every other frame: they stutter;
 *   - at 1×, the worker's timer and the frames drift against each other: a frame sometimes gets
 *     0 new ticks, sometimes 2, so motion judders.
 *
 * The fix, borrowed from networked games: play the snapshots back slightly in the past. The page
 * keeps a few recent snapshots and its own continuous "playback tick", running at the simulation's
 * speed but a little behind the newest snapshot. Each frame it finds the two snapshots on either side
 * of the playback tick and draws every organism part of the way from one to the other:
 *
 *     snapshots:    A (tick 40)              B (tick 42)       newest (tick 43)
 *     playback:                  ▲ 41.3
 *     drawn:        each organism 65% of the way from where it was in A to where it is in B
 *
 * The cost is a small, fixed delay (a few hundredths of a second): what you see is always just
 * behind the simulation. The benefit is that what you see moves at an even pace on every frame.
 *
 * Presentation only, like the climate's easing: it runs on the page in real time, and never changes
 * what the simulation computes.
 */

import { angleDiff } from '../sim/math.ts'
import { ORG, PRED, type Snapshot } from '../sim/snapshot.ts'

/**
 * How far behind the newest snapshot playback runs, in ticks, at a given speed. It must be more than
 * the usual gap between two snapshots (about one frame's worth of ticks), or playback would catch up
 * with the newest snapshot and have nothing to move towards: one tick, plus 25 ms of ticks.
 */
export function playbackDelay(ticksPerSecond: number): number {
  return 1 + ticksPerSecond * 0.025
}

/**
 * The world between snapshots `a` and `b`, a fraction `t` (0–1) of the way from a to b.
 *
 * Organisms and predators are each matched by id (see blendRows). Food comes from a: a pellet eaten
 * between a and b stays until the organism eating it gets there. Everything else (tick, counts,
 * HUD text) comes from b.
 */
export function blend(a: Snapshot, b: Snapshot, t: number): Snapshot {
  const organisms = blendRows(a.organisms, a.organismCount, b.organisms, b.organismCount, ORG, t, [ORG.age]) // the young grow smoothly too
  const predators = blendRows(a.predators, a.predatorCount, b.predators, b.predatorCount, PRED, t, [])
  return { ...b, organisms, predators, food: a.food, foodCount: a.foodCount }
}

/** The columns blendRows needs: where id, position and heading are in a row, and the row's length. */
interface MoverColumns {
  id: number
  x: number
  y: number
  heading: number
  stride: number
}

/**
 * Rows of movers (organisms or predators) part of the way from a to b, matched by id, walking both
 * at once (rows are in ascending id order, see snapshot.ts). The result has b's rows:
 *   - in both: position, heading (the short way round: 350° → 10° goes through 0°) and the `extra`
 *     columns blended;
 *   - only in b (born or added since a): shown where they are in b;
 *   - only in a (died or eaten since a): not shown.
 */
function blendRows(
  aRows: Float64Array<ArrayBuffer>,
  aCount: number,
  bRows: Float64Array<ArrayBuffer>,
  bCount: number,
  cols: MoverColumns,
  t: number,
  extra: number[],
): Float64Array<ArrayBuffer> {
  const S = cols.stride
  const out = bRows.slice() // b's rows; positions get overwritten below
  let i = 0 // row in a
  for (let n = 0; n < bCount; n++) {
    const id = bRows[n * S + cols.id]
    while (i < aCount && aRows[i * S + cols.id] < id) i++ // skip those gone since a
    if (i >= aCount || aRows[i * S + cols.id] !== id) continue // new since a: keep b's row

    const ra = i * S
    const rb = n * S
    const lerp = (field: number) => aRows[ra + field] + (bRows[rb + field] - aRows[ra + field]) * t
    out[rb + cols.x] = lerp(cols.x)
    out[rb + cols.y] = lerp(cols.y)
    const ha = aRows[ra + cols.heading]
    out[rb + cols.heading] = ha + angleDiff(bRows[rb + cols.heading], ha) * t
    for (const field of extra) out[rb + field] = lerp(field)
  }
  return out
}

/** How many snapshots to keep at most. Playback only ever needs the two around it, plus what's ahead. */
const MAX_BUFFERED = 8

/**
 * Plays snapshots back smoothly. Feed it every new snapshot with `push()`, then call `frame()` once
 * per screen frame to get what to draw.
 */
export class Playback {
  private buffer: Snapshot[] = []
  /** The continuous tick being shown (e.g. 41.3). */
  private tick = 0
  private lastFrame: number | null = null

  /** Add a snapshot just received. A new world (another seed, or time going backwards) starts over. */
  push(snap: Snapshot): void {
    const newest = this.buffer[this.buffer.length - 1]
    if (newest && (snap.seed !== newest.seed || snap.tick < newest.tick)) {
      this.buffer = []
    }
    if (newest && snap.seed === newest.seed && snap.tick === newest.tick) {
      this.buffer[this.buffer.length - 1] = snap // same moment: keep the fresher copy (e.g. after a setConfig)
      return
    }
    if (this.buffer.length === 0) this.tick = snap.tick
    this.buffer.push(snap)
  }

  /**
   * What to draw at real time `now` (ms), given how the simulation is running. Null before the first
   * snapshot.
   */
  frame(now: number, ticksPerSecond: number, paused: boolean): Snapshot | null {
    const elapsed = this.lastFrame === null ? 0 : Math.max(0, now - this.lastFrame)
    this.lastFrame = now
    const newest = this.buffer[this.buffer.length - 1]
    if (!newest) return null

    if (paused) {
      // Nothing moves: show the newest state exactly (and jump to it after a Step).
      this.tick = newest.tick
    } else {
      // Advance at the simulation's speed. Then correct drift from "a little behind the newest", but
      // only beyond a dead zone, like a thermostat: the target jumps each time a snapshot arrives, and
      // chasing every jump would add a wobble to the motion. Drift is corrected gently, so it never
      // shows; a large gap (the tab was in the background, the speed changed a lot) is closed at once.
      this.tick += (elapsed / 1000) * ticksPerSecond
      const delay = playbackDelay(ticksPerSecond)
      const gap = newest.tick - delay - this.tick
      const deadZone = delay * 0.4
      if (Math.abs(gap) > ticksPerSecond * 0.5) this.tick += gap
      else if (Math.abs(gap) > deadZone) this.tick += (gap - Math.sign(gap) * deadZone) * (1 - Math.exp(-elapsed / 250))
    }

    // Never show a moment we don't have.
    this.tick = Math.min(newest.tick, Math.max(this.buffer[0].tick, this.tick))

    // Drop snapshots that playback has moved past, keeping the one just before it.
    while (this.buffer.length > 2 && this.buffer[1].tick <= this.tick) this.buffer.shift()
    if (this.buffer.length > MAX_BUFFERED) this.buffer.splice(0, this.buffer.length - MAX_BUFFERED)

    const [a, b] = this.buffer
    if (!b || this.tick <= a.tick) return a
    if (this.tick >= b.tick) return b // e.g. paused: exactly the newest state, its food included
    return blend(a, b, (this.tick - a.tick) / (b.tick - a.tick))
  }
}
