# Tiny Life

An open-source, browser-based artificial-life simulator where small organisms compete, reproduce and evolve in a 2D ecosystem.

Live at **[tinylife.esklab.com](https://tinylife.esklab.com)**.

![Organisms of many families swimming in the dish, chasing food pellets](docs/media/tiny-life.gif)

# Main features and functionalities

- A start window over an empty dish: one line about the project and a Create life button, with a Settings fold for the scenario, the seed and the starting population.
- A living 2D ecosystem: organisms seek food, manage energy, reproduce and die; food regenerates.
- Inherited traits (speed, vision, metabolism, reproduction threshold, caution) that mutate across generations, each with a cost: metabolism, for one, sets the pace of life (a fast body breeds sooner and dies younger).
- Predators: added by hand or by a scenario, they hunt organisms, breed slowly and keep their distance from each other; organisms flee them, as far as their caution gene says.
- Three click tools: select an organism to inspect it, drop food, or add a predator.
- Colour organisms by family or by a trait (speed, vision, metabolism, breeding, caution) to watch evolution on the dish.
- Control the simulation: speed, pause, reset, environmental conditions.
- Predefined scenarios such as famine, food abundance, food patches or predators.
- Charts that make evolution visible: population, food and predators; each trait over time; founder families, showing which founders' lines survive.
- A run ends when nothing is left alive, with a summary of how it went and a way back to the start window.
- Deterministic: the same seed and settings always produce the same run.
- Runs entirely client-side: no backend, no account.

# Main parts of the project

```
src/
  sim/      Pure, deterministic simulation engine (no DOM, no React)
  render/   Canvas 2D drawing of world snapshots
  worker/   Runs the engine off the main thread: clock, message protocol, Worker host
  ui/       React components: start and end windows, controls, inspector, charts
  main.tsx  App entry point
docs/
  decisions.md   Log of design decisions and their rationale
  media/         The README's recording (tiny-life.gif)
og-image/
  card.html, card.ts   The link-preview card, drawn with the app's renderer
  generate.ts          Photographs it into public/og-image.jpg (npm run og-image)
caddy/
  Caddyfile.snippet   Web server config for tinylife.esklab.com
.github/workflows/
  deploy.yml     Check, build and deploy on every push to main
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
npm run og-image   # redraw the link-preview image (public/og-image.jpg); needs Chrome
```

## Privacy

Tiny Life collects no personal data: no accounts, cookies, analytics or trackers, and the simulation
runs entirely in the browser. Display preferences (folded panels, the colour lens) are kept in the
browser's local storage only. The same note is on the site, at [/privacy.html](https://tinylife.esklab.com/privacy.html).

## Deployment

Every push to `main` runs [deploy.yml](.github/workflows/deploy.yml): lint, tests and build on
GitHub Actions, then the built `dist/` is copied to the VPS and published in `/var/www/tinylife`,
served by Caddy ([caddy/Caddyfile.snippet](caddy/Caddyfile.snippet)). A failing check stops the
deploy. It can also be run by hand from the Actions tab.

Repository secrets (or variables) it needs: `VPS_HOST`, `VPS_USERNAME`, `VPS_SSH_KEY`.

## License

[MIT](LICENSE)
