# src/sim — the simulation engine

Pure TypeScript: the world, organisms, genomes, food, and the `step()` that advances time.

Rules (enforced by ESLint, see `eslint.config.js`):

- **Depends on nothing** in the app: no React, no `render/`, no `ui/`, no DOM, no Worker globals.
- **Deterministic**: randomness only from the seeded RNG, time only from the tick counter.
  Same seed + same inputs ⇒ same world, every time.

Because of this, everything here runs unchanged in the browser, in a Web Worker, and in Vitest.
