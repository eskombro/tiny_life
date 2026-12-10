/**
 * The colour lens (D33): what an organism's colour shows on the dish.
 *
 *   - family: its hue gene, a neutral lineage marker (organismColor.ts). Related organisms look alike.
 *   - a trait: how much of it the organism has, pale (little) to dark (a lot), in that trait's colour.
 *
 * The trait scale is FIXED: the gene's whole range (GENE_DEFS min–max), not the range alive right
 * now. A given shade always means the same value, so when the population evolves the whole dish
 * changes shade; a scale fitted to the living would always look equally varied and hide evolution.
 * The cost: a population packed into a narrow band shows as nearly one shade (it IS nearly uniform).
 *
 * Darker always means MORE of the trait, even where more is a mixed blessing (metabolism):
 * one rule, and the legend's words say which end is which.
 */

import { GENE_DEFS, type GeneName } from '../sim/genome.ts'
import { ORG } from '../sim/snapshot.ts'
import { organismColor } from './organismColor.ts'

export type TraitLens = Exclude<GeneName, 'hue'>
export type Lens = 'family' | TraitLens

export interface LensDef {
  id: Lens
  /** Button text. */
  label: string
  /** What the colour means, for tooltips and the legend. */
  description: string
  /** The legend's words for the pale and the dark end (trait lenses only). */
  low?: string
  high?: string
  /** Decimals for the legend's numbers. */
  decimals?: number
}

/** In the order the picker shows them. Family first: the default, and the only non-trait lens. */
export const LENSES: LensDef[] = [
  { id: 'family', label: 'Family', description: 'Colour by family: related organisms look alike (a neutral gene).' },
  { id: 'speed', label: 'Speed', description: 'Colour by speed: darker is faster.', low: 'slow', high: 'fast', decimals: 1 },
  { id: 'vision', label: 'Vision', description: 'Colour by vision: darker sees further.', low: 'near', high: 'far', decimals: 0 },
  { id: 'metabolism', label: 'Metabolism', description: 'Colour by metabolism: darker lives faster (burns energy and ages faster).', low: 'slow', high: 'fast', decimals: 1 },
  { id: 'reproductionThreshold', label: 'Breeding', description: 'Colour by breeding threshold: darker waits for more energy before dividing.', low: 'early', high: 'late', decimals: 0 },
  { id: 'caution', label: 'Caution', description: 'Colour by caution: darker flees predators from further away.', low: 'bold', high: 'wary', decimals: 2 },
]

export const isLens = (value: string): value is Lens => LENSES.some((l) => l.id === value)

/** The snapshot column holding each trait. */
const COLUMN: Record<TraitLens, number> = {
  speed: ORG.speed,
  vision: ORG.vision,
  metabolism: ORG.metabolism,
  reproductionThreshold: ORG.reproductionThreshold,
  caution: ORG.caution,
}

/**
 * One ramp per trait, pale to dark, so each trait has its own colour: speed blue, vision green,
 * metabolism amber (warm: burning energy), breeding violet, caution teal. Only one lens shows at a time, so the
 * ramps never need telling apart from each other; each must only work on its own, on the white dish:
 *   - one hue, lightness falling in even steps (built in OKLCH: L 0.75 → 0.33, hue fixed);
 *   - the pale end still clears 2:1 contrast against white, so the palest organism stands out;
 * all checked with the palette validator (caution's ramp only by its pale end's contrast so far). None is red: red is the selection's (D27).
 */
const RAMP_STOPS: Record<TraitLens, string[]> = {
  speed: ['#73b1ff', '#4895f3', '#2c7bd7', '#0761bb', '#004a93', '#01346b'],
  vision: ['#2fc183', '#0aa76e', '#028d5c', '#04734b', '#005b3a', '#01442a'],
  metabolism: ['#f99c2b', '#da8302', '#b86e07', '#975904', '#774602', '#593301'],
  reproductionThreshold: ['#b59aff', '#9f76fa', '#865bdd', '#6e40c1', '#5823a5', '#410185'],
  caution: ['#4fb8c9', '#2a9fb3', '#13879a', '#076f80', '#035867', '#01414d'],
}

/** How many shades each ramp is cut into: far more than an eye tells apart on a small body. */
const SHADES = 64

/** Built once: drawing then picks a ready-made string instead of building one per organism per frame. */
const RAMPS = Object.fromEntries(
  (Object.keys(RAMP_STOPS) as TraitLens[]).map((trait) => [
    trait,
    Array.from({ length: SHADES }, (_, i) => mixStops(RAMP_STOPS[trait], i / (SHADES - 1))),
  ]),
) as Record<TraitLens, string[]>

/** Where `value` sits in the trait's genetic range, 0–1 (clamped). */
export function traitPosition(lens: TraitLens, value: number): number {
  const { min, max } = GENE_DEFS[lens]
  return Math.min(1, Math.max(0, (value - min) / (max - min)))
}

/** A trait's ramp colour at t (0 = palest, 1 = darkest). */
export function rampColor(trait: TraitLens, t: number): string {
  const clamped = Math.min(1, Math.max(0, t))
  return RAMPS[trait][Math.round(clamped * (SHADES - 1))]
}

/** The trait's own colour, for small marks that stand for the whole trait (a swatch, a chart line). */
export const traitColor = (trait: TraitLens): string => rampColor(trait, 0.6)

/** The colour of the organism in snapshot row `row`, under the lens. */
export function lensColor(lens: Lens, orgs: Float64Array, row: number): string {
  if (lens === 'family') return organismColor(orgs[row + ORG.hue])
  return rampColor(lens, traitPosition(lens, orgs[row + COLUMN[lens]]))
}

/** The same from an organism's traits (the inspector's swatch). */
export function lensColorOfTraits(lens: Lens, traits: Record<GeneName, number>): string {
  if (lens === 'family') return organismColor(traits.hue)
  return rampColor(lens, traitPosition(lens, traits[lens]))
}

/** The mean of a trait over the organisms in a snapshot (null when there are none): the legend's marker. */
export function traitMean(lens: TraitLens, orgs: Float64Array, count: number): number | null {
  if (count === 0) return null
  let sum = 0
  for (let n = 0; n < count; n++) sum += orgs[n * ORG.stride + COLUMN[lens]]
  return sum / count
}

/** A trait's ramp as a CSS gradient, for the legend: drawn from the same stops, so it matches the dish. */
export const rampGradient = (trait: TraitLens): string => `linear-gradient(to right, ${RAMP_STOPS[trait].join(', ')})`

/** Linear mix in sRGB between neighbouring stops. The stops are close, so the steps stay even. */
function mixStops(stops: string[], t: number): string {
  const span = (stops.length - 1) * t
  const i = Math.min(stops.length - 2, Math.floor(span))
  const f = span - i
  const a = hexToRgb(stops[i])
  const b = hexToRgb(stops[i + 1])
  const mix = a.map((c, k) => Math.round(c + (b[k] - c) * f))
  return `rgb(${mix[0]} ${mix[1]} ${mix[2]})`
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
