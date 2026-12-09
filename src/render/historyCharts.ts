/**
 * From the stats history (sim/history.ts) to chart data (chart.ts): which columns become which
 * lines, in which colours, and which timeline events become shaded bands.
 */

import type { HistoryData } from '../sim/history.ts'
import { STAT, type StatName } from '../sim/stats.ts'
import type { ChartBand, ChartData } from './chart.ts'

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
 * Shaded periods from the timeline: each event lasts until the next one (or until `end`).
 * Less food than normal is "scarce", more is "plenty"; a return to normal (×1) isn't shaded.
 */
export function eventBands(history: HistoryData, end: number): ChartBand[] {
  const bands: ChartBand[] = []
  history.events.forEach((event, i) => {
    if (event.foodFactor === 1) return
    const to = history.events[i + 1]?.tick ?? end
    bands.push({ from: event.tick, to, label: event.label, tone: event.foodFactor < 1 ? 'scarce' : 'plenty' })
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
