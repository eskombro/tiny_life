import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, type EnergyParams } from './config.ts'
import { energyBurned, energyFromPellet } from './energy.ts'
import type { Traits } from './genome.ts'

const params: EnergyParams = DEFAULT_CONFIG.energy
const base: Traits = { speed: 2, vision: 50, metabolism: 1, reproductionThreshold: 100, caution: 0.5, hue: 0 }

describe('energyBurned', () => {
  it('costs only basal + vision when standing still', () => {
    const linearVision = { ...params, visionExponent: 1 } // pinned: must not depend on the default
    expect(energyBurned(base, 0, linearVision)).toBeCloseTo(params.basal + params.visionCost * 50)
  })

  it('with speedExponent 1, moving twice as far costs twice the movement energy', () => {
    const linear = { ...params, speedExponent: 1 } // pinned: must not depend on the default
    const still = energyBurned(base, 0, linear)
    const one = energyBurned(base, 1, linear) - still
    const two = energyBurned(base, 2, linear) - still
    expect(two).toBeCloseTo(2 * one)
  })

  it('with speedExponent 2, moving twice as far costs four times the movement energy', () => {
    const quadratic = { ...params, speedExponent: 2 }
    const still = energyBurned(base, 0, quadratic)
    const one = energyBurned(base, 1, quadratic) - still
    const two = energyBurned(base, 2, quadratic) - still
    expect(two).toBeCloseTo(4 * one)
  })

  it('costs more with better vision', () => {
    expect(energyBurned({ ...base, vision: 100 }, 1, params)).toBeGreaterThan(energyBurned(base, 1, params))
  })

  it('scales every cost with metabolism', () => {
    const fast = { ...base, metabolism: 2 }
    expect(energyBurned(fast, 1.5, params)).toBeCloseTo(2 * energyBurned(base, 1.5, params))
  })
})

describe('energyFromPellet', () => {
  it('grows with metabolism^digestionExponent: with 0.5, 4× metabolism gives only 2× energy', () => {
    const sqrt = { ...params, digestionExponent: 0.5 } // pinned: must not depend on the default
    const low = energyFromPellet({ ...base, metabolism: 0.5 }, sqrt)
    const high = energyFromPellet({ ...base, metabolism: 2 }, sqrt)
    expect(high).toBeCloseTo(2 * low)
  })

  it('gives less than it costs: doubling metabolism doubles the burn but not the meal', () => {
    const fast = { ...base, metabolism: 2 }
    expect(energyFromPellet(fast, params)).toBeLessThan(2 * energyFromPellet(base, params))
  })
})
