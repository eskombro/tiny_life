/**
 * Draws the share card's dish: a real world, run for a while and drawn by the app's own renderer,
 * so the card shows exactly what the site shows. Seed and ticks come from the URL
 * (card.html?seed=7&ticks=2400). Sets `window.cardReady` once the fonts are in and the dish is drawn:
 * generate.ts waits for it before taking the picture.
 */
import '@fontsource-variable/inter-tight'
import { drawWorld } from '../src/render/renderer.ts'
import type { Viewport } from '../src/render/viewport.ts'
import { DEFAULT_CONFIG } from '../src/sim/config.ts'
import { takeSnapshot } from '../src/sim/snapshot.ts'
import { createWorld, step } from '../src/sim/world.ts'

declare global {
  interface Window {
    cardReady?: boolean
  }
}

/** Zoomed in, so organisms still read when the preview is shown small (link cards are often ~500 px). */
const ZOOM = 1.55
/** Where the dish's top-left corner sits in the canvas; it runs off the right and bottom edges. */
const DISH_LEFT = 56
const DISH_TOP = 76

const params = new URLSearchParams(location.search)
const seed = Number(params.get('seed') ?? 7)
const ticks = Number(params.get('ticks') ?? 2400)

// A richer world than the default, so the corner in view is busy and colourful.
// A full dish from the start (the app now begins with a handful, D39), so the picture stays the same.
const world = createWorld({ ...DEFAULT_CONFIG, initialPopulation: 60, foodGrowth: { kind: 'uniform', pelletsPerTick: 1.6 }, maxFood: 600 }, seed)
for (let i = 0; i < ticks; i++) step(world)
const snap = takeSnapshot(world)

const canvas = document.getElementById('dish') as HTMLCanvasElement
const viewport: Viewport = { left: DISH_LEFT, top: DISH_TOP, width: snap.width * ZOOM, height: snap.height * ZOOM, scale: ZOOM, rotated: false }

// The HUD line on the dish uses the font too: wait for it before drawing.
await document.fonts.load('800 96px "Inter Tight Variable"')
await document.fonts.ready
drawWorld(canvas.getContext('2d')!, snap, viewport, 1, { time: 1234 })
window.cardReady = true
