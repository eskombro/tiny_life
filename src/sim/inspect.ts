/**
 * Everything the inspector shows about ONE organism.
 *
 * Unlike snapshots (thousands of organisms, flattened into typed arrays for speed), this is one small
 * plain object: readable fields, copied by postMessage in microseconds. Each format fits its job.
 */

import type { Genes, Traits } from './genome.ts'
import type { Organism, World } from './world.ts'

export interface OrganismDetails {
  id: number
  /** The tick these details were taken at. */
  tick: number
  x: number
  y: number
  energy: number
  age: number
  /** The world's lifespan (maxAge), so the UI can show age as a fraction of a life. */
  maxAge: number
  /** The age (ticks) from which it can split (config.maturity × maxAge). */
  adultAge: number
  generation: number
  parentId: number | null
  /** Is the parent still alive (so the UI can offer to jump to it)? */
  parentAlive: boolean
  /** Children of this organism that are alive right now. */
  livingChildren: number
  /** The genotype, each gene in [0, 1]. */
  genes: Genes
  /** The phenotype, in real units. */
  traits: Traits
}

/** Find an organism by id. A linear scan: done once per snapshot, for one organism, it is cheap. */
export function findOrganism(world: World, id: number): Organism | undefined {
  return world.organisms.find((o) => o.id === id)
}

export function describeOrganism(world: World, org: Organism): OrganismDetails {
  let livingChildren = 0
  let parentAlive = false
  for (const other of world.organisms) {
    if (other.parentId === org.id) livingChildren++
    if (other.id === org.parentId) parentAlive = true
  }
  return {
    id: org.id,
    tick: world.tick,
    x: org.x,
    y: org.y,
    energy: org.energy,
    age: org.age,
    maxAge: world.config.maxAge,
    adultAge: world.config.maturity * world.config.maxAge,
    generation: org.generation,
    parentId: org.parentId,
    parentAlive,
    livingChildren,
    // Copies, not references: the details must not change when the world steps on.
    genes: { ...org.genes },
    traits: { ...org.traits },
  }
}
