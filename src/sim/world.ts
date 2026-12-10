/**
 * The world: its data, how it is created, and how it advances by one tick.
 *
 * `step()` MUTATES the world in place, for speed: copying thousands of organisms every tick
 * would waste memory and time. Code outside the engine (render, UI) never sees the live world,
 * only snapshots of it (see docs/decisions.md, D8).
 */

import type { SimConfig, TimelineEvent } from './config.ts'
import { energyBurned, energyFromPellet } from './energy.ts'
import { angleDiff, clamp } from './math.ts'
import { express, mutate, randomGenes, type Genes, type Traits } from './genome.ts'
import { Rng } from './rng.ts'
import { SpatialGrid } from './spatialGrid.ts'

/**
 * Side of a food-grid cell, in world units. An engine detail, not a simulation rule: it changes
 * speed, never results. Chosen by measurement (npm run bench), see docs/decisions.md D13.
 */
const FOOD_GRID_CELL_SIZE = 80

export interface Organism {
  /** Unique for the whole run, never reused. */
  id: number
  x: number
  y: number
  /** Direction of travel in radians (0 = right, π/2 = down: canvas y grows downwards). */
  heading: number
  energy: number
  /** Ticks lived so far. */
  age: number
  /** Ticks left resting after splitting (config.breedingRest): 0 = free to move. */
  restTicks: number
  /** The tick of its latest split, or -1 if it never split. Lets the renderer mark births (D35). */
  lastSplitTick: number
  /** 0 for the initial population, parent's generation + 1 for offspring. */
  generation: number
  /** The parent's id, or null for the initial population. The basis for lineages later. */
  parentId: number | null
  genes: Genes
  /** Expressed once at birth from `genes`: traits never change during a life. */
  traits: Traits
}

export interface Food {
  id: number
  x: number
  y: number
}

export interface World {
  config: SimConfig
  /** The seed this world was created from: with `config`, all it takes to reproduce the run. */
  seed: number
  /**
   * The timeline this world plays (copied from the config at creation), how much of it has been
   * applied, and its current effect. Owned by the world, not the config: see D18.
   */
  timeline: TimelineEvent[]
  eventsApplied: number
  /** Multiplier on food growth set by the latest timeline event (1 without events). */
  foodFactor: number
  /** Label of the latest applied event, or null. */
  eventLabel: string | null
  /** Simulation time. The only clock the engine knows (D3). */
  tick: number
  /** The world's single source of randomness. */
  rng: Rng
  /** Next id to hand out. A counter, so ids are deterministic too. */
  nextId: number
  organisms: Organism[]
  food: Food[]
  /**
   * Spatial index over `food`, for fast "nearest pellet" queries. Derived data: it can always be
   * rebuilt from `food`. Keep the two in sync by changing food ONLY through addFood / removeFood.
   */
  foodGrid: SpatialGrid<Food>
}

/**
 * Replace the config of a running world (e.g. from a slider). Takes effect from the next tick.
 *
 * Most fields are read every tick, so they act at once. A few only matter when a world is created
 * (initialPopulation, initialFood, initialEnergy, timeline): changing them has no effect until a new
 * world. The world keeps its own copy of the timeline and its progress through it.
 * The size cannot change at all: the food grid and every position were built for it.
 *
 * Note: a run is reproducible from its seed and config only if the config isn't changed mid-run
 * (or if we also record at which tick each change happened).
 */
export function setConfig(world: World, config: SimConfig): void {
  if (config.width !== world.config.width || config.height !== world.config.height) {
    throw new Error('A running world cannot change size: create a new world instead.')
  }
  world.config = config
}

/** Build a fresh world. Same config + same seed ⇒ the very same world. */
export function createWorld(config: SimConfig, seed: number): World {
  const world: World = {
    config,
    seed,
    timeline: config.timeline,
    eventsApplied: 0,
    foodFactor: 1,
    eventLabel: null,
    tick: 0,
    rng: Rng.fromSeed(seed),
    nextId: 1,
    organisms: [],
    food: [],
    foodGrid: new SpatialGrid<Food>(config.width, config.height, FOOD_GRID_CELL_SIZE),
  }
  // Order matters for determinism: food first, then organisms, each in a fixed loop.
  plantStartingFood(world)
  for (let i = 0; i < config.initialPopulation; i++) world.organisms.push(spawnInitialOrganism(world))
  applyDueEvents(world) // events at tick 0
  return world
}

/**
 * The shortest stride while turning towards food, as a share of the full one: what's left when the
 * pellet is beside or behind (D40). Not zero, so an organism pivots on a small circle, never on the spot.
 */
const MIN_TURNING_STRIDE = 0.1

