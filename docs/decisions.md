# Design decisions

A running log of the choices that shape Tiny Life, and why we made them.
Each entry is short: the context, the decision, and what it costs or enables.
When a decision is revisited, add a new entry that supersedes the old one rather than editing history.

---

## D1 — Vite + React, not Next.js

**Context.** Tiny Life runs entirely in the browser: no backend, no routing, no server rendering.

**Decision.** Use Vite with React and TypeScript.

**Consequences.**
+ Minimal framework surface; nothing to learn that the app doesn't use.
+ Web Workers work out of the box (`new Worker(new URL('./x.ts', import.meta.url), { type: 'module' })`).
+ Output is static files, deployable anywhere (GitHub Pages, Netlify, …).
− No built-in routing or SSR. If ever needed, add a router; SSR is not a goal.

## D2 — The simulation is separate from its presentation

**Context.** We want determinism, a Worker-hosted engine, headless tests, and future extensions
(predators, neural brains, lineages) without rewriting the UI each time.

**Decision.** Three layers with a one-way dependency rule:

```
ui/  ──►  render/  ──►  sim/
React     Canvas 2D     pure TypeScript engine
```

`sim/` depends on nothing in the app. ESLint enforces this (`eslint.config.js`).

**Consequences.**
+ The engine runs unchanged in a Worker, in tests, or in Node.
+ Rendering and UI can be rewritten freely.
− Data must cross the boundary as snapshots/messages instead of shared objects.

## D3 — The engine is deterministic

**Context.** Evolution is chaotic: tiny differences compound. Without determinism, bugs are not
reproducible and experiments cannot be compared.

**Decision.**
- All randomness comes from a **seeded PRNG** owned by the world; `Math.random()` is banned in `sim/`.
- Time advances in **fixed ticks**; wall-clock time (`Date.now()`, `performance.now()`) is banned in `sim/`.
  Simulation speed changes how many ticks we run per frame, never the size of a tick.
- Entities are updated in a **stable order**.

**Consequences.**
+ Same seed + same settings ⇒ identical run. Bugs can be replayed; scenarios can be shared as a seed.
+ Tests can assert exact outcomes.
− Discipline required: e.g. iterating a `Set` built in a non-deterministic order would silently break it.

## D4 — Plain objects inside the engine, typed arrays at the boundary

**Context.** Objects (`organism.energy`) are readable; typed arrays (`energy[i]`) are fast and cheap to
transfer between threads.

**Decision.** Start with plain objects in `sim/` for readability. When the engine moves into a Worker
(step 4), serialize a compact typed-array snapshot for rendering.

**Consequences.**
+ The engine stays easy to read and debug while we learn it.
− May need revisiting if profiling shows the engine itself is the bottleneck at large populations.

**Implemented (step 4.1).** `src/sim/snapshot.ts`: `takeSnapshot(world)` flattens organisms into one
`Float64Array` (one row of `ORG.stride` numbers per organism; `ORG` names the columns) and food into
one `Float32Array` of x, y pairs. The renderer reads only snapshots, never the `World`.
- Float64 for organisms because ids grow all run long and Float32 stores integers exactly only up to
  2^24; Float32 for food, which only needs screen positions.
- A snapshot shares no memory with the world and does not touch its RNG, so taking one cannot change
  the simulation (tested).
- Cost at 64× (~3,100 organisms, ~2,400 pellets): 0.07 ms and 268 KB, against ~1 ms per tick; and it
  is taken once per frame, not once per tick.

## D5 — ESLint (not Oxlint), Vitest for tests

**Decision.** ESLint, because it enforces D2 and D3 through per-folder rules and has the broadest
documentation. Vitest, because it reuses Vite's config and needs no setup.

**Consequences.**
− ESLint is slower than Oxlint; irrelevant at our codebase size. Switching later is a config-only change.

## D6 — RNG: sfc32 seeded by splitmix32; determinism is per JavaScript engine

**Context.** `Math.random()` cannot be seeded or saved. The common one-liner (mulberry32) has a
32-bit state: its sequence repeats after ~4 billion draws, which a busy simulation reaches in hours.

**Decision.** `src/sim/rng.ts` implements sfc32 (128-bit state), seeded via splitmix32, with
`getState()` / `Rng.fromState()` so a world's randomness can be saved and resumed exactly.
A test pins the first outputs for seed 42 so the algorithm cannot change silently.

**Consequences.**
+ Long, high-quality streams; exact save/replay.
− `Math.log`, `Math.cos`, `Math.sin`… are not required by the JS spec to return bit-identical results
  across engines (V8, SpiderMonkey, JavaScriptCore). So a run is reproducible on the same browser
  engine, but may diverge after many ticks across browsers. Accepted: cross-browser bit-exactness
  would mean avoiding all transcendental functions, a cost not worth paying now.

## D7 — Genes are normalized to [0, 1]; traits are expressed from them

**Context.** Traits have very different scales (speed ~0.5–3, reproduction threshold ~40–200), and
mutations must never push a value out of its valid range.

**Decision.** Separate genotype from phenotype (`src/sim/genome.ts`):
- **Genes** are numbers in [0, 1]. They are what is inherited and mutated.
- **Traits** are computed by `express()`, mapping each gene linearly onto its `[min, max]` from `GENE_DEFS`.
- Mutation adds a Gaussian amount (mostly small, occasionally large), then bounds the gene:
  **reflect** for ordinary genes (no pile-up at the limits, unlike clamping), **wrap** for circular ones (hue).
- A neutral `hue` gene has no fitness effect: it drifts, so related organisms share similar colours.

**Consequences.**
+ One mutation size is meaningful for every gene; ranges are tuned without touching the genetics.
+ Genomes are uniform data (easy to compare, pack into typed arrays, or feed a neural network later).
+ Visible lineages for free via hue.
− Linear mapping only, for now; a non-linear mapping (e.g. logarithmic) can be added per gene if needed.

## D8 — The engine mutates the world in place; the outside only sees snapshots

**Context.** A pure `step(world) => newWorld` is easy to reason about, but copying thousands of
organisms on every tick (and many ticks per frame) wastes memory and time.

**Decision.** `step(world)` mutates the world in place. Code outside `src/sim` never holds the live
world: it receives snapshots (from step 4, across the Worker boundary). Inside `step`, the order of
operations is fixed and documented: organisms update in array order, then the dead are removed
with `filter` (which preserves order).

**Consequences.**
+ Fast, allocation-light ticks.
+ Immutability where it matters: render and UI cannot corrupt the simulation.
− Inside the engine, care is needed: e.g. never remove from an array while iterating over it.

## D9 — Energy model: trade-offs instead of free traits

**Context.** A trait with benefits and no cost evolves to its maximum and stops being interesting.

**Decision.** (`src/sim/energy.ts`, coefficients in `SimConfig.energy`)
```
burn per tick = metabolism × (basal + moveCost × distance^speedExponent + visionCost × vision^visionExponent)
gain per meal = pelletEnergy × √metabolism
```
- Speed and vision costs start **linear** (exponents = 1), each with its own exponent to experiment with.
  Prediction to verify once organisms eat: with linear costs, speed and vision may still drift to their maximum
  (linear movement cost makes cost-per-distance identical at every speed; seen area grows with radius²).
- Metabolism multiplies **all** costs but its benefit grows only with **√**: the best metabolism then
  depends on food availability (high in abundance, low in famine) instead of always being an extreme.

**Consequences.**
+ Famine and abundance scenarios should evolve visibly different populations.
+ Changing the shape of a cost is a config change, not a code change.

## D10 — Fixed-timestep clock; React mounts the canvas, plain code draws it

**Context.** `requestAnimationFrame` fires at the display's refresh rate (60 Hz, 120 Hz on recent Macs…).
Driving the simulation one tick per frame would make its speed depend on the screen. Separately,
routing 60+ frames per second through React state would re-render components for nothing.

**Decision.**
- `src/ui/clock.ts` accumulates real elapsed time and converts it into whole ticks at a target rate
  (`ticksPerSecond`, the future speed control), with a per-frame cap that drops the backlog after stalls
  (hidden tab, slow device) instead of freezing to catch up.
- React only creates the `<canvas>` and starts/stops the loop in a `useEffect` (with a cleanup, which
  StrictMode checks by mounting twice in development). Each frame is plain TypeScript calling `drawWorld`.
- The renderer draws in world units through a single canvas transform (world → CSS px → device px,
  including `devicePixelRatio` for sharp Retina output).

**Consequences.**
+ Same simulation speed on any display; determinism untouched (the engine still only sees whole ticks).
+ No React overhead per frame.
− Anything React shows about the live simulation (stats, inspector) must be pulled at a low rate,
  not pushed every frame. To be designed in step 5.

## D11 — Food grows at a constant income; growth kinds are a discriminated union

**Context.** Without regrowth, organisms clear the world in seconds and eating only delays extinction.
Several growth models are interesting (uniform, spreading patches, fertile regions); we start with one.

**Decision.**
- `uniform` growth: on average `pelletsPerTick` new pellets per tick, placed anywhere, capped at `maxFood`.
  Fractional rates use stochastic rounding (0.4 -> 0 or 1, averaging 0.4), which always draws exactly one
  random number per tick so the RNG stays in step.
- Constant income rather than "refill the gaps": the world's energy budget is explicit,
  `pelletsPerTick × pelletEnergy` per tick, which roughly sets the carrying capacity.
  Scenarios (famine, abundance) are then just different rates.
- `SimConfig.foodGrowth` is a discriminated union on `kind`. `growFood` switches on it, ending with a
  `never` check, so adding a kind without handling it is a compile error (verified).
- Food grows at the end of a tick, after organisms act and the dead are removed.

**Consequences.**
+ Spreading (b) and regions (c) can be added as new kinds without touching existing behaviour.
+ Carrying capacity is easy to reason about and to tune.

## D12 — Reproduction by fission with a fixed cost; a maximum age

**Decision.** (`reproduce()` in `src/sim/world.ts`)
- When an organism's energy reaches its inherited `reproductionThreshold`, it pays a **fixed**
  `reproductionCost`, then the rest is **split in half** with its child (cell division).
  Fixed, not proportional, so it weighs more on low thresholds (10 of 40 = 25%) than high ones
  (10 of 200 = 5%): breeding early buys more offspring at a higher waste per birth.
