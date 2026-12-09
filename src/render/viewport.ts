/**
 * Where the world sits on screen: its scale, its place, and whether it is turned.
 *
 * Two coordinate spaces meet here:
 *   - world units:  what the engine uses (e.g. 1000 × 700, x to the right, y down)
 *   - CSS pixels:   positions on the canvas, e.g. a pointer event's offsetX / offsetY
 * (The renderer multiplies by devicePixelRatio once more for the canvas's real pixels.)
 *
 * TURNED: a landscape world on a portrait screen (a phone held upright) would fill a strip across the
 * middle. Drawn a quarter turn clockwise instead, it fills the height, and everything in it is ~40%
 * bigger. Presentation only: the simulation doesn't know or care.
 *
 *     world                       screen, turned
 *     (0,0) ──── x ──▶            ┌──────────┐ ◀─ world (0,0) at the top RIGHT
 *       │                         │       ▲  │    world x runs down the screen,
 *       y   1000 × 700            │  700  │  │    world y runs right to left
 *       ▼                         │ ×1000 x  │
 *                                 │ ◀─ y ─┘  │
 *                                 └──────────┘
 *
 * Both directions (world → screen for drawing, screen → world for picking) are written here, next to
 * each other, so they can't drift apart; a test checks that one undoes the other.
 */

export interface Viewport {
  /** CSS pixels per world unit. */
  scale: number
  /** Drawn a quarter turn clockwise (see above). */
  rotated: boolean
  /** The dish's rectangle on screen, in CSS pixels (already turned: a turned 1000 × 700 world is tall). */
  left: number
  top: number
  width: number
  height: number
}

/**
 * Scale the world to fit inside the canvas (keeping its aspect ratio), centred, `padding` CSS pixels
 * from the edges at least. `rotate` turns it a quarter turn (the caller decides: see SimulationCanvas).
 * `headroom`: extra CSS pixels kept free above the dish (for the HUD line), on top of the padding.
 */
export function fitWorld(
  cssWidth: number,
  cssHeight: number,
  worldWidth: number,
  worldHeight: number,
  { padding = 24, rotate = false, headroom = 0 }: { padding?: number; rotate?: boolean; headroom?: number } = {},
): Viewport {
  // On screen, a turned world is worldHeight wide and worldWidth tall.
  const across = rotate ? worldHeight : worldWidth
  const down = rotate ? worldWidth : worldHeight
  const availableHeight = cssHeight - 2 * padding - headroom
  const scale = Math.max(0.01, Math.min((cssWidth - 2 * padding) / across, availableHeight / down))
  const width = across * scale
  const height = down * scale
  const top = padding + headroom + (availableHeight - height) / 2 // centred in what is left
  return { scale, rotated: rotate, left: (cssWidth - width) / 2, top, width, height }
}

/**
 * The world → screen transform as a canvas matrix [a, b, c, d, e, f], meaning
 *   screenX = a·x + c·y + e
 *   screenY = b·x + d·y + f
 * Straight:  x scales to the right, y scales down, from the dish's top-left corner.
 * Turned:    x scales DOWN, y scales to the LEFT, from the dish's top-right corner.
 */
export function viewportMatrix(v: Viewport): [number, number, number, number, number, number] {
  const s = v.scale
  return v.rotated ? [0, s, -s, 0, v.left + v.width, v.top] : [s, 0, 0, s, v.left, v.top]
}

/** A world point on screen (CSS pixels). The same matrix the renderer gives the canvas. */
export function worldToScreen(v: Viewport, x: number, y: number): { x: number; y: number } {
  const [a, b, c, d, e, f] = viewportMatrix(v)
  return { x: a * x + c * y + e, y: b * x + d * y + f }
}

/** A screen point (CSS pixels, e.g. a pointer's offsetX / offsetY) in world units: the inverse. */
export function screenToWorld(v: Viewport, x: number, y: number): { x: number; y: number } {
  return v.rotated
    ? { x: (y - v.top) / v.scale, y: (v.left + v.width - x) / v.scale }
    : { x: (x - v.left) / v.scale, y: (y - v.top) / v.scale }
}
