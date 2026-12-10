/**
 * History: the stats of a whole run, in a fixed amount of memory, however long the run lasts.
 *
 * The world is measured every SAMPLE_INTERVAL ticks. Samples are grouped into consecutive buckets
 * of equal length, and each bucket is stored as ONE row: the average of its samples (and, for the
 * population, its min and max). When all `capacity` rows are full, neighbouring rows are merged in
 * pairs: the history keeps covering the whole run, with half the detail, and buckets double in length.
 *
 *     capacity 8, bucket = 1 sample:   [a b c d e f g h]            full: merge pairs
 *                 bucket = 2 samples:  [ab cd ef gh _ _ _ _]        room for 4 more rows
 *
 * Why average instead of keeping every other sample? Keeping one sample in N goes wrong on any rhythm
 * faster than the gap between samples: with Seasons (3000 ticks per cycle), a gap of ~3000 ticks would
 * always land in the same season, and the chart would show a world stuck in summer ("aliasing", the
 * reason wagon wheels seem to turn backwards on film). An average over the bucket can't invent a rhythm:
 * it just smooths it out, and min/max keep the extremes (a famine's low point) visible.
 *
 * Row i covers ticks [i × bucketTicks, (i + 1) × bucketTicks). The last row may be a bucket still
 * filling up (see export()).
 */

import { measure, measureFamilies, STAT } from './stats.ts'
import type { TimelineEvent } from './config.ts'
import type { World } from './world.ts'

/** Ticks between two measurements of the world. */
export const SAMPLE_INTERVAL = 10

/**
 * Rows kept at most. Even, so rows always merge in pairs. 512 rows × 8 bytes × row width: ≈ 70 KB for
 * the STAT columns and 16 families, ≈ 1.3 MB with the population slider's maximum of 300 founders.
 */
export const HISTORY_CAPACITY = 512

/** What the page receives: plain data, rows laid out as in STAT. */
export interface HistoryData {
  /** Which world this is the history of (each new world starts a new history). */
  seed: number
  /** Ticks covered by each row. */
  bucketTicks: number
  /**
   * Numbers per row: STAT.stride, then one column per founder family (living members), from
   * column STAT.stride on (D47). Read rows with this, never with STAT.stride.
   */
  stride: number
  /** Each founder family's colour (its founder's hue gene), in column order. */
  familyHues: number[]
  /** Number of rows. */
  length: number
  /** `length` rows of `stride` numbers. The last one may cover a bucket that isn't full yet. */
  rows: Float64Array<ArrayBuffer>
  /** Timeline events applied so far, for labelling charts. */
  events: TimelineEvent[]
}

export class History {
  /** Samples per row: 1, then 2, 4, 8… as rows merge. */
  private bucketSamples = 1
  private length = 0
  private readonly rows: Float64Array
  /** The bucket being filled: the running average of its first `pendingCount` samples. */
  private readonly pending: Float64Array
  private pendingCount = 0
  private readonly sample: Float64Array
  private samplesTaken = 0

  private readonly capacity: number
  /** Numbers per row: the STAT columns, then one per family. */
  private readonly stride: number

  /** `families`: how many founder families the world has (world.families.length), one column each. */
  constructor(capacity = HISTORY_CAPACITY, families = 0) {
    this.capacity = capacity
    if (capacity < 2 || capacity % 2 !== 0) throw new RangeError(`capacity must be even and ≥ 2, got ${capacity}`)
    this.stride = STAT.stride + families
    this.rows = new Float64Array(capacity * this.stride)
    this.pending = new Float64Array(this.stride)
    this.sample = new Float64Array(this.stride)
  }

  /**
   * Measure the world if it has reached the next sampling tick; otherwise do nothing. Call it after
   * creating the world and after every step: the history follows one world, from tick 0.
   */
  record(world: World): void {
    if (world.tick !== this.samplesTaken * SAMPLE_INTERVAL) return
    measure(world, this.sample)
    measureFamilies(world, this.sample, STAT.stride)
    this.add(this.sample)
  }

  /** Add one sample (a row of `stride` numbers). Public for tests; the app uses record(). */
  add(sample: Float64Array): void {
    this.samplesTaken++
    if (this.pendingCount === 0) this.pending.set(sample)
    else merge(this.stride, this.pending, 0, this.pending, 0, this.pendingCount, sample, 0, 1)
    this.pendingCount++

    if (this.pendingCount < this.bucketSamples) return
    // The bucket is complete: it becomes a row.
    this.rows.set(this.pending, this.length * this.stride)
    this.length++
    this.pendingCount = 0
    if (this.length === this.capacity) this.halve()
  }

  /** Merge rows in pairs: (0,1) → 0, (2,3) → 1, … Buckets double in length. */
  private halve(): void {
    const s = this.stride
    for (let i = 0; i < this.capacity / 2; i++) {
      // Row i is written after rows 2i and 2i+1 are read (i ≤ 2i), so merging in place is safe.
      merge(s, this.rows, i * s, this.rows, 2 * i * s, 1, this.rows, (2 * i + 1) * s, 1)
    }
    this.length = this.capacity / 2
    this.bucketSamples *= 2
  }

  /** A copy for the page: the complete rows, plus the bucket being filled, if it has any samples. */
  export(world: World): HistoryData {
    const s = this.stride
    const length = this.length + (this.pendingCount > 0 ? 1 : 0)
    const rows = new Float64Array(length * s)
    rows.set(this.rows.subarray(0, this.length * s))
    if (this.pendingCount > 0) rows.set(this.pending, this.length * s)
    return {
      seed: world.seed,
      bucketTicks: this.bucketSamples * SAMPLE_INTERVAL,
      stride: s,
      familyHues: world.families.map((f) => f.hue),
      length,
      rows,
      events: world.timeline.slice(0, world.eventsApplied),
    }
  }
}

/**
 * out = merge of row a (standing for `wa` samples) and row b (`wb` samples), rows of `stride` numbers:
 * weighted means (family counts too), except for the population's min and max. `out` may be the same
 * memory as `a` or `b`.
 */
function merge(
  stride: number,
  out: Float64Array, o: number,
  a: Float64Array, ai: number, wa: number,
  b: Float64Array, bi: number, wb: number,
): void {
  for (let c = 0; c < stride; c++) {
    const x = a[ai + c]
    const y = b[bi + c]
    if (c === STAT.populationMin) out[o + c] = Math.min(x, y)
    else if (c === STAT.populationMax) out[o + c] = Math.max(x, y)
    else out[o + c] = (x * wa + y * wb) / (wa + wb)
  }
}