- The child: mutated genes (`config.mutation`), traits expressed from its own genes, placed next to
  its parent, `generation + 1`, `parentId` recorded (basis for lineage views later).
- Newborns are collected during the tick and appended after the dead are removed: they never
  act in the tick they are born, and `organisms` is never modified while being iterated (D8).
- Organisms die at `maxAge` ticks. Founders get staggered ages (0 to maxAge/2) to avoid a
  synchronised die-off that would be an artefact of the setup.

**First observation (seed 1, default config, 30,000 ticks headless).** Population stable at 60–75.
Average speed rose from 1.9 to 2.9 (max 3), confirming D9's prediction for linear movement cost.
Food stays scarce (~10–20 pellets), and metabolism fell from 1.33 to 0.54 (min 0.5), consistent with
the √metabolism trade-off favouring low metabolism under scarcity. Reproduction threshold fell
from 116 to ~65: breeding early pays here.

**Experiment: `speedExponent` 2 (quadratic movement cost), same seed and run length.** Speed no longer
maxes out: it settles around 1.8–1.9, an intermediate optimum, as D9 predicted for a cost per distance
that grows with speed. Organisms also breed later (threshold ~160 instead of ~65) and generations turn
over more slowly (39 instead of 76 in 30,000 ticks). Adopted as the default.

## D13 — A uniform spatial grid for food, sized by measurement

**Context.** Measured with `npm run bench` (every size setting scaled by k at constant density;
`speedExponent` 2): each 4× growth of the world cost 9×, 11×, then 16× more time per tick, which is
quadratic. Each organism scanned every pellet. At 64× (~3,700 organisms), a tick took 20 ms, and
the nearest-food scan was 71% of it (45% at 16×).

**Decision.**
- `src/sim/spatialGrid.ts`: a generic uniform grid. Items are inserted once and removed once (food never
  moves). `nearest(x, y, r)` only visits the cells overlapping the search square.
- `World.foodGrid` is derived data, an index over `food`. Food changes **only** through `placeFood`
  (random `addFood` uses it) and `removeFood`, which update both, so they cannot drift apart.
- Cell size 80, chosen by benchmarking 10 / 20 / 40 / 80 / 160 (64×: 11.3 / 2.4 / 1.2 / 1.0 / 1.0 ms).
  About the size of a typical vision radius.
- Proof that results did not change: a test compares grid and brute force on 2,000 random queries,
  and a fingerprint (hash of the full world state after 3,000 ticks, seeds 1–3) is identical
  before and after.

**Consequences.**
+ Scaling is linear (≈4.3× per 4×). 64×: 20 ms → 1.0 ms per tick (20× faster).
+ The grid is reusable for future spatial queries (predators, collisions).
− Snapshots and saved worlds must exclude the grid and rebuild it.
− Exact distance ties may resolve differently from the old array scan (both deterministic); none
  occurred in the fingerprint runs.

## D14 — The engine runs in a Web Worker; the page pulls snapshots

**Context.** On the main thread, every tick competes with drawing and with React. At large populations
a slow tick makes the whole page stutter. A Worker is a separate thread with no shared variables:
the threads talk only through `postMessage`, which copies data, or *transfers* ArrayBuffers.

**Decision.** A new layer, `src/worker/` (`ui → worker → sim`, enforced by ESLint):
- `protocol.ts` lists every message as discriminated unions (`ToWorker`, `FromWorker`).
- `host.ts` (`SimulationHost`) owns the world, the fixed-step clock (moved here from `ui/`) and the
  restart after extinction. It knows nothing about Workers, so it is tested in Node.
- The worker file is thin glue around the host (step 4.3).
- **Pull, one in flight:** the page sends `requestSnapshot` and asks again only after the reply has
  arrived. The worker ticks on its own timer, independently of the frame rate.
- Snapshot buffers are transferred, not copied; snapshot arrays are typed `Float64Array<ArrayBuffer>`
  so TypeScript rejects a `SharedArrayBuffer`, which cannot be transferred.

**Consequences.**
+ A slow tick no longer delays drawing; a slow page never makes snapshots pile up.
+ Simulation speed is independent of the frame rate, which the speed control (step 5) will rely on.
+ The host is deterministic given its inputs: same ticks as stepping the world directly (tested).
− What is drawn can be up to one snapshot behind the simulation (about one frame).
− Every new feature that crosses the boundary needs a message type, on purpose: it is the API.

**Implemented (step 4.3).** `simulation.worker.ts` wires the host to `postMessage` and a 5 ms timer;
`SimulationCanvas` only sends messages and draws. The engine is bundled only into the worker
(`dist/assets/simulation.worker-*.js`, ~7 KB). Check: blocking the main thread for 3 s froze the
picture, but the tick counter jumped from 499 to 696 afterwards, so the simulation kept running.

## D15 — UI controls: one client object, event handlers send commands

**Context.** Step 5 adds controls (pause, step, speed, reset). Both the canvas and the controls must
talk to the same worker, and React state must stay consistent with what the worker is doing.

**Decision.**
- `ui/simulationClient.ts` (`SimulationClient`) wraps the Worker: `send()`, `requestSnapshot()` (one
  in flight), `latest`. `App` creates it once (`useState(() => new SimulationClient())`); an effect
  calls `start()` / `stop()`, so StrictMode's double mount never leaks a worker.
- Each control's event handler both updates React state and sends the message; no effect watches
  state to send messages. The worker is the source of truth for the simulation, React only for what
  the buttons show.
- Pause is separate from speed (`setSpeed` must be > 0). While paused the host still reads the clock
  and discards the ticks, so resuming doesn't trigger a catch-up burst. The per-call tick cap grows
  with speed (≈1/6 s of ticks), so 8× isn't throttled.
- The UI shows speed as one slider whose first notch is 0 (paused): 0, ½×, 1×, 2×, 4×, 8×, 16×. It is
  only a presentation: notch 0 sends `setPaused(true)`, any other notch `setSpeed` + `setPaused(false)`.
  Step pauses first. Space toggles between 0 and the last non-zero notch.
- Mouse clicks don't focus the buttons (`mousedown` → `preventDefault`), otherwise Space would press
  the last clicked button (Step, or Reset!) instead of pausing. Tab-focused buttons behave normally.
- `World.seed` is shown in the HUD; reset picks a random seed in the UI (allowed: not the engine).
- Shared constants of the protocol (`TICKS_PER_SECOND`) live in `protocol.ts`, not `host.ts`, so the
  page depends on the contract, not on the worker's implementation.

**Consequences.**
+ Adding a control = one message type + one `case` in the host + one handler; TypeScript's `never`
  check flags a message the host forgot.
− If the worker restarts (StrictMode in dev), its pause/speed reset while the buttons keep their
  state. Harmless at mount; to fix if `start()` is ever called at another time.

## D16 — Environment sliders send the whole config; some settings wait for a reset

**Context.** Step 5.2 lets the user change the environment while the simulation runs. Config fields
are not all alike: most are read every tick, a few only when a world is created
(`initialPopulation`, `initialFood`, `initialEnergy`), and the size is baked into the world
(the food grid, every position).

**Decision.**
- One message, `setConfig { config }`, carrying the whole config (a few hundred bytes). No partial
  "patch" messages, so no merge logic for nested objects (`energy`, `mutation`, `foodGrowth`).
- `setConfig(world, config)` in `sim/world.ts` swaps `world.config` between ticks and throws if the
  size changes. Creation-only fields are accepted and simply wait: Reset (and the automatic restart
  after an extinction) creates the next world from the latest config. The panel labels them
  "Applied on Reset".
- The config lives in `App` state (the panel and Reset both need it); the slider's handler updates
  the state and sends the message (D15).
- `EnvironmentPanel` is driven by a table: each slider is `{ get, set, min, max, step, format }`, with
  `set` returning a new config (never mutating), so adding a slider is one entry.

**Consequences.**
+ Live experiments: raising food growth took a population from 49 to 214 in about 4 seconds.
+ A Population of 1 on Reset grows a single-colour population: one founder's lineage, visible
  through the neutral hue gene (D7).
− A run with live changes is no longer reproducible from seed and config alone. Recording each
  change with its tick would fix that (a replay log), if we ever need it. (Planned: D32.)

## D17 — Inspecting an organism: picked on the page, followed by the worker

**Context.** Step 5.3: click an organism to see its genes, traits, energy, age and family, live.
It moves, it can die while being watched, and a reset starts a world whose ids restart at 1.

