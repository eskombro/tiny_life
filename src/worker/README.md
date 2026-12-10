# src/worker — running the engine off the main thread

Hosts the simulation in a Web Worker (see `docs/decisions.md`, D14).

- `protocol.ts`: every message between the page and the worker. The only API across the boundary.
- `host.ts`: `SimulationHost`, all the worker's logic (world, clock, stats history, stopping when life ends), testable without a Worker.
- `clock.ts`: fixed-step clock turning real time into whole ticks.

May import from `sim/`. Must not import from `render/`, `ui/` or React, nor use `window` or `document`.
