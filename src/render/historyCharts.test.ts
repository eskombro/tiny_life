import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../sim/config.ts'
import { History } from '../sim/history.ts'
import { findScenario } from '../sim/scenarios.ts'
import { createWorld, step } from '../sim/world.ts'
import { GENE_DEFS } from '../sim/genome.ts'
import { STAT } from '../sim/stats.ts'
import { climateOf } from './climate.ts'
import { column, eventBands, populationChart, rowTicks, traitCharts } from './historyCharts.ts'

function historyOf(config = DEFAULT_CONFIG, ticks = 100) {
  const world = createWorld(config, 1)
  const history = new History()
  history.record(world)
  for (let i = 0; i < ticks; i++) {
    step(world)
    history.record(world)
  }
  return history.export(world)
}

describe('history → chart data', () => {
  it('extracts a column and the tick of each row', () => {
    const h = historyOf()
    expect(column(h, 'population')[0]).toBe(DEFAULT_CONFIG.initialPopulation)
    expect(Array.from(rowTicks(h)).slice(0, 3)).toEqual([0, 10, 20])
  })

  it('charts organisms (with their min–max range) and food', () => {
    const chart = populationChart(historyOf())
    expect(chart.series.map((s) => s.label)).toEqual(['Organisms', 'Food'])
    expect(chart.series[0].low).toBeDefined()
    expect(chart.x.length).toBe(11)
  })

  it('adds a predators line once there have been predators, not before', () => {
    const withPredators = populationChart(historyOf(findScenario('predators').config))
    expect(withPredators.series.map((s) => s.label)).toEqual(['Organisms', 'Food', 'Predators'])
    expect(withPredators.series[2].values[0]).toBe(3)
    expect(withPredators.series[2].axis).toBe('right') // a few predators beside hundreds of pellets: own scale
  })

  it('turns timeline events into bands with their climate, none at ×1', () => {
    const h = { ...historyOf(), events: [
      { tick: 100, label: 'Summer', foodFactor: 2 },
      { tick: 300, label: 'Winter', foodFactor: 0.3 },
      { tick: 500, label: 'Recovery', foodFactor: 1 },
      { tick: 700, label: 'Drought', foodFactor: 0.5 },
    ] }
    expect(eventBands(h, 900)).toEqual([
      { from: 100, to: 300, label: 'Summer', climate: 0.5 },
      { from: 300, to: 500, label: 'Winter', climate: climateOf(0.3) },
      { from: 700, to: 900, label: 'Drought', climate: -0.5 }, // still going: ends at the last row
    ])
  })

  it('shows only the events that have happened', () => {
    const famine = findScenario('famine').config
    expect(populationChart(historyOf(famine, 50)).bands).toEqual([])
  })

  it('charts each tracked trait as a mean with a ±1 sd wash, on the gene\'s full range', () => {
    const h = historyOf()
    const charts = traitCharts(h)
    expect(charts.map((c) => c.trait)).toEqual(['speed', 'vision', 'metabolism', 'reproductionThreshold', 'caution'])
    const speed = charts[0].data
    expect(speed.yRange).toEqual([GENE_DEFS.speed.min, GENE_DEFS.speed.max])
    const s = speed.series[0]
    const mean = h.rows[STAT.speed]
    const sd = h.rows[STAT.speedSd]
    expect(s.values[0]).toBe(mean)
    expect(s.low![0]).toBeCloseTo(mean - sd)
    expect(s.high![0]).toBeCloseTo(mean + sd)
    expect(s.format!(1.234)).toBe('1.23')
  })
})