/**
 * Advance the world by one tick. The order of operations is part of the rules:
 *   1. each organism, in array order:
 *        sense (nearest visible food) -> steer (slowing to turn) -> move -> bounce off walls -> eat -> burn energy -> age
 *        -> reproduce, adults only (newborns are set aside, not added yet)
 *      A parent resting after a split (restTicks > 0) skips sense to eat: it only burns and ages.
 *   2. remove the dead: out of energy, or too old
 *   3. add this tick's newborns at the end of the array (they act from the next tick)
 *   4. grow new food (anywhere, or sprouting near existing pellets: see config.foodGrowth)
 *
 * Known bias: organisms earlier in the array act first, so they win ties for the same pellet.
 * Deterministic, but not fair. Shuffling the order each tick (with the seeded RNG) would fix it.
 */
export function step(world: World): void {
  const { config, rng } = world
  // Births are collected here and added after the loop: pushing into `organisms` while iterating
  // over it would make newborns act in the tick they were born (and is a classic source of bugs).
  const newborns: Organism[] = []

  for (const org of world.organisms) {
    // Resting after a split: stays where it is. Pays for living (no distance), ages, and that's all.
    // No RNG draw either: the rest is fully determined by the config.
    if (org.restTicks > 0) {
      org.restTicks--
      org.energy -= energyBurned(org.traits, 0, config.energy)
      org.age++
      continue
    }

    // Sense: the nearest pellet within vision, if any.
    const target = findNearestFood(world, org)

    // Steer: curve towards the target (limited turn rate), or wander if nothing is in sight.
    let distance = org.traits.speed
    if (target) {
      const dx = target.x - org.x
      const dy = target.y - org.y
      const bearing = Math.atan2(dy, dx)
      org.heading += clamp(angleDiff(bearing, org.heading), -config.maxTurn, config.maxTurn)
      // Slow down to turn (D40): the further the pellet still is off the new heading, the shorter the
      // stride (cosine: full ahead, nearly nothing beside or behind). Without this a fast organism's
      // turning circle (speed / maxTurn, up to 12 units) is wider than its reach (organismRadius), so a
      // pellet beside it could only be circled, never reached.
      const offCourse = Math.abs(angleDiff(bearing, org.heading))
      distance *= Math.max(MIN_TURNING_STRIDE, Math.cos(offCourse))
      // Don't overshoot: if the pellet is closer than a full stride, only cover the remaining distance.
      distance = Math.min(distance, Math.hypot(dx, dy))
    } else {
      // Wander: a small random turn, mostly tiny, occasionally sharp.
      org.heading += rng.gaussian(0, config.wanderTurn)
    }

    // Move.
    org.x += Math.cos(org.heading) * distance
    org.y += Math.sin(org.heading) * distance
    bounceOffWalls(org, config.width, config.height)

    // Eat the target if we reached it.
    if (target && Math.hypot(target.x - org.x, target.y - org.y) <= config.organismRadius) {
      org.energy += energyFromPellet(org.traits, config.energy)
      // Removing food is safe here: we are iterating `organisms`, not `food`.
      removeFood(world, target)
    }

    // Pay for this tick: living, seeing, and the distance actually moved.
    org.energy -= energyBurned(org.traits, distance, config.energy)
    org.age++

    // Reproduce once energy reaches this organism's (inherited) threshold, if it is an adult.
    // A young one keeps building energy and splits as soon as it comes of age.
    if (org.energy > 0 && org.energy >= org.traits.reproductionThreshold && isAdult(org, config)) {
      newborns.push(reproduce(world, org))
    }
  }

  // filter() keeps survivors in their original order: removal never reshuffles anyone.
  world.organisms = world.organisms.filter((org) => org.energy > 0 && org.age < config.maxAge)
  world.organisms.push(...newborns)

  growFood(world)

  world.tick++
  applyDueEvents(world)
}

/**
 * Apply every timeline event whose tick has come. Called after the tick counter advances, so that
 * at tick T, events scheduled for T are already in effect (and visible in a snapshot of tick T).
 */
function applyDueEvents(world: World): void {
  while (world.eventsApplied < world.timeline.length && world.timeline[world.eventsApplied].tick <= world.tick) {
    const event = world.timeline[world.eventsApplied]
    world.foodFactor = event.foodFactor
    world.eventLabel = event.label
    world.eventsApplied++
  }
}

/** Add this tick's new pellets (on average pelletsPerTick × the timeline's factor), never beyond maxFood. */
function growFood(world: World): void {
  const { config, rng } = world
  const count = stochasticRound(config.foodGrowth.pelletsPerTick * world.foodFactor, rng)
  for (let i = 0; i < count && world.food.length < config.maxFood; i++) newPellet(world)
}

