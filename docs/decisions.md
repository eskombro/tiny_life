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

## D4 — Plain objects inside the engine, typed arrays at the boundary (tentative)

**Context.** Objects (`organism.energy`) are readable; typed arrays (`energy[i]`) are fast and cheap to
transfer between threads.

**Decision.** Start with plain objects in `sim/` for readability. When the engine moves into a Worker
(step 4), serialize a compact typed-array snapshot for rendering.

**Consequences.**
+ The engine stays easy to read and debug while we learn it.
− May need revisiting if profiling shows the engine itself is the bottleneck at large populations.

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
