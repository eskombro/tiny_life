import { describe, expect, it } from 'vitest'
import { GENE_DEFS, GENE_NAMES, express, mutate, randomGenes, type Genes } from './genome.ts'
import { Rng } from './rng.ts'

/** Every gene set to the same value, for readable tests. */
function uniformGenes(value: number): Genes {
  return Object.fromEntries(GENE_NAMES.map((name) => [name, value])) as Genes
}

describe('randomGenes', () => {
  it('gives every gene a value in [0, 1)', () => {
    const genes = randomGenes(Rng.fromSeed(1))
    for (const name of GENE_NAMES) {
      expect(genes[name]).toBeGreaterThanOrEqual(0)
      expect(genes[name]).toBeLessThan(1)
    }
  })

  it('is deterministic for a given seed', () => {
    expect(randomGenes(Rng.fromSeed(1))).toEqual(randomGenes(Rng.fromSeed(1)))
  })
})

describe('express', () => {
  it('maps gene 0 to the trait min and gene 1 to the trait max', () => {
    const low = express(uniformGenes(0))
    const high = express(uniformGenes(1))
    for (const name of GENE_NAMES) {
      expect(low[name]).toBe(GENE_DEFS[name].min)
      expect(high[name]).toBe(GENE_DEFS[name].max)
    }
  })

  it('maps linearly in between', () => {
    expect(express(uniformGenes(0.5)).speed).toBeCloseTo((GENE_DEFS.speed.min + GENE_DEFS.speed.max) / 2)
  })
})

describe('mutate', () => {
  const parent = uniformGenes(0.5)

  it('never modifies the parent', () => {
    const before = { ...parent }
    mutate(parent, Rng.fromSeed(3), { rate: 1, size: 0.5 })
    expect(parent).toEqual(before)
  })

  it('copies genes exactly when the mutation rate is 0', () => {
    expect(mutate(parent, Rng.fromSeed(3), { rate: 0, size: 0.5 })).toEqual(parent)
  })

  it('changes every gene when the mutation rate is 1', () => {
    const child = mutate(parent, Rng.fromSeed(3), { rate: 1, size: 0.05 })
    for (const name of GENE_NAMES) expect(child[name]).not.toBe(parent[name])
  })

  it('makes mostly small changes', () => {
    const rng = Rng.fromSeed(8)
    const size = 0.02
    for (let i = 0; i < 1000; i++) {
      const child = mutate(parent, rng, { rate: 1, size })
      // With a normal distribution, a change beyond 5 standard deviations is ~1 in 1.7 million.
      for (const name of GENE_NAMES) expect(Math.abs(child[name] - parent[name])).toBeLessThan(5 * size)
    }
  })

  it('keeps genes in [0, 1] even after many huge mutations', () => {
    const rng = Rng.fromSeed(9)
    let genes = uniformGenes(0.99)
    for (let generation = 0; generation < 1000; generation++) {
      genes = mutate(genes, rng, { rate: 1, size: 0.5 })
      for (const name of GENE_NAMES) {
        expect(genes[name]).toBeGreaterThanOrEqual(0)
        expect(genes[name]).toBeLessThanOrEqual(1)
      }
    }
  })

  it('wraps hue around the colour wheel instead of bouncing', () => {
    const rng = Rng.fromSeed(1)
    // Push hue past the top many times: a wrapping gene can end up near 0, a reflecting one cannot.
    const nearTop = { ...parent, hue: 0.999 }
    const hues = Array.from({ length: 200 }, () => mutate(nearTop, rng, { rate: 1, size: 0.01 }).hue)
    expect(hues.some((h) => h < 0.1)).toBe(true)
  })
})
