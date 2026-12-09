import { describe, expect, it } from 'vitest'
import { climateOf, easeClimate, tint, toneOf } from './climate.ts'

describe('climateOf', () => {
  it('is 0 at ×1 and symmetric on a log scale: halving is as strong as doubling', () => {
    expect(climateOf(1)).toBe(0)
    expect(climateOf(2)).toBe(0.5)
    expect(climateOf(0.5)).toBe(-0.5)
    expect(climateOf(4)).toBe(1)
  })

  it('clamps to [-1, 1], and treats no food at all as the harshest', () => {
    expect(climateOf(0.2)).toBe(-1)
    expect(climateOf(100)).toBe(1)
    expect(climateOf(0)).toBe(-1)
  })
})

describe('toneOf', () => {
  it('names the tone and its strength, and has none at 0', () => {
    expect(toneOf(-0.5)).toEqual({ tone: 'scarce', strength: 0.5 })
    expect(toneOf(1)).toEqual({ tone: 'plenty', strength: 1 })
    expect(toneOf(0)).toBeNull()
  })
})

describe('tint', () => {
  it('leaves the colour unchanged in a normal climate', () => {
    expect(tint('#111821', 0, 0.5)).toBe('#111821')
  })

  it('pulls the colour towards the tone, more for a harsher climate', () => {
    expect(tint('#000000', -1, 1)).toBe('rgb(90, 150, 240)') // all the way to the scarce tone
    expect(tint('#000000', -0.5, 1)).toBe('rgb(45, 75, 120)') // half way
  })
})

describe('easeClimate', () => {
  it('moves towards the target without overshooting, and gets there in the end', () => {
    const a = easeClimate(0, -1, 100)
    expect(a).toBeLessThan(0)
    expect(a).toBeGreaterThan(-1)
    expect(easeClimate(0, -1, 10_000)).toBeCloseTo(-1, 6)
  })

  it('depends on real time only, not on how many frames it took', () => {
    let many = 0
    for (let i = 0; i < 60; i++) many = easeClimate(many, 1, 1000 / 60)
    let few = 0
    for (let i = 0; i < 20; i++) few = easeClimate(few, 1, 1000 / 20)
    expect(many).toBeCloseTo(few, 10)
  })
})
