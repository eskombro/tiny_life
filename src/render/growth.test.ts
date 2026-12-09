import { describe, expect, it } from 'vitest'
import { BIRTH_SIZE, CHILDHOOD, OLD_SIZE, growth } from './growth.ts'

const MAX_AGE = 3000

describe('growth', () => {
  it('starts small, is adult at the end of childhood, a little bigger at the end of life', () => {
    expect(growth(0, MAX_AGE)).toBeCloseTo(BIRTH_SIZE)
    expect(growth(CHILDHOOD * MAX_AGE, MAX_AGE)).toBeCloseTo(1)
    expect(growth(MAX_AGE, MAX_AGE)).toBeCloseTo(OLD_SIZE)
  })

  it('only ever grows, without jumps', () => {
    let previous = growth(0, MAX_AGE)
    for (let age = 1; age <= MAX_AGE; age++) {
      const size = growth(age, MAX_AGE)
      expect(size).toBeGreaterThanOrEqual(previous)
      expect(size - previous).toBeLessThan(0.01)
      previous = size
    }
  })

  it('grows fastest just after birth', () => {
    const early = growth(60, MAX_AGE) - growth(0, MAX_AGE)
    const late = growth(600, MAX_AGE) - growth(540, MAX_AGE)
    expect(early).toBeGreaterThan(late * 5)
  })

  it('is measured against the lifespan: same share of a life, same size', () => {
    expect(growth(300, 3000)).toBeCloseTo(growth(600, 6000))
  })

  it('stays in range for odd input', () => {
    expect(growth(-5, MAX_AGE)).toBeCloseTo(BIRTH_SIZE)
    expect(growth(5000, MAX_AGE)).toBeCloseTo(OLD_SIZE)
    expect(growth(10, 0)).toBeCloseTo(OLD_SIZE)
  })

  it('follows the world’s maturity: fully grown exactly when it may split', () => {
    expect(growth(0.4 * MAX_AGE, MAX_AGE, 0.4)).toBeCloseTo(1)
    expect(growth(0.2 * MAX_AGE, MAX_AGE, 0.4)).toBeLessThan(1)
  })

  it('draws adults from birth when there is no childhood', () => {
    expect(growth(0, MAX_AGE, 0)).toBeCloseTo(1)
  })
})
