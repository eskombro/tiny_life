import { describe, expect, it } from 'vitest'
import { Rng } from './rng.ts'

/** Draw n values with a given function, for compact assertions. */
function draw<T>(n: number, fn: () => T): T[] {
  return Array.from({ length: n }, fn)
}

describe('Rng', () => {
  it('produces the same sequence for the same seed', () => {
    const a = Rng.fromSeed(123)
    const b = Rng.fromSeed(123)
    expect(draw(1000, () => a.nextUint32())).toEqual(draw(1000, () => b.nextUint32()))
  })

  it('produces different sequences for different seeds, even adjacent ones', () => {
    const a = Rng.fromSeed(1)
    const b = Rng.fromSeed(2)
    expect(draw(10, () => a.nextUint32())).not.toEqual(draw(10, () => b.nextUint32()))
  })

  it('is pinned to known outputs (changing the algorithm would break saved seeds)', () => {
    const rng = Rng.fromSeed(42)
    expect(draw(3, () => rng.nextUint32())).toEqual([3825871779, 1851418855, 1383259262])
  })

  it('can save its state and resume exactly from it', () => {
    const rng = Rng.fromSeed(7)
    draw(50, () => rng.float()) // advance somewhere into the stream
    const saved = rng.getState()
    const expected = draw(100, () => rng.float())

    const resumed = Rng.fromState(saved)
    expect(draw(100, () => resumed.float())).toEqual(expected)
  })

  it('getState returns a copy, not a live reference', () => {
    const rng = Rng.fromSeed(7)
    const saved = rng.getState()
    rng.nextUint32()
    expect(rng.getState()).not.toEqual(saved)
  })

  // The "statistical" tests below are not flaky: the seed is fixed, so they are fully deterministic.

  it('float() stays in [0, 1) and averages ~0.5', () => {
    const rng = Rng.fromSeed(99)
    const xs = draw(100_000, () => rng.float())
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...xs)).toBeLessThan(1)
    expect(mean(xs)).toBeCloseTo(0.5, 2)
  })

  it('int(min, max) covers [min, max) and never returns max', () => {
    const rng = Rng.fromSeed(5)
    const xs = draw(10_000, () => rng.int(3, 7))
    expect(new Set(xs)).toEqual(new Set([3, 4, 5, 6]))
  })

  it('chance(p) is true about p of the time', () => {
    const rng = Rng.fromSeed(11)
    const hits = draw(100_000, () => rng.chance(0.3)).filter(Boolean).length
    expect(hits / 100_000).toBeCloseTo(0.3, 2)
  })

  it('gaussian() has the requested mean and standard deviation', () => {
    const rng = Rng.fromSeed(2024)
    const xs = draw(100_000, () => rng.gaussian(10, 2))
    expect(mean(xs)).toBeCloseTo(10, 1)
    expect(stdDev(xs)).toBeCloseTo(2, 1)
  })
})

function mean(xs: number[]): number {
  return xs.reduce((s, x) => s + x, 0) / xs.length
}

function stdDev(xs: number[]): number {
  const m = mean(xs)
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length)
}