**Decision.**
- **Picking happens on the page** (`render/picking.ts`): the click is converted back to world
  units (the inverse of the renderer's transform) and matched against the latest snapshot, which
  is the picture on screen. No round trip to the worker.
- **Moving targets:** selection happens on `pointerdown` (when the user aims), not `click` (on
  release, ~100 ms later), and reaches 20 CSS pixels: at 1× an evolved organism covers ~90 px/s, and
  a first version with `click` and ~10 px was very hard to use. A wide reach is safe because the
  closest organism always wins.
- **The worker follows the selection by id**: `select { id }` once, then every snapshot reply carries
  `selection: { id, alive, details }`. No separate request/response to pair up, and the details are
  always as fresh as the picture. Details (`sim/inspect.ts`) are a small plain object, not a typed
  array: one organism, read by people.
- **Death:** when the id disappears, the host keeps the last details and sets `alive: false`.
- **New worlds:** every new world (reset or restart after extinction) goes through one host method
  that also clears the selection, because ids restart at 1: the same id would be a stranger.
- **The inspector refreshes at 10 Hz** (copying `client.selection` into React state on a timer),
  not at 60 fps: enough for text, and React re-renders only when asked.
- The canvas draws a ring and a dashed vision circle around the selected organism.

**Consequences.**
+ Following a parent link walks a lineage backwards while its members are alive.
+ Observed: a starving generation-0 founder (speed 0.57, vision 15) next to a generation-9
  descendant (speed 1.68, vision 67). Selection, visible organism by organism.
− Details for a dead parent aren't available: the worker only knows living organisms. A lineage
  record (who descended from whom, with their genes) would be needed for a family tree.

## D18 — Scenarios: a config plus a timeline the engine plays; events own their own state

**Context.** Step 5.4: named starting points (Balanced, Abundance, Scarcity) and scripted ones
(Famine at tick 3000–5000, alternating Seasons). Scripted events must hit exact ticks, or a
scenario run couldn't be reproduced; and they must not fight the user's sliders over the config.

**Decision.**
- A scenario (`sim/scenarios.ts`) is a name, a description and a `SimConfig`. The config gains
  `timeline: TimelineEvent[]` (`{ tick, label, foodFactor }`), read only at world creation, like
  `initialPopulation`. Seed + config therefore reproduce a scenario run exactly.
- **The engine plays the timeline**: `applyDueEvents` runs after the tick counter advances (and at
  creation, for tick 0), so at tick T the events for T are in effect and visible in its snapshot.
- **Events don't edit the config.** They set the world's own `foodFactor`, which multiplies food
  growth. The config has one writer (the user, through sliders); the timeline has its own state.
  So nothing has to be synced back to the page, a slider move can't be overwritten by the next
  event, and a restart after extinction replays the timeline from the start. The HUD shows the
  current event (`Famine (food ×0.2)`).
- Choosing a scenario starts a new world from its config. "Scenario defaults" puts the sliders back
  to the scenario's values, and highlights compare against them.

**Tuning, measured** (10 seeds, 15,000 ticks, `scratchpad` script):

| Scenario | Extinct | Lowest population after tick 500 |
|---|---|---|
| Balanced | 0/10 | 33 |
| Abundance | 0/10 | 135 (average 221) |
| Scarcity | 0/10 | 11 |
| Famine, ×0.05 (first try) | **6/10** | 0 |
| Famine, ×0.2 (adopted) | 0/10 | 2 (median ≈ 5) |
| Seasons ×2 / ×0.2 (first try) | 0/10 | 1 |
| Seasons ×2 / ×0.3 (adopted) | 0/10 | 6 (median ≈ 11) |

**Consequences.**
+ Experiments are reproducible again, and the user's live changes still work alongside events.
− Events can only scale food growth. Other kinds of events (changing mutation, moving food) would
  each need their own world state, on the same principle: never a second writer to the config.

## D19 — Stats history: measured in the engine, kept by the worker, in fixed memory

**Context.** Step 6: charts of population and of evolving traits over a whole run. A run can last
hours at 16× (≈ 3.5 million ticks per hour), and seed + config must keep reproducing it.

**Decision.**
- **Where it's measured: in the engine.** `sim/stats.ts` turns a world into one row of numbers
  (`STAT` offsets, like a snapshot): population, food, the timeline's food factor, mean generation,
  and the mean and standard deviation of each tracked trait (hue excluded: neutral, and an angle).
  Pure and deterministic, so scripts with no UI measure the same thing the charts show.
- **Where it's kept: in the worker**, not rebuilt on the page from snapshots. The worker sees every
  tick; the page only sees the snapshots it happens to draw (every 16th tick at 16×, irregularly).
  Sampling by tick (every 10 ticks) makes the history independent of speed and frame rate.
- **Fixed memory: buckets that double.** `sim/history.ts` keeps at most 512 rows (≈ 57 KB). Each row
  is the *average* of a bucket of samples (min and max for the population); when full, rows merge
  in pairs and buckets double. The history always covers the whole run, in 256–512 rows.
  Averaging rather than dropping every other sample avoids **aliasing**: a rhythm faster than the
  gap between kept samples (Seasons) would otherwise show up as a false, slower one.
- **Transport: pulled, like snapshots.** `requestHistory` → `{ type: 'history' }`, rows transferred.
  Only the charts ask, a few times a second; the snapshot message stays as small as before.
- A new world (reset, scenario, restart after extinction) starts a new history.

**Rejected.** Appending new rows to the page each frame: the page would have to mirror the merges
exactly. Sending the history to the page in full is cheaper to reason about, and at 57 KB, cheap.

**First reading** (Famine and Balanced, seed 1, 15,000 ticks; identical until tick 3000):

| at tick 15,000 | Balanced | Famine (survived a drop to 6) |
|---|---|---|
| Reproduction threshold | 153 ± 21 | 175 ± 6 |
| Metabolism | 0.63 ± 0.12 | 0.54 ± 0.05 |
| Speed | 1.85 ± 0.28 | 1.60 ± 0.06 |
| Mean generation | 12.3 | 9.5 |

The famine is a **bottleneck**: the few survivors were thrifty (high threshold, low metabolism),
and the spread of every trait collapsed. Their descendants inherit that narrow range ten thousand
ticks later.

## D20 — Charts: drawn by hand on a canvas, fed by the history, read by hover and keyboard

**Context.** Step 6.2: a population chart under the dish, updated while the simulation runs,
showing when timeline events happened.

**Decision.**
- **No charting library.** One kind of chart (lines over time), in the dish's visual style,
  redrawn 4 times a second: ~200 lines of canvas code (`render/chart.ts`) we fully understand,
  and that bend easily (event bands). Revisit if we need many chart kinds.
- **Three layers, as for the dish.** `render/chart.ts` is generic (series of numbers, bands);
  `render/historyCharts.ts` decides which history columns become which lines; `ui/TimeChart.tsx`
  owns the canvas, legend and hover; `ui/StatsPanel.tsx` pulls the history every 250 ms.
  Unlike the dish, a chart changes rarely, so plain React state + an effect redraw is enough.
- **What's drawn.** Organisms as a line with a faint min–max wash (the range within each history
  row); food as a line. One y axis: both are counts. Timeline events become shaded **bands**,
  cool for scarcity (×< 1), warm for plenty (×> 1), labelled; a return to ×1 isn't shaded.
  Only events that have happened appear.
- **Colours were validated, not eyeballed**: organisms `#9887ef`, food `#2fb07c` (a darker step of
  the pellets' green), against the dish surface `#111821`: readable lightness for a dark background,
  ΔE ≥ 17 even under colour-blindness simulation. Text always uses text colours; series are keyed by
  a short line in the legend and readout.
- **Hover.** A crosshair snaps to the nearest row and a readout lists every series there (values
  first). The mouse remembers a *pixel* (the crosshair stays under a still pointer while the axis
  rescales); the keyboard (focus, ←/→, Home/End) remembers a *tick* (it stays on the chosen moment
  while rows merge).

**Not yet.** A table view of the values (for screen readers and exact reading); a CSV export would
cover both.

**6.3 — Trait charts: small multiples on fixed axes.**
- Traits have different units (speed ≈ 2, vision ≈ 80), so they can't share a y axis (two scales
  on one chart mislead). Instead: **small multiples**, one chart per tracked trait, side by side,
  sharing the time axis and the event bands. Each shows the mean of the living (line) and ±1
  standard deviation (wash).
- **Fixed y axes: the trait's whole genetic range** (`GENE_DEFS` min–max). The axis never jumps as
  data arrives, and a chart reads as "where the population sits among everything genes allow".
- The charts share the strip with the population chart, as tabs, so the dish keeps its size and
  switching never changes the layout's height.
- `ChartData` gained `yRange` (fixed axis) and per-series `format` (speed needs decimals); series
  are clipped to the plot, so a ±sd wash can't spill past a fixed axis.

**What the charts showed, then measured** (10 seeds, 15,000 ticks, Balanced vs Famine):

| | Balanced | Famine |
|---|---|---|
| Speed, median of the 10 means | 2.04 | 2.09 |
| Speed spread (sd), median | 0.27 | **0.15** |

In the browser one famine world ended near maximum speed and another (seed 1) slow, so the
famine doesn't push speed in one direction. What it does, consistently, is **narrow** the
population, because a handful of survivors found everyone who comes after. *Which* traits those
survivors happened to have is largely chance: **genetic drift** rather than selection. Telling the
two apart takes many seeds, which is what headless runs are for.

## D21 — One climate colour language, from one number

**Context.** Step 7.1. Famine and winter were only words in the HUD; the chart bands had their own
colours. The same condition should look the same everywhere.

**Decision.**
- `render/climate.ts` is the single source. The **climate** is one number in [-1, 1], from the
  food factor on a **log scale** (`log2(factor) / 2`, clamped): ×½ and ×2 are equally strong
  (−0.5 / +0.5), ×¼ and ×4 are the extremes. Negative = **scarce, cool blue**; positive = **plenty,
  warm amber**; the strength scales the effect, so a mild summer is subtler than a famine.
- Used by: the dish (centre tinted 8% at full strength, so organisms remain the most visible thing;
  rim 55%), the HUD (a dot in the tone before the event: text stays in the text colour), the chart
  bands (opacity grows with strength), and the scenario's timeline list (a dot per event).
- **The dish eases** between moods (exponential approach, ~0.4 s time constant, frame-rate
  independent) instead of flipping on the event's tick. Presentation only: the easing runs on the
  page, in real time, and never reaches the simulation, whose food factor changes at an exact tick.
- `drawWorld` now takes an options object (`selectedId`, `climate`) rather than more positional
  arguments.

## D22 — Smooth motion: snapshots are played back slightly in the past, blended

**Context.** Step 7.2. Ticks don't line up with screen frames: at ½× organisms moved on every other
frame (0, 0.5, 0, 0.5… units), and at 1× the worker's timer drifting against the frames gave 0 or 2
ticks per frame. Motion stuttered.

**Decision** (`render/interpolation.ts`, the technique networked games use):
- The page keeps a few recent snapshots and its own continuous **playback tick**, advancing at the
  simulation's speed but ~1 tick + 25 ms behind the newest snapshot. Each frame it draws the world
  between the two snapshots around the playback tick. Measured in the browser at ½×: 0.26 units on
  every one of 90 frames, never still.
- **Matching organisms by id in one pass.** Snapshot rows are in ascending id order (survivors keep
  their order, newborns get the next ids and go last), now a tested guarantee of the engine. Blending
  walks both snapshots at once: positions interpolated, headings the short way round, newborns shown
  where they are, the dead dropped. Food comes from the older snapshot, so a pellet stays until its
  eater reaches it.
