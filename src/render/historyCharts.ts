/**
 * From the stats history (sim/history.ts) to chart data (chart.ts): which columns become which
 * lines, in which colours, and which timeline events become shaded bands.
 */

import { GENE_DEFS } from '../sim/genome.ts'
import type { HistoryData } from '../sim/history.ts'
import { STAT, TRACKED_TRAITS, type StatName, type TrackedTrait } from '../sim/stats.ts'
import type { ChartBand, ChartData } from './chart.ts'
import { climateOf } from './climate.ts'

/**
 * Series colours, checked with a palette validator against the chart surface (#111821): both inside
 * the readable lightness band for a dark background, and far apart even with colour blindness.
 * Food is a darker step of the pellets' green, so the chart and the dish speak the same language.
 */
export const SERIES_COLORS = {
  organisms: '#9887ef',
  food: '#2fb07c',
} as const

/** One column of the history (e.g. STAT.population), as an array with one value per row. */
export function column(history: HistoryData, stat: StatName): Float64Array {
  const out = new Float64Array(history.length)
  for (let i = 0; i < history.length; i++) out[i] = history.rows[i * STAT.stride + STAT[stat]]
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

/** Population (with its min–max range) and food over the whole run. */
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
    ],
    bands: eventBands(history, end),
  }
}

/** How each tracked trait is titled and written. */
const TRAIT_LABELS: Record<TrackedTrait, { title: string; unit: string; decimals: number }> = {
  speed: { title: 'Speed', unit: 'distance per tick', decimals: 2 },
  vision: { title: 'Vision', unit: 'radius', decimals: 0 },
  metabolism: { title: 'Metabolism', unit: 'energy burn ×', decimals: 2 },
  reproductionThreshold: { title: 'Reproduction threshold', unit: 'energy', decimals: 0 },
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
            color: SERIES_COLORS.organisms,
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
