/**
 * From the stats history (sim/history.ts) to chart data (chart.ts): which columns become which
 * lines, in which colours, and which timeline events become shaded bands.
 */

import { GENE_DEFS } from '../sim/genome.ts'
import type { HistoryData } from '../sim/history.ts'
import { STAT, TRACKED_TRAITS, type StatName, type TrackedTrait } from '../sim/stats.ts'
import type { ChartBand, ChartData } from './chart.ts'
import { climateOf } from './climate.ts'
import { traitColor } from './lens.ts'
import { organismColor } from './organismColor.ts'

/**
 * Series colours, checked with a palette validator against a light surface: both inside the
 * readable lightness band, and far apart even with colour blindness. (Black and grey, the obvious
 * Swiss pair, fail it: grey reads as "no colour", not as a series.)
 */
export const SERIES_COLORS = {
  organisms: '#8b6cf2',
  food: '#23a36f',
  predators: '#d4720b', // orange: apart from both, and not the selection's red. (Not yet run through the validator.)
} as const

/** One column of the history (e.g. STAT.population), as an array with one value per row. */
export function column(history: HistoryData, stat: StatName): Float64Array {
  const out = new Float64Array(history.length)
  for (let i = 0; i < history.length; i++) out[i] = history.rows[i * history.stride + STAT[stat]]
  return out
}

/** The tick at which each row starts. */
export function rowTicks(history: HistoryData): Float64Array {
  const out = new Float64Array(history.length)
  for (let i = 0; i < history.length; i++) out[i] = i * history.bucketTicks
  return out
}

/**
 * Shaded periods from the timeline: each event lasts until the next one (or until `end`), with the
 * climate of its food factor (see climate.ts). A return to normal (×1) isn't shaded.
 */
export function eventBands(history: HistoryData, end: number): ChartBand[] {
  const bands: ChartBand[] = []
  history.events.forEach((event, i) => {
    if (event.foodFactor === 1) return
    const to = history.events[i + 1]?.tick ?? end
    bands.push({ from: event.tick, to, label: event.label, climate: climateOf(event.foodFactor) })
  })
  return bands
}

/** Whether any predator was alive at any point of the run: if never, the chart leaves the line out. */
function hasPredators(history: HistoryData): boolean {
  for (let i = 0; i < history.length; i++) if (history.rows[i * history.stride + STAT.predators] > 0) return true
  return false
}

/** Population (with its min–max range), food and, once there have been any, predators over the whole run. */
export function populationChart(history: HistoryData): ChartData {
  const x = rowTicks(history)
  const end = x.length > 0 ? x[x.length - 1] : 0
  return {
    x,
    series: [
      {
        label: 'Organisms',
        color: SERIES_COLORS.organisms,
        values: column(history, 'population'),
        low: column(history, 'populationMin'),
        high: column(history, 'populationMax'),
      },
      { label: 'Food', color: SERIES_COLORS.food, values: column(history, 'food') },
      ...(hasPredators(history) ? [{ label: 'Predators', color: SERIES_COLORS.predators, values: column(history, 'predators'), axis: 'right' as const }] : []),
    ],
    bands: eventBands(history, end),
  }
}

/** How each tracked trait is titled and written. */
const TRAIT_LABELS: Record<TrackedTrait, { title: string; unit: string; decimals: number }> = {
  speed: { title: 'Speed', unit: 'distance per tick', decimals: 2 },
  vision: { title: 'Vision', unit: 'radius', decimals: 0 },
  metabolism: { title: 'Metabolism', unit: 'pace of life ×', decimals: 2 },
  reproductionThreshold: { title: 'Reproduction threshold', unit: 'energy', decimals: 0 },
  caution: { title: 'Caution', unit: 'flees within this share of vision', decimals: 2 },
}

export interface TraitChart {
  trait: TrackedTrait
  title: string
  unit: string
  data: ChartData
}

/**
 * One chart per tracked trait: the population's mean, with a wash one standard deviation either side
 * (where about two thirds of the population sits). The y axis is the trait's whole possible range
 * (from the gene table), so the charts show where the population sits among everything genes allow,
 * and a narrowing wash shows diversity being lost.
 */
export function traitCharts(history: HistoryData): TraitChart[] {
  const x = rowTicks(history)
  const bands = eventBands(history, x.length > 0 ? x[x.length - 1] : 0)
  return TRACKED_TRAITS.map((trait) => {
    const { title, unit, decimals } = TRAIT_LABELS[trait]
    const mean = column(history, trait)
    const sd = column(history, `${trait}Sd`)
    return {
      trait,
      title,
      unit,
      data: {
        x,
        bands,
        yRange: [GENE_DEFS[trait].min, GENE_DEFS[trait].max],
        series: [
          {
            label: 'mean',
            color: traitColor(trait), // the trait's own colour, as on the dish under its lens (D33)
            values: mean,
            low: mean.map((m, i) => m - sd[i]),
            high: mean.map((m, i) => m + sd[i]),
            format: (v: number) => v.toFixed(decimals),
          },
        ],
      },
    }
  })
}

/**
 * At most this many founder families are drawn (D50). Drawing cost grows with the bands (300 founders:
 * up to ~280 ms a redraw), and past a few dozen their colours can't be told apart anyway.
 */
export const MAX_FAMILY_BANDS = 24

/**
 * Founder families (D47): how many living organisms descend from each founder, stacked, each in its
 * founder's colour, as the family lens draws its descendants on the dish (they drift from it).
 *
 * Only the `maxBands` families that ever grew largest (by their peak) are drawn, in founding order
 * (bands don't swap places as families grow). The others are left off the chart, not drawn as a band:
 * their members are only counted, in `offChart` (the readout names them). So with more than `maxBands`
 * founders, the top of the stack is less than the whole population (D50).
 */
export function familiesChart(history: HistoryData, maxBands = MAX_FAMILY_BANDS): ChartData {
  const x = rowTicks(history)
  const end = x.length > 0 ? x[x.length - 1] : 0
  const counts = history.familyHues.map((_, f) => {
    const values = new Float64Array(history.length)
    for (let i = 0; i < history.length; i++) values[i] = history.rows[i * history.stride + STAT.stride + f]
    return values
  })
  const peak = counts.map((values) => values.reduce((m, v) => Math.max(m, v), 0))
  // The largest by peak; ties go to the earlier founder. Then back into founding order.
  const drawn = new Set(
    counts
      .map((_, f) => f)
      .sort((a, b) => peak[b] - peak[a] || a - b)
      .slice(0, maxBands),
  )
  const series: ChartData['series'] = []
  const others = new Float64Array(history.length)
  counts.forEach((values, f) => {
    if (drawn.has(f)) series.push({ label: `Family ${f + 1}`, color: organismColor(history.familyHues[f]), values })
    else for (let i = 0; i < history.length; i++) others[i] += values[i]
  })
  return {
    x,
    stacked: true,
    series,
    ...(drawn.size < counts.length ? { offChart: { label: 'in smaller families, not drawn', values: others } } : {}),
    bands: eventBands(history, end),
  }
}

/** Founder families still alive in the history's latest row (a merged row's count may be a fraction). */
export function familiesAlive(history: HistoryData): number {
  const last = history.length - 1
  if (last < 0) return 0
  let alive = 0
  for (let f = 0; f < history.familyHues.length; f++) if (history.rows[last * history.stride + STAT.stride + f] >= 0.5) alive++
  return alive
}