- **Drift correction with a dead zone.** The "newest minus delay" target jumps whenever a snapshot
  arrives; steering at every jump added a 4% wobble. Inside a dead zone (40% of the delay) playback
  simply runs at speed; only drift beyond it is corrected, gently. Big gaps (tab in the background)
  are closed at once. Paused: the newest snapshot is shown exactly, so Step shows each tick.
- **The speed comes from the worker**: each snapshot reply carries `run: { ticksPerSecond, paused }`,
  rather than the page guessing the speed from arrival times.
- **Picking uses what's on screen** (the blended snapshot), not the newest one: the user aims at
  what they see.

**Cost.** What you see is always ~25–40 ms behind the simulation. Invisible in practice; and nothing
in the simulation changes: like the climate's easing, it's presentation only.

## D23 — The dish clips its contents; organisms get faces that show their state

**Context.** Step 7.3, from use: tails and vision circles were drawn past the dish's edge; and
organisms (a disc, a tail, a dark nucleus) were functional but not endearing.

**Decision.**
- **Clipping.** The dish's rounded outline is one path (`dishPath`) used three times: fill, then
  `clip()` for food, organisms and the selection, then the rim stroked last, on top. Things slide
  under the rim instead of stopping at an invisible line.
- **Drawn bigger than physical** (×1.35). At the physical radius an organism is ~3 screen pixels:
  too small for a face. The simulation still uses the physical radius for eating and everything
  else; visually, a pellet now disappears inside the body.
- **A face that carries information**, not decoration: eyes look where it's heading (replacing the
  nucleus), **sleepy half-closed eyes** when starving (energy < 20% of its threshold), **rosy cheeks**
  when it's close to dividing (> 70%). The body still fades as it starves.
- **Small life signs**, in real time, each organism on its own rhythm (a phase from its id, spread by
  the golden ratio): blinks every 3–5 s, a gentle breathing squash, a tail whose wave beats faster
  and is longer on faster organisms. Presentation only, like the climate's easing (`time` option).
- **Level of detail**: below 3 px of radius on screen, no face: it would only be noise.

**Known limit.** Cheeks barely show on pink organisms (pink on pink).

## D24 — Phones: a full-screen dish, everything else in a menu

**Context.** Step 8.1. On a phone (~390 px wide) the two-column layout doesn't fit, Space doesn't
exist, and the dish deserves the whole screen. No zoom, by choice.