/**
 * The food a world starts with, laid out the way it will keep growing: scattered, or already in patches.
 *
 * For 'spreading', the share of pellets that would start new patches (1 − spreadChance) is placed
 * first, anywhere; the rest then sprout from them. Simply growing from nothing would not do: big
 * patches catch more sprouts, so the first pellet's patch would take nearly all the starting food
 * (measured: 194 of 200 pellets in one patch).
 */
function plantStartingFood(world: World): void {
  const { initialFood, foodGrowth } = world.config
  if (foodGrowth.kind === 'spreading') {
    const seeds = Math.min(initialFood, Math.max(1, Math.round(initialFood * (1 - foodGrowth.spreadChance))))
    for (let i = 0; i < seeds; i++) addFood(world)
    for (let i = seeds; i < initialFood; i++) sproutFood(world, 1, foodGrowth.spreadRadius)
    return
  }
  for (let i = 0; i < initialFood; i++) newPellet(world)
}

/**
 * Place one new pellet where the growth kind says: anywhere ('uniform'), or mostly next to an
 * existing pellet ('spreading').
 */
function newPellet(world: World): void {
  const growth = world.config.foodGrowth
  switch (growth.kind) {
    case 'uniform':
      addFood(world)
      return
    case 'spreading':
      sproutFood(world, growth.spreadChance, growth.spreadRadius)
      return
    default: {
      // Exhaustiveness check: if a new kind is added to FoodGrowth but not handled above,
      // `growth` is not `never` here and TypeScript refuses to compile. (Checked on `growth` itself:
      // once every kind is handled, `growth.kind` would not compile, as `never` has no properties.)
      const unhandled: never = growth
      throw new Error(`Unknown food growth kind: ${(unhandled as { kind: string }).kind}`)
    }
  }
}

/**
 * Round a fractional amount to a whole number, randomly but fair on average:
 * 2.3 -> 2 (70% of the time) or 3 (30%). Always draws exactly one random number, so the RNG
 * is consumed identically every tick whatever the result.
 */
function stochasticRound(x: number, rng: Rng): number {
  const whole = Math.floor(x)
  return whole + (rng.chance(x - whole) ? 1 : 0)
}

/** The nearest pellet within the organism's vision radius, or null. Uses the grid: only nearby cells are checked. */
function findNearestFood(world: World, org: Organism): Food | null {
  return world.foodGrid.nearest(org.x, org.y, org.traits.vision)
}

/**
 * A pellet near a random existing one (with probability spreadChance), else anywhere.
 * The parent is picked uniformly among pellets, so a big patch sprouts more often than a small one:
 * patches feed on their own size, and food ends up in a few rich clumps rather than many crumbs.
 * With no food left at all, the next pellet necessarily lands anywhere.
 */
function sproutFood(world: World, spreadChance: number, spreadRadius: number): void {
  const { rng, config } = world
  if (world.food.length === 0 || !rng.chance(spreadChance)) {
    addFood(world)
    return
  }
  const parent = world.food[rng.int(0, world.food.length)]
  // sqrt: uniform over the disc's area, not bunched at its centre (as in dropFood).
  const distance = spreadRadius * Math.sqrt(rng.float())
  const angle = rng.range(0, 2 * Math.PI)
  // Just inside the far edges: food positions are always < width and < height.
  const x = clamp(parent.x + Math.cos(angle) * distance, 0, config.width - 1e-6)
  const y = clamp(parent.y + Math.sin(angle) * distance, 0, config.height - 1e-6)
  placeFood(world, x, y)
}

/** Create a pellet at a random place. */
function addFood(world: World): void {
  // Two separate statements: argument evaluation order would be fine too, but this makes the
  // order of RNG draws (x first, then y) explicit, and that order is part of determinism.
  const x = world.rng.range(0, world.config.width)
  const y = world.rng.range(0, world.config.height)
  placeFood(world, x, y)
}

/** One hand-dropped cluster: 2 to 4 pellets, within this distance of the click (world units). */
export const FOOD_DROP_MIN = 2
export const FOOD_DROP_MAX = 4
export const FOOD_DROP_SPREAD = 9
/** The least distance between two pellets of a cluster: about two pellets' widths, so they never merge. */
export const FOOD_DROP_GAP = 4

