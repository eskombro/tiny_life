import { describe, expect, it } from 'vitest'
import { nearestIndex, niceTicks, tickFormatter, yTicks, type ChartData } from './chart.ts'

describe('niceTicks', () => {
  it('uses round steps of 1, 2 or 5 × a power of ten, and goes past the max', () => {
    expect(niceTicks(237, 4)).toEqual([0, 100, 200, 300])
    expect(niceTicks(9, 4)).toEqual([0, 5, 10])
    expect(niceTicks(15_000, 5)).toEqual([0, 5000, 10000, 15000])
    expect(niceTicks(0.7, 4)).toEqual([0, 0.2, 0.4, 0.6, 0.8])
  })

  it('ends exactly on the max when the max is round', () => {
    expect(niceTicks(300, 3)).toEqual([0, 100, 200, 300])
  })

  it('copes with an empty or zero range', () => {
    expect(niceTicks(0, 4)).toEqual([0, 1])
    expect(niceTicks(NaN, 4)).toEqual([0, 1])
  })
})

describe('tickFormatter', () => {
  it('writes numbers in full below 10,000 and compact above, one style per axis', () => {
    expect(tickFormatter(5000)(2500)).toBe('2,500')
    expect(tickFormatter(20_000)(2500)).toBe('2.5K')
    expect(tickFormatter(3_000_000)(1_500_000)).toBe('1.5M')
  })
})

describe('nearestIndex', () => {
  const xs = [0, 10, 20, 30]
  it('finds the closest point', () => {
    expect(nearestIndex(xs, 14)).toBe(1)
    expect(nearestIndex(xs, 16)).toBe(2)
    expect(nearestIndex(xs, -5)).toBe(0)
    expect(nearestIndex(xs, 99)).toBe(3)
  })
  it('returns -1 without points', () => {
    expect(nearestIndex([], 5)).toBe(-1)
  })
})

describe('yTicks', () => {
  it('reaches above every value and range high, ignoring NaN', () => {
    const data: ChartData = {
      x: [0, 1],
      series: [{ label: 'a', color: '#000', values: [10, NaN], low: [5, 5], high: [120, 30] }],
      bands: [],
    }
    const ticks = yTicks(data, 120)
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(120)
  })
})
