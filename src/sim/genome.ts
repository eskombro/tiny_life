/**
 * Genetics: what organisms inherit, how it mutates, and what it means.
 *
 * Two layers, borrowed from biology:
 *   - Genes (genotype):    what is inherited and mutated. Every gene is a number in [0, 1].
 *   - Traits (phenotype):  what the genes mean in the world, e.g. speed in units/tick.
 *                          Computed from genes by `express()`.
 *
 * The genome only says WHAT an organism has. What a trait costs or does (e.g. "speed burns
 * energy") belongs to the behaviour and energy rules, not here.
 */

import { reflect01, wrap01 } from './math.ts'
import type { Rng } from './rng.ts'

/** How a gene stays inside [0, 1] when mutation pushes it past an edge. */
type Bounding = 'reflect' | 'wrap'

interface GeneDef {
  /** Trait value when the gene is 0. */
  min: number
  /** Trait value when the gene is 1. */
  max: number
  bounding: Bounding
  description: string
}

/**
 * The gene table: the single place that defines every gene.
 * Adding a gene = adding a line here. The order of this object is the canonical gene order.
 */
export const GENE_DEFS = {
  speed: { min: 0.5, max: 3, bounding: 'reflect', description: 'Maximum distance moved per tick (world units).' },
  vision: { min: 10, max: 120, bounding: 'reflect', description: 'Radius within which food is detected (world units).' },
  metabolism: { min: 0.5, max: 2, bounding: 'reflect', description: 'The pace of life: multiplies the rate at which energy is burned and the rate at which the body ages.' },
  reproductionThreshold: { min: 40, max: 200, bounding: 'reflect', description: 'Energy required before reproducing.' },
  caution: {
    min: 0,
    max: 1,
    bounding: 'reflect',
    description: 'Flees a predator closer than this share of its vision (0 = never flees, 1 = flees any it sees).',
  },
  hue: { min: 0, max: 360, bounding: 'wrap', description: 'Body colour in degrees. Neutral: no effect on survival, a lineage marker.' },
} as const satisfies Record<string, GeneDef>

export type GeneName = keyof typeof GENE_DEFS

/**
 * Gene names in a fixed order. Always iterate genes through this array:
 * a stable order means the RNG is consumed in the same order every run (determinism, D3).
 */
export const GENE_NAMES = Object.keys(GENE_DEFS) as GeneName[]

/** The genotype: one value in [0, 1] per gene. */
export type Genes = Record<GeneName, number>

/** The phenotype: one real-world value per gene, within that gene's [min, max]. */
export type Traits = Record<GeneName, number>

export interface MutationParams {
  /** Probability that each gene mutates when copied to a child (0–1). */
  rate: number
  /** Standard deviation of a mutation, in gene units: 0.02 = 2% of the gene's full range. */
  size: number
}

/** A genome drawn uniformly at random: used to seed the initial population. */
export function randomGenes(rng: Rng): Genes {
  const genes = {} as Genes
  for (const name of GENE_NAMES) genes[name] = rng.float()
  return genes
}

/**
 * Copy a parent's genes with random mutations. Returns a NEW object: the parent is never modified.
 * Each gene mutates with probability `rate`, by a normally distributed amount (mostly small,
 * occasionally large), then is bounded back into [0, 1] according to its gene definition.
 */
export function mutate(parent: Genes, rng: Rng, params: MutationParams): Genes {
  const child = {} as Genes
  for (const name of GENE_NAMES) {
    let value = parent[name]
    if (rng.chance(params.rate)) {
      value += rng.gaussian(0, params.size)
      value = GENE_DEFS[name].bounding === 'wrap' ? wrap01(value) : reflect01(value)
    }
    child[name] = value
  }
  return child
}

/** Turn genes into traits: a linear map from [0, 1] onto each gene's [min, max]. */
export function express(genes: Genes): Traits {
  const traits = {} as Traits
  for (const name of GENE_NAMES) {
    const { min, max } = GENE_DEFS[name]
    traits[name] = min + genes[name] * (max - min)
  }
  return traits
}
