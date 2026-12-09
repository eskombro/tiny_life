import { describe, expect, it } from 'vitest'
import { nearestIndex, niceTicks, niceTicksWithin, tickFormatter, yAxis, type ChartData } from './chart.ts'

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

describe('niceTicksWithin', () => {
  it('puts round ticks inside a fixed range, without going past it', () => {
    expect(niceTicksWithin(0.5, 3, 3)).toEqual([1, 2, 3])
    expect(niceTicksWithin(40, 200, 4)).toEqual([50, 100, 150, 200])
    expect(niceTicksWithin(0.5, 2, 3)).toEqual([0.5, 1, 1.5, 2])
  })
})

describe('yAxis', () => {
  it('uses the fixed range when there is one', () => {
    const data: ChartData = { x: [0], series: [], bands: [], yRange: [10, 120] }
    const axis = yAxis(data, 120)
    expect([axis.min, axis.max]).toEqual([10, 120])
    expect(axis.ticks.every((t) => t >= 10 && t <= 120)).toBe(true)
  })

  it('otherwise reaches above every value and range high, ignoring NaN', () => {
    const data: ChartData = {
      x: [0, 1],
      series: [{ label: 'a', color: '#000', values: [10, NaN], low: [5, 5], high: [120, 30] }],
      bands: [],
    }
    const axis = yAxis(data, 120)
    expect(axis.min).toBe(0)
    expect(axis.max).toBeGreaterThanOrEqual(120)
  })
})
