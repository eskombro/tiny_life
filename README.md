# Tiny Life

An open-source, browser-based artificial-life simulator where small organisms compete, reproduce and evolve in a 2D ecosystem.

> Early development: the project scaffold is in place; the simulation is being built step by step.

# Main features and functionalities

- A living 2D ecosystem: organisms seek food, manage energy, reproduce and die; food regenerates.
- Inherited traits (speed, vision, metabolism, reproduction threshold) that mutate across generations.
- Select any organism to inspect its traits and state.
- Control the simulation: speed, pause, reset, environmental conditions.
- Predefined scenarios such as famine or food abundance.
- Population statistics and charts that make evolution visible.
- Deterministic: the same seed and settings always produce the same run.
- Runs entirely client-side: no backend, no account.

# Main parts of the project

```
src/
  sim/      Pure, deterministic simulation engine (no DOM, no React)
  render/   Canvas 2D drawing of world snapshots
  worker/   Runs the engine off the main thread: clock, message protocol, Worker host
  ui/       React components: controls, inspector, charts
  main.tsx  App entry point
docs/
  decisions.md   Log of design decisions and their rationale
```

Dependencies flow one way: `ui → render → sim` and `ui → worker → sim`. The engine knows nothing
about how it is displayed or where it runs, which keeps it testable and lets it run in a Web Worker. See [docs/decisions.md](docs/decisions.md).

Built with TypeScript, React, Vite, Canvas 2D and Web Workers.

## Development

```bash
npm install
npm run dev        # start the dev server
npm test           # run tests (Vitest, watch mode)
npm run typecheck  # type-check (the dev server does not)
npm run lint       # lint, including the engine's purity rules
npm run build      # type-check and build static files into dist/
npm run bench      # measure how simulation speed scales with world size
```

## License

[MIT](LICENSE)
