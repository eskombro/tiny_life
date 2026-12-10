import { describe, expect, it } from 'vitest'
import { GENE_DEFS } from '../sim/genome.ts'
import { ORG } from '../sim/snapshot.ts'
import { lensColor, lensColorOfTraits, rampColor, traitColor, traitMean, traitPosition } from './lens.ts'
import { organismColor } from './organismColor.ts'

/** Relative luminance-ish: the sum of the channels is enough to order shades of one hue. */
const brightness = (css: string) => css.match(/\d+/g)!.slice(0, 3).map(Number).reduce((a, b) => a + b)

function orgRows(rows: Partial<Record<keyof typeof ORG, number>>[]): Float64Array {
  const orgs = new Float64Array(rows.length * ORG.stride)
  rows.forEach((r, n) => {
    for (const [k, v] of Object.entries(r)) orgs[n * ORG.stride + ORG[k as keyof typeof ORG]] = v
  })
  return orgs
}

describe('traitPosition', () => {
  it('places a trait on its whole genetic range (a fixed scale)', () => {
    const { min, max } = GENE_DEFS.speed
    expect(traitPosition('speed', min)).toBe(0)
    expect(traitPosition('speed', max)).toBe(1)
    expect(traitPosition('speed', (min + max) / 2)).toBeCloseTo(0.5)
  })

  it('clamps values outside the range', () => {
    expect(traitPosition('vision', -100)).toBe(0)
    expect(traitPosition('vision', 10_000)).toBe(1)
  })
})

describe('rampColor', () => {
  const traits = ['speed', 'vision', 'metabolism', 'reproductionThreshold'] as const

  it('runs from pale to dark, steadily, for every trait', () => {
    for (const trait of traits) {
      let previous = Infinity
      for (let t = 0; t <= 1; t += 0.05) {
        const b = brightness(rampColor(trait, t))
        expect(b).toBeLessThanOrEqual(previous)
        previous = b
      }
      expect(brightness(rampColor(trait, 0))).toBeGreaterThan(brightness(rampColor(trait, 1)) + 200)
    }
  })

  it('gives each trait its own colour', () => {
    const own = new Set(traits.map((t) => traitColor(t)))
    expect(own.size).toBe(traits.length)
  })
})

describe('lensColor', () => {
  const orgs = orgRows([
    { hue: 200, speed: GENE_DEFS.speed.min, metabolism: GENE_DEFS.metabolism.max },
    { hue: 40, speed: GENE_DEFS.speed.max, metabolism: GENE_DEFS.metabolism.min },
  ])

  it('family: the hue gene’s colour, as before', () => {
    expect(lensColor('family', orgs, 0)).toBe(organismColor(200))
  })

  it('a trait: darker for more of it', () => {
    expect(brightness(lensColor('speed', orgs, ORG.stride))).toBeLessThan(brightness(lensColor('speed', orgs, 0)))
    expect(brightness(lensColor('metabolism', orgs, 0))).toBeLessThan(brightness(lensColor('metabolism', orgs, ORG.stride)))
  })

  it('agrees with the colour from traits (the inspector’s swatch matches the dish)', () => {
    const traits = { speed: GENE_DEFS.speed.max, vision: 50, metabolism: 1, reproductionThreshold: 100, caution: 0.5, hue: 40 }
    expect(lensColorOfTraits('speed', traits)).toBe(lensColor('speed', orgs, ORG.stride))
    expect(lensColorOfTraits('family', traits)).toBe(organismColor(40))
  })
})

describe('traitMean', () => {
  it('averages a trait over the organisms, null when there are none', () => {
    const orgs = orgRows([{ vision: 20 }, { vision: 40 }])
    expect(traitMean('vision', orgs, 2)).toBe(30)
    expect(traitMean('vision', orgs, 0)).toBeNull()
  })
})
