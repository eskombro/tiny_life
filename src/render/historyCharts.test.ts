import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../sim/config.ts'
import { History } from '../sim/history.ts'
import { findScenario } from '../sim/scenarios.ts'
import { createWorld, step } from '../sim/world.ts'
import { column, eventBands, populationChart, rowTicks } from './historyCharts.ts'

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

  it('turns timeline events into bands: scarce below ×1, plenty above, none at ×1', () => {
    const h = { ...historyOf(), events: [
      { tick: 100, label: 'Summer', foodFactor: 2 },
      { tick: 300, label: 'Winter', foodFactor: 0.3 },
      { tick: 500, label: 'Recovery', foodFactor: 1 },
      { tick: 700, label: 'Drought', foodFactor: 0.5 },
    ] }
    expect(eventBands(h, 900)).toEqual([
      { from: 100, to: 300, label: 'Summer', tone: 'plenty' },
      { from: 300, to: 500, label: 'Winter', tone: 'scarce' },
      { from: 700, to: 900, label: 'Drought', tone: 'scarce' }, // still going: ends at the last row
    ])
  })

  it('shows only the events that have happened', () => {
    const famine = findScenario('famine').config
    expect(populationChart(historyOf(famine, 50)).bands).toEqual([])
  })
})