**Decision.**
- **Same components, two layouts**, switched in `App` by `useMediaQuery('(max-width: 800px), (max-height: 500px)')` (short: a phone held sideways)
  (built on React's `useSyncExternalStore`, the hook for reading state that lives outside React).
- **Narrow:** the dish fills the screen. Two round 44 px buttons float over it: play/pause and
  the menu. The menu is a bottom sheet: run controls on top, then tabs (Charts | Scenario |
  Environment), one section at a time. Escape or ✕ closes it.
- **The dish shrinks above the open sheet** rather than hiding behind it (the layout is a flex column
  and the canvas takes what's left), so you can watch what a slider does. In portrait a band at the
  top is reserved for the floating buttons; the HUD drops its least important parts (seed, then
  food) until its line fits.
- **State moved up** into `useSimControls`, owned by `App`: speed, pause, step, reset, keyboard
  shortcuts. Both the floating play button and the slider in the menu show it, and the menu can
  unmount (it renders only while open, so closed it costs nothing) without losing anything.
- **Touch:** organisms are picked within 28 px of a finger (20 px for a mouse); charts are read by
  dragging along them while vertical swipes still scroll (`touch-action: pan-y`); no double-tap zoom;
  safe-area insets keep buttons clear of notches and home bars (`viewport-fit=cover`).

**Known limit** (fixed by D25). The world is landscape (1000 × 700); in portrait the dish filled
only ~40% of the screen's height.

## D25 — In portrait, the world is drawn turned a quarter turn

**Context.** Step 8.2. A 1000 × 700 world on a phone held upright filled a strip across the middle,
and organisms were too small for their faces.

**Decision.**
- `render/viewport.ts` owns where the world sits on screen: `fitWorld`, the world → screen matrix
  (`viewportMatrix`, given to the canvas) and its inverse (`screenToWorld`, for picking), side by
  side, with tests that one undoes the other, straight and turned.
- **Turned clockwise**: world x runs down the screen, world y right to left. One canvas matrix does
  it all: organisms, headings, tails, the selection ring follow; the HUD is drawn in screen space and
  stays upright. The organisms are ~40% bigger, enough for faces. Presentation only.
- **Turned when the layout is narrow and the screen is portrait**, decided by the screen, not the
  space the dish has. Otherwise opening the menu (which leaves a wide strip above it) would turn the
  world under your eyes. In portrait the sheet is capped at 50% of the height, which leaves the turned
  dish about the size an unturned one would have.
- **Landscape phones** (~850 × 390) now get the phone layout too (`max-height: 500px`), with the menu
  as a side panel on the right: their spare space is beside the dish.
- **Inspector on phones**: hidden while the menu is open, at most a third of the screen tall.

## D26 — Deployment: built and checked on GitHub, published as static files by Caddy

**Context.** Tiny Life is a static site (client-side only), deployed to the same VPS as the other
esklab projects, at tinylife.esklab.com, on every push to `main`.

**Decision.** The esklab site's pattern (same SSH action, same secrets, files in
`/var/www/<site>`, a Caddy snippet in `/etc/caddy/sites/`), with one difference: the site must be
**built** first, so the build happens on GitHub Actions, not on the VPS.
- **Lint, tests and build gate the deploy**: a failing check never reaches the site. The VPS needs
  no Node and no clone of the repository: `dist/` and the Caddy snippet are copied to
  `~/tinylife-deploy` (`appleboy/scp-action`), then published (`appleboy/ssh-action`).
- **No broken moment during a deploy**: Vite names files by content hash, so the new files are
  copied first (old ones kept), then `index.html`, then the old files are removed. A visitor never
  gets an index.html that names files not there yet.
- **Caching**: hashed files under `/assets/` are cached for a year (`immutable`): a change gives a new
  name. `index.html` is `no-cache`: always checked, so a new version is picked up at once.
- A final step checks the site answers 200; only a warning, since on the first deploy DNS or the
  certificate may still be on their way.

## D27 — A visual identity: the "Swiss lab" theme

**Context.** The dark dashboard look was generic. We mocked up eight directions (deep sea, field
notebook, microscope, sticker, pixel art, Swiss, blueprint, Bauhaus) on a design canvas before
building anything, then four organism shapes for the chosen one. Chosen: Swiss, with drop-shaped
organisms (F1).

**Decision.**
- **Style**: off-white paper (`#f4f4f0`), black ink, thin rules, slightly rounded corners (6 px), one typeface
  (Inter Tight, bundled through `@fontsource`, OFL: no request to a font service). Big, tight,
  heavy numbers and titles; small medium-weight labels.
- **One accent, red**, kept for what needs attention: the selected organism, settings changed from
  the scenario's, the active tab. A red that passes 4.5:1 on white (`#c81e16`) is used for text.
- **Tokens**: every colour is a CSS variable. The side panel is the theme inverted: it redefines the
  same variables, so its rules carry no colours of their own (and the phone menu puts them back).
  The canvas keeps a small copy of the values (reading CSS variables every frame would be wasteful).
- **The dish**: white paper under a soft light: a faint radial shade towards the corners and a fine
  grain (a 128 px tile of random specks, made once and repeated). A grid was tried and dropped: too
  busy behind the organisms.
  These layers are drawn once into a cached offscreen canvas and copied each frame: redrawn every
  frame, the shadow's blur and the full-dish fills cost ~26 ms of a 40 ms frame wherever the browser
  draws the canvas in software (measured: 40 ms → 2.8 ms a frame with the cache). The climate's wash,
  which eases over time, is a translucent fill on top (cheap).
- **Stage**: the canvas around the dish is a darker warm grey (`#d2d2c9`), so the white dish stands
  out as an object; on phones the whole screen behind it takes the same colour, with no seam.
  On desktop the control bar sits on the stage too, under the dish: dish and controls read as one
  instrument, the charts (below the stage's edge, on the page) as a separate section.
- **Soft edges**: raised surfaces (the dish, the control bar, cards, the phone menu) are outlined by a
  translucent edge and a soft shadow, not an ink line: they sit on the stage instead of being cut
  out of it. Ink lines are kept for typography (the panel's rules, the scenario's underline).
- **Food**: dark warm-grey dots (6.4:1 on white), never under 1.3 CSS px of radius, so they stay
  visible on a phone's small dish. Grey, not a colour: organisms own the colours.
- **Organisms**: a drop (blunt front, tapering tip that sways, one white eye). The tip's length still
  shows the speed gene; starving organisms still fade.
- **Organism colour** (`render/organismColor.ts`): the hue gene is mapped onto 140°–320° (greens to
  magentas), so organisms are never red. The gene circle is *folded* rather than squeezed, so genes
  either side of 0° stay similar colours (the hue is a lineage marker); the cost is that h and 360-h
  share a colour. Fixed saturation and lightness: every organism reads equally on white.
- **Charts**: violet and green series, checked with the palette validator on a light surface. Black
  and grey, the obvious Swiss pair, fail it (grey reads as "no colour").

**Rejected.** A soft pastel "cozy" theme (built, then dropped: too sweet, not what Tiny Life should
feel like). Full-range hues for organisms (red would clash with the selection).

## D28 — Foldable panels on desktop

**Context.** On a laptop screen the side panel (290 px) and the charts (~170 px) take a good share of
the window, and the dish is what you mostly want to watch.

**Decision.** Both fold, each with its own button:
- The **side panel** opens and closes with the classic three-lines menu button (✕ to close, as on
  phones). Closed, it is a 40 px strip; the whole strip is the button that opens it (an easy target).
  Its contents unmount: their state lives in App.
- The **charts** fold to their tab row. Clicking a tab while folded unfolds to that view. Folded,
  the history is not fetched at all.
- The canvas already redraws at any size (ResizeObserver), so the dish simply grows.
- Each choice is remembered (`localStorage`, `useStoredFlag`), and silently isn't where storage is
  unavailable. The run controls never fold: pausing must always be one click away.

**Not on phones**: there, everything but the dish is already in a menu that closes (D24).

## D29 — A steady HUD line on narrow dishes

**Context.** On phones the line above the dish ("tick · organisms · food · seed · event") broke: parts
blinked in and out as counts changed, the line could run past the dish when there was an event, and
upright with the menu open it slid under the floating buttons.

**Decision.** `render/hud.ts`, a pure function (`layoutHud`) the renderer calls with the canvas's
`measureText`; tested with a fake font, and checked in the page with the real one.
- **Steady**: what fits is decided from stand-in numbers (every digit a 0, counts at least 3 digits,
  the tick at least 5), not the live ones: proportional digits differ in width, and deciding from live
  numbers made parts flip every few frames near the limit.
- **Order of giving way**: the seed, the food, the organisms (the tick stays); then the event loses
  its "(food ×…)" (the dot still shows the climate); then what is left is cut with "…". It never
  runs past the dish's width.
- **Room**: upright, the dish keeps 20 px of headroom, so the line clears the floating buttons.

## D30 — Organisms are born small and grow up

**Context.** Every organism looked the same size: you couldn't tell a newborn from an old one, and
births were easy to miss.

**Decision.** The drawn size follows age (`render/growth.ts`):
- born at half size; adult size after the first 20% of the lifespan, easing out (fastest just after
  birth, so a birth is visible at once); then slowly up to 110% at the end of life;
- measured against the lifespan (`config.maxAge`), not in ticks: a longer-lived world has longer
  childhoods;
- **drawing only**: the physical radius (eating, everything in the simulation) is unchanged, so no
  result changes and determinism is untouched;
- the snapshot gains an `age` column and `maxAge`; playback blends the age like positions, so growth
  is smooth between ticks.

**Rejected.** A physical size that grows (young organisms reaching less food): a real change to the
simulation and to evolution. Possible later, as a deliberate experiment, not as a side effect of a
visual change.

## D31 — Feeding the dish by hand, and a tool palette

A small palette over the dish's top-left corner (ToolPicker.tsx) chooses what a click on the dish does:

- **Select** (the pointer, key V): click an organism to inspect it; empty space deselects.
- **Feed** (three pellets, key F): click anywhere in the dish to drop a small cluster of food there.
  Organisms are not selected in this mode, and the current selection is kept.

Two explicit modes rather than "organism → select, empty → feed": the pick reach around organisms is
generous (render/picking.ts), so in a crowded dish an implicit rule made food hard to drop, and it
littered food each time the user only meant to deselect.

The cluster (`dropFood` in sim/world.ts):

- **It's a simulation command, not a drawing trick.** The page sends `dropFood { x, y }` in world
  units; the worker adds real pellets, which organisms see and eat like any other.
- **Every cluster is different:** 2 to 4 pellets, each placed at random within 9 world units of the
  click and at least 4 from the others (so they never merge into one dot).
- **The draws come from the world's RNG**, so a drop is part of the run: the same drops at the same
  ticks give the same run.
- **Hand-dropped food ignores `maxFood`.** The cap limits what grows on its own; a click that did
  nothing because the dish happened to be full would look broken.
- The cursor says what a click will do: a crosshair over the dish when feeding, a pointer over an
  organism when selecting, the default arrow otherwise.
- The tool lives in the page (App state), not the worker: it changes nothing in the world until used.

## D32 — Planned: a log of the user's interventions (not built yet)

**Status.** Agreed direction, deferred. Nothing below exists in the code yet.

**Context.** A run is reproducible from its scenario and seed only if nobody touches it. Two things
the user can do mid-run are not recorded anywhere:
- **slider changes** (`setConfig`, D16): the world's config is swapped and the old one forgotten;
- **hand-dropped food** (`dropFood`, D31).

After either, the seed can no longer replay the run (D16 already noted this). The charts don't show
slider changes either: a population jump after raising food growth has nothing marking its cause,
unlike timeline events (D18), which get bands.

**Direction.**
- **One list of interventions in the world**, each tagged with the tick it was applied at:
  `{ tick, kind: 'config', config }` and `{ tick, kind: 'drop', x, y }`. `setConfig` and `dropFood`
  append to it, keeping the rule that the world changes only through its own functions.
- **A run is then scenario + seed + interventions.** Replaying feeds the list back in, applying each
  entry *before* its tick runs. Commands reach the worker between ticks at whatever tick it is on,
  so the exact tick must be stored, never "about the same time".
- **Tested like determinism (D3):** a run with interventions, replayed from its log, ends in the same
  state (same fingerprint).
- **Charts:** slider changes become markers like timeline events ("food growth 0.5 → 2"). Food drops
  are probably too frequent to mark one by one.
- **The base for sharing runs:** a link or exported file carrying scenario, seed and log (see the
  missing seed input / `?seed=` link).

**Open questions.** Memory: a long run of slider dragging could log many entries (coalesce changes
that land on the same tick). Whether the log survives the automatic restart after an extinction (it
shouldn't: each world gets its own). What a replay does with the UI (read-only sliders?).

## D33 — The colour lens: seeing a trait on the dish

**Context.** Evolution was hard to see. An organism's colour came only from its hue gene, which is
neutral on purpose (a family marker), so when the population evolved, the dish looked the same.
Speed showed faintly (a longer tip); vision, metabolism and the breeding threshold not at all.

**Decision.** A "Colour by" control chooses what colour shows: **Family** (the hue gene, as before)
or one trait: **Speed, Vision, Metabolism, Breeding** (threshold). `render/lens.ts`, drawing only.

- **A fixed scale: the gene's whole range** (`GENE_DEFS` min–max), as on the trait charts (D20). A
  shade always means the same value, so as the population evolves the whole dish changes shade.
  A scale fitted to the living would always look equally varied and hide exactly what we want to see.
  The cost: a population in a narrow band looks nearly uniform (because it is).
- **One ramp per trait, pale → dark = less → more**: speed blue, vision green, metabolism amber
  (warm: burning energy), breeding violet. Darker means more even where more is worse (metabolism);
  the legend's words ("thrifty … hungry") say which end is which. Only one lens shows at a time, so
  the ramps never need telling apart from each other; each only has to work alone on the white dish:
  one hue, lightness falling in even steps (built in OKLCH, L 0.75 → 0.33), the pale end clearing
  2:1 against white; all four checked with the palette validator. None is red (the selection's).
  Each is cut into 64 shades built once, so drawing picks a ready-made string.
- **The trait's colour is used wherever the trait appears**: a dot on its picker button, the legend,
  and the line of its chart under Traits, so a chart and its lens read as one thing.
- **Starving organisms don't fade under a trait lens.** Fading makes a body paler, and pale means
  "less": a starving fast organism would read as a slow one. Two signals can't share lightness, so the
  eye dims instead. Under Family, the fade stays.
- **A legend on the dish** (bottom-left; React, so screen readers read it): the ramp, the range's
  ends with words, and a tick at the population's average, the same number as the line on that
  trait's chart, so dish and chart confirm each other. None under Family: hues there are names, not
  amounts.
- **The picker sits above the charts**, in their tab row: next to the charts of the same traits, and
  still visible when the charts are folded. Key L moves to the next lens. Remembered (localStorage).
- The inspector's swatch follows the lens, so the selected organism's shade can be read off the legend.
- The snapshot gained a `metabolism` column (stride 12), the one trait it lacked.

The worker never knows which lens is on: nothing here can change a result.

**Also: the charts start folded.** A first visit now opens on the dish and the controls; the charts
are one click away (the tab row stays). A visitor's own choice is still remembered (D28).

## D34 — Parents rest after splitting (an experiment)

**Context.** Splitting happened mid-stride: parent and child just drifted apart. We wanted to see
births, and to try making breeding cost time as well as energy.

**Decision.** `config.breedingRest` (default 30 ticks, half a second at 1×; slider "Rest after birth",
0–120): after a split the parent stays where it is for that many ticks. It skips sense, steer, move
and eat; it still pays its base energy (no distance cost) and ages. No RNG draw while resting, so the
rest is fully set by the config. The child leaves at once, heading away. 0 restores the old rule.

**Measured** (10 seeds, 15,000 ticks, Balanced; mean over seeds):

| Rest | Population | Breeding threshold | Speed |
|---|---|---|---|
| 0 | 54 | 137 | 2.04 |
| 30 | 50 | 131 | 2.07 |
| 90 | 52 | 138 | 2.25 |

The prediction (a time cost would favour breeding less often, i.e. higher thresholds) is **not
confirmed**: threshold differences are within the noise between seeds. The one hint is speed rising
at long rests (time lost resting made up by moving faster?), which would need more seeds to trust.
So at 30 ticks the rest is mostly a visible event, not a strong selective force.

## D35 — A faint ripple marks each split

**Context.** With parents resting after a split (D34), births became visible, but the moment itself
still passed unnoticed among dozens of organisms.

**Decision.** When an organism splits, one thin ring spreads from it and fades (≈ 36 ticks: half a
second at 1×), like a drop landing on water. Deliberately faint (at most 30% opacity, fading as it
grows), in the organism's own colour under the current lens, drawn under the bodies so it never hides
one.

- **The simulation records when, not how it looks:** each organism keeps `lastSplitTick` (-1 if it
  never split), and the snapshot carries it (`ORG.lastSplit`, stride 13). The renderer computes the
  ripple from the snapshot alone (`snap.tick − lastSplit`): no state on the page, nothing to keep in
  sync, and it works with any rest (D34), 0 included.
- **Timed in ticks, not real time:** it keeps pace with everything else, so at 8× it is over as quickly
  as the organisms move, and paused it holds still.

**Rejected.** Detecting births on the page by comparing snapshots (a new id appearing): snapshots skip
ticks at high speed, the child has already moved away from where the split happened, and the page
would need its own memory of what it has seen.

## D36 — The young cannot split (maturity)

**Context.** Organisms were drawn growing up (D30), but that was presentation only: a newborn could
split straight away, so tiny organisms visibly bred.

**Decision.** `config.maturity` (default 0.2, slider "Adult at", 0–50% of life): an organism cannot
split before `maturity × maxAge` ticks (600 by default), whatever its energy. It keeps feeding,
so it often comes of age above its threshold and splits at once.

- **One boundary, owned by the simulation.** The renderer's childhood (growth.ts) used its own
  constant; it now draws with the snapshot's `maturity`, so "drawn small" and "can't breed yet" are
  the same thing on screen, and the slider moves both. A drawing-only rule (D30) became a simulation
  rule, so its source of truth moved into the config.
- **A share of the lifespan, not ticks**, as the drawing already was: a longer-lived world simply has
  longer childhoods.
- The inspector's Age reads "· young" until then, and its hint gives the age it can split from.

**Measured** (10 seeds, 15,000 ticks, Balanced, rest 30; mean over seeds):

| Maturity | Population | Generation reached | Breeding threshold | Speed |
|---|---|---|---|---|
| 0 | 50 | 19 | 131 | 2.07 |
| 0.2 | 59 | 13 | 130 | 1.93 |
| 0.4 | 58 | 10 | 117 | 1.94 |

- **Evolution slows down**: a third fewer generations at 0.2, half at 0.4. Each generation is one
  round of mutation and selection, so traits drift and adapt more slowly: a real cost for watching
  evolution, worth knowing when choosing the default.
- **Larger populations**: fewer, later births mean less crowding for food.
- **Lower thresholds at 0.4** (117 vs ~130): the young bank energy while they wait, so a high
  threshold no longer buys anything; cheap early splitting is what's left. Plausible, but at 10 seeds
  a hint, not a result.

## D37 — Every sidebar section folds on its title

Scenario, Environment and each settings group (Food, Life, Evolution, New world) fold by clicking
their title (`FoldTitle.tsx`: a button with a chevron, inside the heading, `aria-expanded` /
`aria-controls`, so it reads as a disclosure). Each state is remembered (`useFold`, localStorage).

- **Folded keeps the title row**: the scenario picker stays (it is that row), the description and
  timeline go; Environment keeps its "Scenario defaults" button.
- **A folded part holding a changed value shows a red dot** on its title: folding never hides that
  a setting differs from the scenario.
- **The chevron hangs in the panel's margin** (desktop), so titles stay aligned with their content
  and the Environment row keeps its width; in the phone menu, too narrow a margin, it sits inline.
- **First visit: only Food is open** (with Environment, its container). Food changes a world the
  most; the rest is one click away.

## D38 — A start window over the page

**Decision:** the page opens as itself: the empty dish, the controls, the side panel. A floating
window over the dish holds the title, one sentence about the project and a "Create life"
button. The simulation begins only when it's pressed.

- **The same page, not a separate screen.** A first version was a page of its own that swapped to the
  app. Showing the real interface behind the window tells the visitor what they're about to use, and
  pressing Start changes nothing but the dish filling up.
- **No world until Start.** App mounts as usual but doesn't start the worker; the client shows
  `emptySnapshot(config)` (a snapshot with no organisms and no food), so the canvas draws an empty
  dish with the same code as always, without its line of figures (`hud: client.running`). Nothing
  runs behind the window, and the run begins at tick 0 in front of the visitor.
- **The page behind is `inert`.** Visible but not usable: no clicks, no keyboard focus, hidden from
  screen readers; the window is a modal dialog (`aria-modal`). The window-wide keys (Space) still
  reach the controls' state, so Start resends the speed: the world runs at what the controls show.
- **Centred on the dish**, not the window: on desktop the layer stops at the side panel.
- **Shown on every visit, not remembered.** It's one click, and the place where future options
  (choosing a scenario before starting, a short how-to) can go.
- **Keyboard first.** The button has focus when the page opens, so Enter starts the simulation.
- **A random seed each time.** The first world used to be seed 1, the same every visit. Now it
  takes a random seed, like Reset and the scenarios; the seed is shown above the dish, so a run can
  still be reproduced.
- **Advanced, folded under the button:** the seed the world will grow from (prefilled with the random
  one) and the starting population (prefilled with the scenario's, 8). Typing a seed seen above an
  earlier dish replays that world. The fields keep the text as typed and read it only on Create life
  (clamped: seed 0 to 2^31 - 1, population 1 to 300 like its slider; anything unreadable falls back
  to the prefilled value). The chosen population becomes the config's, so the New world slider shows
  it and Reset keeps it. A form: Enter in a field creates life too.
- **No speed controls behind the window:** there's nothing to run yet. On desktop the controls are
  hidden but keep their place (visibility), so the dish doesn't resize on Create life; on a phone the
  floating play/pause and menu buttons appear with the world.
- **A shoal above the title.** Seven organisms swim across a strip at the top of the window, drawn by
  the dish's own code (`drawSpecimen` in renderer.ts: one organism outside any world), so they are
  the real creatures in their family colours, tails swaying. Each follows a slow wave at its own pace
  and re-enters on the far side; positions are a function of time only. Decoration: `aria-hidden`,
  and a single still frame under prefers-reduced-motion.
- **No focus ring until Tab.** The button is focused on open (so Enter works), which would draw its
  ring before anyone touched the keyboard. The ring is hidden until the visitor presses Tab in the
  window, so keyboard users still see where focus is.

## D39 — Life starts from a handful of founders

**Decision:** a new world starts with 8 organisms (it was 60), in every scenario. The Population
slider (New world) still goes from 1 to 300.

- **Why:** with 60 the dish is full from the first frame, and the growth of a population, the first
  thing evolution needs, is never seen. From 8, the visitor presses "Create life" and watches a few
  organisms spread to fill the dish; the founding families are few enough to follow by colour.
- **Measured** (20 seeds, 5,000 ticks, each scenario; 60 ticks a second at 1×):

  | Scenario  | Died out, 6 / 8 / 60 | Ticks to reach 40, median, 6 / 8 |
  | --------- | -------------------- | -------------------------------- |
  | balanced  | 0 / 0 / 0            | 871 / 722                        |
  | abundance | 0 / 0 / 0            | 657 / 593                        |
  | scarcity  | 0 / 0 / 0            | 1304 / 1239                      |
  | famine    | 1 / 1 / 0            | 871 / 722                        |
  | seasons   | 0 / 0 / 0            | 790 / 693                        |

  8 rather than 6: a little faster, no more fragile. The dish fills in about 12 seconds at 1×
  (20 in scarcity). Famine is the one risk: about 1 seed in 20 dies out before the population takes
  hold; Reset gives another start.
- **Fewer founders, less variety.** The starting gene pool is 8 random genomes instead of 60, so
  early evolution works from less variation; mutation adds it back over generations.
- The share image (og-image/card.ts) keeps 60, so it shows a full dish and stays the same picture.

## D40 — Organisms slow down to turn

**Problem:** organisms were often seen circling a pellet without ever eating it. The cause was
geometry. Steering turns at most `maxTurn` (0.25 rad) a tick, then moves a full stride, so every
organism has a smallest turning circle of radius speed / maxTurn: 2 units at speed 0.5, 12 at
speed 3. It eats only within `organismRadius` (5). A pellet beside a fast organism, inside its
turning circle, could only be circled. It happened most right after a meal, when the next pellet
of a cluster lies beside the organism: with clusters dropped by hand, fast organisms looped on 4.3%
of those approaches (0.4% otherwise).

**Decision:** while steering towards food, the stride shrinks with how far the pellet still is off
the new heading: `stride × max(0.1, cos(angle off))`. Straight ahead, full speed; beside or behind,
a tenth of a stride, so the organism pivots on a small circle, inside its reach.

- **Why this and not turning by distance** (the same turning circle at any speed): that would make
  fast organisms as agile as slow ones, removing a cost of speed. Slowing down keeps a cost
  (time lost braking) but takes away the outright failure. It's also what animals do.
- **Measured** (5 seeds, 6,000 ticks; a "loop" is 25+ ticks wasted against a straight dash):

  | Case                              | Fast organisms looping, before → after |
  | --------------------------------- | -------------------------------------- |
  | Hand-fed clusters, right after a meal | 4.3% → 0.0%                        |
  | Hand-fed clusters, fresh approach | 0.4% → 0.0%                            |
  | Default world                     | 0.5% → 0.0%                            |

- **Effect on evolution** (10 seeds, 15,000 ticks, before → after): in Balanced, speed evolves
  higher (2.14 → 2.34), since speed no longer costs missed meals near food; population 48 → 46,
  breeding threshold 129 → 141. In Scarcity, speed is unchanged (2.03 → 2.01); threshold 134 → 143.
  No extinctions either way.
- **Runs change:** a seed grows a different world than before this rule.
- `MIN_TURNING_STRIDE` (0.1) is a constant in world.ts, not a setting: it fixes a flaw rather
  than being a knob worth exploring.

## D41 — A privacy note, not a policy or terms

**Decision:** a short privacy note, as a static page (public/privacy.html) linked as "Privacy" next
to "Source on GitHub", and the same text in the README. No terms and conditions.

- **Why so little:** the site collects nothing. No accounts, forms, cookies, analytics or third-party
  requests (the font is bundled, D27); the simulation runs in the browser. The only storage is
  display preferences in localStorage, on the visitor's device, which is strictly necessary for a
  feature they use, so it needs no consent banner. A note still answers the question for anyone
  who wonders.
- **No terms:** nothing is sold, no accounts, no user content. The code's MIT licence already says
  "as is, without warranty".
- **A static page, not part of the app:** it must be readable without JavaScript and without
  starting a simulation; opened in a new tab, so a running world isn't lost.
- **To revisit if anything starts collecting data:** analytics, a contact form, saving worlds
  online, or server access logs (they hold IP addresses). The site's Caddy block keeps no log; a
  global Caddy setting could still turn logging on.

## D42 — Predators: hunters that prey flee and that breed slowly

**Context.** A first step towards predation: something besides food that selects on speed and vision,
and a second kind of creature in the dish.

**Decision.** Predators are a separate kind of creature, not organisms with a flag
(`sim/predators.ts`, settings in `config.predator`):

- **No genes.** Every predator is the same, so the config is the whole of what a predator is.
  They eat organisms, never pellets.
- **Hunting:** a predator chases the nearest organism within its vision. It steers exactly like an
  organism, slowing down to turn (D40), using code moved to `sim/movement.ts` and shared by both.
  A catch removes the organism, gives 40 energy, and is followed by 120 ticks of rest to digest. That
  rest caps how fast one predator can empty the dish.
- **Life and death:** a flat upkeep (0.1 a tick) whatever it does; it dies when out of energy or at
  6,000 ticks of age.
- **Breeding:** it splits like an organism, but far more slowly. It must be 1,500 ticks old (organisms:
  600) and hold 300 energy, about five catches saved up (organisms: 40–200). Each split costs 40
  (organisms: 10), then the rest is shared with the child, an exact copy.
- **Arriving:** by hand with the predator tool (P), or at the start through `initialPredators`
  (the Predators scenario: Balanced plus 3).

**Prey flee, as much as their caution gene says.** A new gene, caution (0–1): an organism drops
everything and steers straight away from a predator once it comes within caution × vision.
0 never flees; 1 flees any predator it sees. Fleeing comes before food.

- **Its cost is meals lost:** a cautious organism leaves food whenever a predator is near. There is
  no running cost. Without predators the gene does nothing and drifts, like hue.
- **Measured** (Balanced, 10 seeds, 30,000 ticks; 3 predators kept alive by the test script):

  | | Caution | Speed | Vision | Population |
  |---|---|---|---|---|
  | No predators | 0.38 | 1.98 | 77 | 57 |
  | 3 predators | 0.50 | 2.42 | 83 | 43 |

  Caution does not run to 1. It rose on average, but unevenly: seed by seed the difference ran from
  −0.11 to +0.83. With 10 seeds that is weak evidence. Speed answered most clearly, evolving past the
  predators' speed (2). Most seeds keep roughly the caution of the founder family that took over
  (D39: little variation to select from).
- **Fleeing cuts catches by more than half:** before breeding existed, predators caught 61–64% fewer organisms when
  prey fled (5 seeds, 6,000 ticks, 1 or 3 predators); some starved.

**Seen on screen.** Predators are near-black darts with two forward eyes (organisms have one); the
eyes shut while digesting, and a hungry predator fades. The line above the dish counts them while
there are any. The Population chart draws them against a new right-hand scale (`axis: 'right'` in
`render/chart.ts`): a few predators beside hundreds of pellets would otherwise lie flat on zero. Its
labels take the line's colour and draw no gridlines, and it leaves some headroom (×1.2), so a steady
count doesn't sit on the chart's top edge.

**Determinism.** A world with no predators draws nothing extra from the RNG for them, and initial
predators are placed after the organisms. But the new gene adds draws to every founder and birth, so
**every seed grows a different world than before.**

**Consequences.**
+ Predation selects on speed and vision, and caution gives prey a real trade-off to evolve.
− **Predators rarely last.** With breeding (Predators scenario, 10 seeds, 30,000 ticks), they boom
  and bust: the prey dip, predators multiply (up to 16–18), then starve back to zero.

  | Breeding threshold | Predators died out | Prey died out |
  |---|---|---|
  | 200 | 8 of 10 | 1 of 10 |
  | 300 (chosen) | 8 of 10 | 1 of 10 |
  | 400 | 7 of 10 | 1 of 10 |

  This is the classic instability of small predator–prey systems, not a bug: each swing comes closer
  to zero, until one reaches it. Nothing slows a boom until the prey run out.
− Predators and prey find each other by scanning every one of the other kind: fine for a handful of
  predators. Many would call for a spatial grid over organisms, as for food (D13).
- **Next, to try:** predator interference ("standoffs": two predators that meet both stop for a while,
  still burning energy). It costs nothing when predators are few, and brakes a boom before it
  overshoots. Alternatives: shared kills, territories, refuges for prey, or predators with genes.
- Left for later: metabolism's √ trade-off favours the floor once the dish is full, since then each
  organism only just breaks even (energy gained ÷ burned ≈ 1, measured). A "pace of life" trade-off
  could give it a reason to rise.

## D43 — The start window holds the settings; 16 founders

**Decision:** the start window's folded section is now **Settings** (it was Advanced), and it starts
with the **scenario**, above the seed and starting population. A new world starts with **16**
organisms (supersedes D39's 8).

- **The scenario before the world exists.** It's the one choice that is costly to make later:
  choosing a scenario afterwards replaces the world. Everything else (food, energy…) can be changed
  live once the world runs. The choice is App's state, so the side panel shows it too; nothing is
  created until Create life. Choosing a scenario refills the starting population with that
  scenario's.
- **Folded, but plain to see.** The window stays one sentence and one button for whoever just wants
  to start. The Settings toggle has a line of its own under the button (it used to be a small grey
  link in the corner); open, the settings sit below a hairline rule.
- **Behind the window, the side panel and the charts are both folded** (a strip and a tab row):
  nothing there can be used yet, and the window has the page to itself. **Create life opens the side
  panel and leaves the charts folded**, every time, whatever the visitor left them as on a previous
  visit: each simulation starts from the same layout. From there both fold as usual (and are
  remembered). The cost: the dish resizes when the panel opens on Create life (D38 avoided a resize
  for the speed controls, which still keep their place).
- **16 founders, not 8.** Measured (20 seeds, 5,000 ticks; Balanced shown, the other scenarios alike):

  | Founders | Ticks to reach 40, median | Founder families left at tick 5,000, median |
  | -------- | ------------------------- | ------------------------------------------- |
  | 8        | 744 (~12 s at 1×)         | 3                                           |
  | 16       | 457 (~8 s)                | 4                                           |
  | 24       | 107 (~2 s)                | 4                                           |

  16 doubles the starting gene pool and still lets the visitor watch the dish fill; 24 is full almost
  at once. Extinctions: one seed in 20 in Patches and in Predators at 16, none at 8 or 24 (chance,
  most likely). More founders do **not** stop one or two families taking over: by tick 5,000, two to
  four remain whatever the number.
- **Start keeps the scenario's own config** unless the population was changed in Settings: the
  panel's "Scenario defaults" compares configs by identity, and a copy made on Start lit it up for a
  change nobody made.

## D44 — Metabolism is the pace of life: it sets how fast an organism ages

**Context.** D9 predicted metabolism would settle high in abundance and low in famine. It didn't: in
every scenario it slid to its floor (×0.5). At a full dish a meal gives √m but costs m, so the
thriftiest body always made the most of scarce food, and the gene did nothing worth watching.

**Decision.** Two changes, each measured.
- **Age is biological:** each tick an organism ages by its metabolism, not by 1 (`world.ts`). A ×2
  body comes of age and dies of old age in half the ticks; a ×0.5 body lives twice as long but takes
  twice as long to start breeding. Lifetime burn stays the same; what a fast body buys is time.
- **Digestion is less stingy:** a meal gives `pelletEnergy × metabolism^digestionExponent`, now a
  config value (`energy.digestionExponent`, 0.85; was a hard-coded √, 0.5). Still below 1, so a fast
  body is always a little less efficient.

**Measured** (mean metabolism, 8 seeds, Balanced, "hunted" = 4 predators kept in the dish from tick
1,000; 20k–40k ticks):

| Rule                    | Calm dish        | Hunted dish |
| ----------------------- | ---------------- | ----------- |
| Before (√, no clock)    | 0.61 (the floor) | 0.66        |
| Clock only (√)          | 0.60             | 0.82        |
| 0.85 only (no clock)    | 0.87             | 1.03        |
| **Clock + 0.85 (kept)** | **0.74**         | **1.00**    |

- The **exponent** lifts metabolism off the floor; the **clock** makes it depend on the world. In a
  calm dish organisms live long enough for old age to matter, and a slow, long life wins. Under
  predation few reach old age anyway, so dying early costs little and breeding early pays: a classic
  "live fast, die young" result (r/K selection). This sets up the arms race with evolving predators.
- Calm dishes still drift slowly down at 40k ticks (0.82 → 0.74 over the last 24k): the clock taxes a
  fast pace where nothing else kills.
- The patches scenario kept metabolism near ×1 even before this change (food comes in bursts).

**Consequences.**
- Every seed's run changes (energy gains and ages differ).
- Ages are fractional: the inspector rounds them, and its hint says how fast this one ages. The chart
  unit is now "pace of life ×"; the lens reads slow → fast.
- Time to maturity and lifespan now differ between organisms while `config.maturity` and
  `config.maxAge` stay world settings: they are in biological age.

## D45 — Predators get in each other's way

**Context.** In Abundance, added predators fed so well that they bred until they had eaten every
organism, then starved: the "paradox of enrichment" (Rosenzweig, 1971). More food for the prey made
the system less stable. Nothing held predators back except running out of prey.

**Decision.** A predator with a rival within `predator.crowdRadius` (120; its vision is 90) turns
away from it instead of hunting that tick, using the prey's own `steerAway`. A crowd of predators
spreads out and loses time, so each catches less the more of them there are (interference). A
digesting predator still counts as a rival, so prey next to it are guarded from the others. 0 turns it
off.

**Measured** (Abundance, 3 predators added at tick 1,000, 10 seeds, 30k ticks):

| crowdRadius | Prey extinct | Predators died out | Predators, peak / mean |
| ----------- | ------------ | ------------------ | ---------------------- |
| 0 (before)  | 2/10         | 7/10               | 37 / 12.7              |
| 40          | 0/10         | 9/10               | 31 / 8.5               |
| 80          | 0/10         | 8/10               | 32 / 7.9               |
| **120**     | **0/10**     | **7/10**           | **28 / 7.9**           |
| 160         | 0/10         | 5/10               | 23 / 8.5               |

- **No more wipe-outs** at any distance. 120 rather than 160: the difference between them is within
  the noise of 10 runs, and a smaller zone keeps more of the dish open to hunting.
- In Balanced it changes nothing measurable: predators rarely get past 5 there, so they rarely meet.
- **Predators still die out, but now for another reason: they lose the arms race.** Prey speed climbs
  to 2.6–2.8, above the predators' fixed 2, and the predators starve among prey they cannot catch. In
  the runs where they survived, prey speed stayed around 2.2–2.5. Predators that evolve are next.

**Consequences.** Every run with two or more predators changes. A predator's search is now two
scans (rivals, then prey); still plain scans, fine for tens of predators.

## D46 — Life ends when nothing is left; an end window instead of a restart

**Context.** When the organisms died out, the worker silently started a new world with the next seed.
With predators, that cut the story short: predators outlive their prey by hundreds of ticks, and
watching them starve is the end of the boom and bust. And a silent restart hid the fact that life had
ended at all.

**Decision.**
- **Life is over when no organism and no predator is left** (`sim/summary.ts`, `isLifeOver`). Prey
  gone with predators left: the world keeps running, and the predators starve on screen.
- **The worker stops the world on that very tick** and keeps it as it ended: no more ticks, no
  restart. The run state sent with each snapshot carries the run's summary (`RunState.ended`); a new
  world (init: Reset, a scenario) clears it.
- **An end window** (`EndDialog`), styled like the start window and centred on the dish, with one
  sentence on how it ended ("The predators outlived their last prey by 796 ticks, then starved.") and
  a few figures: how long it lasted (also as time at 1×), the organisms' peak and when, the highest
  generation, the predators' peak. **Back to start** returns to the start window with a new seed and
  the scenario's own settings (slider changes don't carry over into the next run; the scenario does).
- **The summary is kept exactly, not read off the history**: the history merges rows as a run grows
  (D19), which averages a peak away. A few numbers updated every tick (`SummaryRecorder`) cost nothing.

**Consequences.** The page notices the end by polling the client (every 250 ms, like the inspector),
so the window can appear up to a quarter of a second after the world stops. Behind the window the
page is inert, as behind the start window. Left for later: a way to look at the charts of an ended run
before going back.

## D47 — Founder families: who descends from whom, as a stacked chart

**Context.** The family lens colours organisms by their hue gene, a lineage marker, but colours drift
and repeat: the dish can't say which founders' lines are still alive, or when the others died out.

**Decision.**
- **Every organism carries its founder's index** (`Organism.family`, 0…N−1), inherited unchanged.
  The world keeps one `Family` per founder: its hue gene at founding, the family's colour on charts.
  No new families ever appear (organisms only come from splits).
- **The history counts each family's living members**: one extra column per family, after the
  STAT columns. The history's row width is now a property (`HistoryData.stride`), since the number of
  families differs between worlds; rows merge as before (a family's count is averaged like the rest,
  so the families of a merged row still add up to its population).
- **A Families tab** stacks one band per family, in founding order (bands never swap places as
  families grow), each in its founder's colour, with a hairline between bands. The title counts the
  families left. The chart (chart.ts) gained a stacked mode: no lines, the y axis spans the total, and
  the hover readout lists only the five largest families there, then "and N more · alive · total".
- **A founder-family chart, not a full tree**: one number per organism and one column per founder,
  instead of a record of every dead ancestor. A tree of the living (common ancestors, branching) is
  left for later.

**Seen.** Balanced, 16 founders: 4 families left by tick 9,000, two of them holding most of the dish;
the takeover happens in the first ~3,000 ticks (as D43 measured).

**Consequences.** Memory: 512 rows × (17 + families) numbers; 70 KB with 16 founders, 1.3 MB with the
slider's 300, copied to the page a few times a second while the charts are open. Colours come from
hue genes, so two families can look alike (hues h and 360 − h share a colour, D27); the hairlines
and the readout tell them apart.

## D48 — Wider organism colours: more of the wheel, and lightness for the other half

**Context.** Organism colours (D27) used hues 140–320° only, folded so the gene's wrap stays smooth,
which gives a gene h and its mirror 360 − h the same colour. In effect about 180° of different genes
showed, all greens, blues and violets: two founder families (D47) could hardly be told apart.

**Decision** (`render/organismColor.ts`).
- **Hues 45–320°**: ochres and yellow-greens join in. Reds and oranges stay out: red is for what
  needs attention, and orange is the predators' chart colour.
- **Lightness separates the two halves of the gene circle**: 46% − 12% × sin(gene), so darker on
  0–180°, lighter on 180–360°. A sine is smooth all the way round: at 0° and 180°, where the halves
  meet, the lightness is the same and the hue alone differs. Every gene now has its own colour.
- Saturation stays fixed (62%).
- **Founders' hues are spread, not random** (`world.ts`): each founder's hue gene is the first
  founder's (random) plus a golden angle (≈ 137.5°) per founder, so founders never bunch up, however
  many there are. The random draw still happens (the RNG sequence is unchanged) and hue has no effect
  on survival, so runs are otherwise identical: checked, seeds 1–3 at tick 5,000 give the same
  organisms, positions and energies as before, in different colours.

**Consequences.** The family lens, the inspector's hue swatch and the Families chart all change
together (one function). The extra "Families" tab made the chart row too wide with the side panel
open (786 px in 752): the fold button now drops its words below 820 px of chart width (a CSS
container query) and keeps its chevron, tooltip and aria-label.

## D49 — Nested families: a lineage that drifts far enough becomes a family of its own (removed)

**Status: built, then removed.** Its chart was too slow to draw: a Muller plot with one or two filled
bands per family, redrawn four times a second on the page's main thread, slows down as families
accumulate and made the dish stutter. Measured in the page (a 740 × 140 chart at 2× pixel density,
243 families after 60k ticks with familyDistance 0.025): about 1 s per redraw, against 42 ms for the
founder-family chart. The code was taken out; this entry records the design and the measurements for
a later attempt, which would need fewer bands (fold families that never grew past a member or two
into their parent; one band per family instead of two halves) and fewer redraws.


**Context.** Founder families (D47) only ever shrink: after a few thousand ticks one or two founders
own the dish, and the chart has nothing left to say while evolution carries on inside them. Of the
ways to say when a new family is born (distance drifted, closeness to a representative, inability to
interbreed, common ancestry), we keep two in mind: drift distance, built here, and reproductive
isolation, for when organisms have two parents. They can coexist: families are bookkeeping (a label
following ancestry), species would be a mechanism (who can mate), and the mother's family would pass
to the child.

**Decision.**
- **Distance:** `geneDistance` = the mean absolute gap over the genes that matter (hue, neutral, is
  left out), in gene units. A newborn further than `config.familyDistance` (0.04) from its family's
  founding genome founds a new family inside its parent's, with its own genes as the new reference.
  Each founder starts one (`world.branches`; an organism's `branch`). No random numbers are drawn, so
  runs are unchanged (tested: the same seed gives the same organisms whatever the distance).
- **Threshold, measured** (Balanced, 6 seeds, 30k ticks):

  | familyDistance | New families | Ever ≥ 5 members | Alive at 30k | Deepest nesting |
  | -------------- | ------------ | ---------------- | ------------ | --------------- |
  | 0.03           | 85           | 14               | 8            | 4               |
  | **0.04**       | **45**       | **9**            | **8**        | **2**           |
  | 0.05           | 24           | 7                | 6            | 2               |
  | 0.08           | 11           | 2                | 3            | 1               |
  | 0.12+          | 0            | 0                | 2            | 0               |

  Genes drift slowly (about 50 generations in 30k ticks), so the useful range is low. Most new
  families stay tiny: siblings of a parent near the threshold each cross it on their own.
- **Colours** continue the founders' golden-angle sequence (D48): every new family is far from the
  few before it, and a founder's family keeps its founder's colour in both charts. Not the founding
  genome's own hue, which is close to its parent's: nested bands would vanish into their parent's.
- **The history widens** as families appear: one more column per nested family (its own members
  only), the old rows copied into wider ones with the new column at 0.
- **The Families tab shows one of two charts**, picked with a Founders | Nested switch above it
  (remembered; only the chart on show is built): founder families, or nested families as a
  **Muller plot**: depth-first, each family's members split into two halves around the families
  nested in it, so a new family grows out of the middle of its parent. Names say where a family sits
  ("Family 2.12": the twelfth to branch off Family 2). The halves share a label, and the readout adds
  them back together.

**Seen.** Balanced at 16×: by tick 29,500, 2 founder families left; 3 nested families alive out of 46,
teal ones grown out of a green founder's.

**Consequences.** History memory grows with the number of families (4 KB each, a few hundred KB for a
typical run; a very long run keeps adding). With dozens of families, colours far apart in founding
order can still look alike. Left for later: merging or dropping families that never grew past a
member or two.

## D50 — The founder-family chart draws at most 24 bands, each only where it exists

**Context.** With many founders (the start window allows 300), the Families chart made the dish
stutter: one filled band per family, four times a second, on the page's main thread. Measured in the
page (a 740 × 140 chart at 2× pixel density, the browser made to finish drawing): 140–280 ms per
redraw with 300 founders, 49 ms with 16.

**Decision** (`familiesChart`, `drawStack`).
- **At most 24 families are drawn**: those that ever grew largest (by their peak), kept in founding
  order. The others are **left off the chart, not drawn as a band**: their members are only counted
  (`ChartData.offChart`). The note says so ("The 24 largest; 21 organisms in smaller families not
  drawn") and the readout adds a line for them before the total. (A first version stacked them as one
  grey "Other families" band; dropped: early in a 300-founder run it was most of the chart.) With 24
  founders or fewer, nothing changes. The title still counts every family alive (read from the
  history, not from the bands); the readout's last line gives the total, no longer a count of families
  alive.
- **Each band's shape covers only where it has members** (plus a point either side, so it tapers): a
  family that died early is a short shape, not a flat line across the whole chart.

**Measured** (same benchmark, 300 founders, Balanced):

| At tick | Before (300 bands) | After (24 bands + the grey one, measured before it was dropped) |
| ------- | ------------------ | ------------------------------------------------------------ |
| 1,000   | 138 ms             | 1.4 ms           |
| 5,000   | 272 ms             | 3.2 ms           |
| 30,000  | 283 ms             | 2.3 ms           |

In the app: 1 frame over 25 ms in 716, early in a 300-founder run.

**Consequences.** With more than 24 founders, the top of the stack is no longer the whole population:
the Population tab has that. Early in a run with hundreds of founders, every family has one or two
members, so which 24 are drawn is close to arbitrary, and 300 founders overfill the dish (the
population falls from 300 to ~50 within 1,000 ticks). Once a few families win, they have the largest
peaks and are drawn.
