# src/render — drawing the world

Canvas 2D code that draws simulation data; it never changes it.

- `renderer.ts`, `picking.ts`: the dish, drawn from a **snapshot**, and finding the organism under the pointer.
- `interpolation.ts`: smooth motion: plays snapshots back slightly in the past, blending between two.
- `climate.ts`: the colour language for scarce / plentiful conditions.
- `chart.ts`: a generic line chart over time (series, min–max washes, event bands, hover crosshair).
- `historyCharts.ts`: which stats-history columns become which chart lines and bands.

May import types from `sim/`. Must not import from `ui/`.