/**
 * A few pellets scattered around (x, y): the user feeding the dish by hand (the feed tool).
 *
 * Each cluster is drawn afresh: how many pellets (2 to 4) and where each lands (anywhere within
 * FOOD_DROP_SPREAD of the point, at least FOOD_DROP_GAP from the others), so no two clusters have the
 * same shape. The draws come from the world's RNG, so a drop is part of the run like anything else:
 * the same drops at the same ticks give the same run.
 * Hand-dropped food ignores maxFood: the cap limits what grows on its own, not what the user adds.
 * Pellets are kept inside the world.
 */
export function dropFood(world: World, x: number, y: number): Food[] {
  const { width, height } = world.config
  const rng = world.rng
  const count = rng.int(FOOD_DROP_MIN, FOOD_DROP_MAX + 1)
  const dropped: Food[] = []
  for (let i = 0; i < count; i++) {
    // A few tries for a spot far enough from the others; keep the last one if none was (very rare).
    let px = x
    let py = y
    for (let attempt = 0; attempt < 12; attempt++) {
      // sqrt: uniform over the disc's area, not bunched at its centre.
      const distance = FOOD_DROP_SPREAD * Math.sqrt(rng.float())
      const angle = rng.range(0, 2 * Math.PI)
      // Just inside the far edges: food positions are always < width and < height.
      px = clamp(x + Math.cos(angle) * distance, 0, width - 1e-6)
      py = clamp(y + Math.sin(angle) * distance, 0, height - 1e-6)
      if (dropped.every((f) => Math.hypot(f.x - px, f.y - py) >= FOOD_DROP_GAP)) break
    }
    dropped.push(placeFood(world, px, py))
  }
  return dropped
}

/**
 * Put a pellet at an exact position. With removeFood, the ONLY way food changes, so the array and
 * the grid always stay in sync. Public for tests and for dropFood.
 */
export function placeFood(world: World, x: number, y: number): Food {
  const food: Food = { id: world.nextId++, x, y }
  world.food.push(food)
  world.foodGrid.insert(food)
  return food
}

function removeFood(world: World, food: Food): void {
  world.food.splice(world.food.indexOf(food), 1)
  world.foodGrid.remove(food)
}

/**
 * A member of the initial population: random genes, random place.
 * Ages are staggered (0 to maxAge/2): if everyone started at 0, the whole founding population
 * would die of old age on the same tick, an artefact of the setup rather than of evolution.
 */
function spawnInitialOrganism(world: World): Organism {
  const { rng, config } = world
  const genes = randomGenes(rng)
  return {
    id: world.nextId++,
    x: rng.range(0, config.width),
    y: rng.range(0, config.height),
    heading: rng.range(0, 2 * Math.PI),
    energy: config.initialEnergy,
    age: rng.int(0, Math.floor(config.maxAge / 2)),
    restTicks: 0,
    lastSplitTick: -1,
    generation: 0,
    parentId: null,
    genes,
    traits: express(genes),
  }
}

/**
 * Split a parent in two. The parent pays the fixed reproduction cost, then what is left is shared
 * equally: half stays with the parent, half goes to the child. The child inherits mutated genes and
 * starts right next to its parent.
 */
function reproduce(world: World, parent: Organism): Organism {
  const { rng, config } = world
  parent.energy = (parent.energy - config.reproductionCost) / 2
  parent.restTicks = config.breedingRest
  parent.lastSplitTick = world.tick

  const genes: Genes = mutate(parent.genes, rng, config.mutation)
  const angle = rng.range(0, 2 * Math.PI)
  const gap = 2 * config.organismRadius
  return {
    id: world.nextId++,
    x: clamp(parent.x + Math.cos(angle) * gap, 0, config.width),
    y: clamp(parent.y + Math.sin(angle) * gap, 0, config.height),
    heading: angle, // moving away from its parent
    energy: parent.energy,
    age: 0,
    restTicks: 0, // the child leaves at once; only the parent rests
    lastSplitTick: -1,
    generation: parent.generation + 1,
    parentId: parent.id,
    genes,
    traits: express(genes),
  }
}

/** Old enough to split (config.maturity, a share of the lifespan). */
export function isAdult(org: Organism, config: SimConfig): boolean {
  return org.age >= config.maturity * config.maxAge
}

/**
 * Keep an organism inside the world by reflecting it off the edges, like a ball:
 * the position is mirrored back inside and the heading flips on the axis it hit.
 */
function bounceOffWalls(org: Organism, width: number, height: number): void {
  if (org.x < 0) {
    org.x = -org.x
    org.heading = Math.PI - org.heading
  } else if (org.x > width) {
    org.x = 2 * width - org.x
    org.heading = Math.PI - org.heading
  }
  if (org.y < 0) {
    org.y = -org.y
    org.heading = -org.heading
  } else if (org.y > height) {
    org.y = 2 * height - org.y
    org.heading = -org.heading
  }
}
