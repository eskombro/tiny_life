/**
 * How does the cost of one simulation tick grow with the size of the world?
 *
 * Every size-related setting is scaled together by a factor k (world AREA, population, food, food
 * rate), so density stays constant and only the size of the world changes. That is the realistic
 * way a world "gets bigger", and the situation a spatial index is meant to help with.
 *
 * Run: npm run bench
 */

import { DEFAULT_CONFIG, type SimConfig } from '../src/sim/config.ts'
import { createWorld, step } from '../src/sim/world.ts'

const SCALES = [1, 4, 16, 64]
const WARMUP_TICKS = 300 // let the population settle before timing
const MEASURED_TICKS = 300
const SEED = 1

function scaled(k: number): SimConfig {
  const c = DEFAULT_CONFIG
  const side = Math.sqrt(k) // k× the area = √k× each side
  return {
    ...c,
    width: c.width * side,
    height: c.height * side,
    initialPopulation: c.initialPopulation * k,
    initialFood: c.initialFood * k,
    maxFood: c.maxFood * k,
    foodGrowth: { ...c.foodGrowth, pelletsPerTick: c.foodGrowth.pelletsPerTick * k },
  }
}

console.log('scale  organisms   food   ms/tick   ticks/s   vs 60 ticks/s')
let previousMs = 0
for (const k of SCALES) {
  const world = createWorld(scaled(k), SEED)
  for (let i = 0; i < WARMUP_TICKS; i++) step(world)

  let organisms = 0
  let food = 0
  const start = performance.now()
  for (let i = 0; i < MEASURED_TICKS; i++) {
    step(world)
    organisms += world.organisms.length
    food += world.food.length
  }
  const ms = (performance.now() - start) / MEASURED_TICKS

  const growth = previousMs ? `  (${(ms / previousMs).toFixed(1)}× previous)` : ''
  previousMs = ms
  console.log(
    [
      `${k}×`.padStart(5),
      Math.round(organisms / MEASURED_TICKS).toString().padStart(10),
      Math.round(food / MEASURED_TICKS).toString().padStart(6),
      ms.toFixed(3).padStart(9),
      Math.round(1000 / ms).toString().padStart(9),
      `${(1000 / ms / 60).toFixed(0)}× real time`.padStart(15),
    ].join(' ') + growth,
  )
}
