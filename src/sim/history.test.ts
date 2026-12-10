import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from './config.ts'
import { HISTORY_CAPACITY, History, SAMPLE_INTERVAL } from './history.ts'
import { SCENARIOS } from './scenarios.ts'
import { STAT } from './stats.ts'
import { createWorld, step } from './world.ts'

/** A sample whose every column is `value`, except the population, which is `population`. */
function sample(value: number, population = value): Float64Array {
  const row = new Float64Array(STAT.stride).fill(value)
  row[STAT.population] = row[STAT.populationMin] = row[STAT.populationMax] = population
  return row
}

/** Column `stat` of every row. */
function column(rows: Float64Array, stat: number): number[] {
  const out: number[] = []
  for (let i = stat; i < rows.length; i += STAT.stride) out.push(rows[i])
  return out
}

const world = createWorld(DEFAULT_CONFIG, 1) // export() only reads its seed and timeline here

describe('History', () => {
  it('keeps one row per sample until it is full', () => {
    const history = new History(8)
    for (let i = 0; i < 5; i++) history.add(sample(i))
    const data = history.export(world)
    expect(data.length).toBe(5)
    expect(data.bucketTicks).toBe(SAMPLE_INTERVAL)
    expect(column(data.rows, STAT.speed)).toEqual([0, 1, 2, 3, 4])
  })

  it('merges rows in pairs when full: averages, but min and max for the population', () => {
    const history = new History(4)
    for (const p of [10, 20, 5, 7]) history.add(sample(p))
    const data = history.export(world)
    expect(data.length).toBe(2)
    expect(data.bucketTicks).toBe(2 * SAMPLE_INTERVAL)
    expect(column(data.rows, STAT.population)).toEqual([15, 6])
    expect(column(data.rows, STAT.populationMin)).toEqual([10, 5])
    expect(column(data.rows, STAT.populationMax)).toEqual([20, 7])
  })

  it('sends a bucket that is still filling as a last, provisional row', () => {
    const history = new History(4)
    for (const v of [1, 2, 3, 4, 8]) history.add(sample(v)) // 4 merge into 2 rows; 8 starts a new bucket
    const data = history.export(world)
    expect(data.length).toBe(3)
    expect(column(data.rows, STAT.speed)).toEqual([1.5, 3.5, 8])
  })

  it('averages every sample of a bucket equally, however many merges it went through', () => {
    const history = new History(4)
    const n = 4 * 64 // fills the history several times over
    for (let i = 0; i < n; i++) history.add(sample(i))
    const data = history.export(world)
    expect(data.length).toBeLessThanOrEqual(4)
    const perRow = data.bucketTicks / SAMPLE_INTERVAL
    // Row r averages samples r·perRow … (r+1)·perRow − 1: the mean of consecutive integers.
    column(data.rows, STAT.speed).forEach((mean, r) => expect(mean).toBe(r * perRow + (perRow - 1) / 2))
  })

  it('stays within its capacity and covers the whole run, however long', () => {
    const history = new History()
    const samples = 100_000
    for (let i = 0; i < samples; i++) history.add(sample(1))
    const data = history.export(world)
    expect(data.length).toBeGreaterThan(HISTORY_CAPACITY / 2)
    expect(data.length).toBeLessThanOrEqual(HISTORY_CAPACITY)
    expect(data.length * data.bucketTicks).toBeGreaterThanOrEqual(samples * SAMPLE_INTERVAL)
  })

  it('does not alias a rhythm: a cycle shorter than a bucket averages out', () => {
    // Alternate 0 and 10 each sample. Keeping every other sample would give all 0s (or all 10s).
    const history = new History(4)
    for (let i = 0; i < 64; i++) history.add(sample(i % 2 === 0 ? 0 : 10))
    const means = column(history.export(world).rows, STAT.speed)
    expect(means.length).toBeGreaterThan(0)
    for (const mean of means) expect(mean).toBeCloseTo(5, 10) // running averages round a little
  })

  it('records a world every SAMPLE_INTERVAL ticks, starting at tick 0', () => {
    const w = createWorld(DEFAULT_CONFIG, 2)
    const history = new History()
    history.record(w)
    for (let i = 0; i < 95; i++) {
      step(w)
      history.record(w)
      history.record(w) // a second call in the same tick changes nothing
    }
    const data = history.export(w)
    expect(data.length).toBe(10) // ticks 0, 10, …, 90
    expect(data.rows[STAT.population]).toBe(DEFAULT_CONFIG.initialPopulation)
  })

  it('lists the timeline events applied so far', () => {
    const famine = SCENARIOS.find((s) => s.id === 'famine')!.config
    const w = createWorld(famine, 1)
    expect(new History().export(w).events).toEqual([])
    w.eventsApplied = 1 // as if tick 3000 had passed
    expect(new History().export(w).events.map((e) => e.label)).toEqual(['Famine'])
  })

  it('rejects an odd capacity', () => {
    expect(() => new History(5)).toThrow(RangeError)
  })
})

describe('History: founder families (D47)', () => {
  it('adds one column per family, after the STAT columns, counting the living members', () => {
    const w = createWorld(DEFAULT_CONFIG, 1)
    const history = new History(HISTORY_CAPACITY, w.families.length)
    history.record(w)
    const data = history.export(w)
    expect(data.stride).toBe(STAT.stride + DEFAULT_CONFIG.initialPopulation)
    expect(data.familyHues).toEqual(w.families.map((f) => f.hue))
    // At tick 0 every founder is its own family of one.
    expect([...data.rows.subarray(STAT.stride, data.stride)]).toEqual(new Array(DEFAULT_CONFIG.initialPopulation).fill(1))
  })

  it('family counts always add up to the population, merged rows included', () => {
    const w = createWorld(DEFAULT_CONFIG, 2)
    const history = new History(8, w.families.length) // small: rows merge many times
    history.record(w)
    for (let t = 0; t < 3000; t++) {
      step(w)
      history.record(w)
    }
    const data = history.export(w)
    for (let i = 0; i < data.length; i++) {
      const row = data.rows.subarray(i * data.stride, (i + 1) * data.stride)
      const families = row.subarray(STAT.stride).reduce((a, b) => a + b, 0)
      expect(families).toBeCloseTo(row[STAT.population], 9)
    }
  })
})
