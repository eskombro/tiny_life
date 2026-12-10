/**
 * Draws a snapshot of the world on a Canvas 2D context. It never sees the live World, only
 * snapshots (D8): flat typed arrays, read through the ORG / FOOD column offsets.
 *
 * Three coordinate spaces:
 *   - world units:    what the engine uses (e.g. 1000 × 700)
 *   - CSS pixels:     the canvas's size on the page
 *   - device pixels:  the canvas's real resolution = CSS pixels × devicePixelRatio (2 on Retina)
 * We draw the world in world units and let a transform scale everything to device pixels.
 */

import { FOOD, ORG, PRED, type Snapshot } from '../sim/snapshot.ts'
import { climateOf, tint, toneColor, toneOf } from './climate.ts'
import { growth } from './growth.ts'
import { DOT_WIDTH, layoutHud } from './hud.ts'
import { lensColor, type Lens } from './lens.ts'
import { viewportMatrix, type Viewport } from './viewport.ts'

const TAU = Math.PI * 2

/** The "Swiss lab" palette (D27): the same tokens as index.css, where they're explained. */
const COLORS = {
  background: '#d2d2c9', // --stage: a darker surround, so the white dish stands out (1.5:1)
  dish: '#ffffff', // --surface
  dishShade: 'rgba(80, 72, 50, 0.07)', // the edges of the dish, a little out of the light
  dishEdge: '#b4b4aa', // a soft edge, not ink (like --edge in index.css)
  dishShadow: 'rgba(40, 36, 25, 0.22)', // lifts the dish off the stage
  food: '#5f5f58', // dark warm grey: 6.4:1 on white, visible but quieter than the organisms
  eye: '#ffffff',
  predator: '#26261f', // near-black ink: nothing else on the dish is this dark, and no family uses it
  hud: '#4a4a45', // darker than --muted: it sits on the stage (5.9:1)
  selection: '#e3241b', // --accent: red means "this one"
  selectionVision: 'rgba(227, 36, 27, 0.45)',
}

/** The dish's corner radius, in CSS px: rounded, just a bit (like --radius in index.css). */
const DISH_RADIUS_PX = 6

/** How visible the paper grain is (alpha of each speck). */
const GRAIN_ALPHA = 0.035

/** Visual size of a food pellet, in world units. (Organism size is physical: it comes from the config.) */
const FOOD_RADIUS = 1.9

/** ...but never smaller than this on screen (CSS px): on a phone the dish is small, and pellets vanish. */
const MIN_FOOD_RADIUS_PX = 1.3

export interface DrawOptions {
  /** The organism being inspected, highlighted if it is in this snapshot. */
  selectedId?: number | null
  /**
   * The climate to paint the dish with (see climate.ts). Defaults to the snapshot's own; the canvas
   * passes an eased value instead, so the dish fades between moods rather than flipping.
   */
  climate?: number
  /** Real time in ms, for little animations (blinks, breathing, tails). Default 0: all at rest. */
  time?: number
  /** What an organism's colour shows (lens.ts). Default: its family (the hue gene). */
  lens?: Lens
  /** Draw the line of figures above the dish (tick, population...). Default true. */
  hud?: boolean
}

export function drawWorld(
  ctx: CanvasRenderingContext2D,
  snap: Snapshot,
  viewport: Viewport,
  dpr: number,
  options: DrawOptions = {},
): void {
  const { selectedId = null, climate = climateOf(snap.foodFactor), time = 0, lens = 'family', hud = true } = options
  const { width, height } = snap

  // 1. The backdrop (the stage, and the dish with its shadow, shade and grain), in raw device pixels.
  //    It looks the same every frame, so it is drawn once into an image and copied (see backdrop).
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(backdrop(ctx.canvas.width, ctx.canvas.height, width, height, viewport, dpr), 0, 0)

  // 2. Switch to world units: one transform maps world -> CSS pixels (perhaps turned, see viewport.ts)
  //    -> device pixels. Everything drawn in world units follows, headings included.
  const [a, b, c, d, e, f] = viewportMatrix(viewport)
  ctx.setTransform(a * dpr, b * dpr, c * dpr, d * dpr, e * dpr, f * dpr)

  drawClimateWash(ctx, width, height, climate, viewport.scale)

  // Everything in the dish is clipped to it: a tail or a vision circle reaching past the edge is cut
  // there. The rim is drawn last, on top, so things slide under the dish's edge rather than vanish
  // at an invisible line.
  ctx.save()
  dishPath(ctx, width, height, viewport.scale)
  ctx.clip()
  drawFood(ctx, snap, viewport.scale)
  drawSplitRipples(ctx, snap, viewport.scale, lens) // under the bodies: a hint, never in the way
  for (let n = 0; n < snap.organismCount; n++) {
    drawOrganism(ctx, snap.organisms, n * ORG.stride, snap.organismRadius, snap.maxAge, snap.maturity, viewport.scale, time, lens)
  }
  for (let n = 0; n < snap.predatorCount; n++) {
    drawPredator(ctx, snap.predators, n * PRED.stride, snap.predatorRadius, viewport.scale)
  }
  if (selectedId !== null) drawSelection(ctx, snap, selectedId, viewport.scale)
  ctx.restore()
  drawRim(ctx, width, height, climate, viewport.scale)

  // 3. Back to screen space (CSS pixels) for text, so it stays the same size whatever the zoom.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  if (hud) drawHud(ctx, snap, viewport)
}

/** The dish's outline: the world's area, with slightly rounded corners. Used to fill, clip and stroke. */
function dishPath(ctx: CanvasRenderingContext2D, width: number, height: number, scale: number): void {
  ctx.beginPath()
  ctx.roundRect(0, 0, width, height, DISH_RADIUS_PX / scale) // the same radius on screen at any zoom
}

/**
 * The backdrop, cached. The stage, the dish's shadow, its shade and its grain never change from one
 * frame to the next, but they are the costliest things on screen: where the browser draws the canvas
 * in software (phones, some laptops) they took ~26 ms of a 40 ms frame, mostly the shadow's blur and
 * the full-dish fills. So they are drawn once into an offscreen canvas, and each frame copies it
 * (one drawImage). It is redrawn only when the canvas's size, the dish's place or the zoom change.
 */
let backdropCache: { key: string; canvas: HTMLCanvasElement } | null = null
function backdrop(
  pixelWidth: number,
  pixelHeight: number,
  worldWidth: number,
  worldHeight: number,
  viewport: Viewport,
  dpr: number,
): HTMLCanvasElement {
  const { scale, rotated, left, top } = viewport
  const key = [pixelWidth, pixelHeight, worldWidth, worldHeight, scale, rotated, left, top, dpr].join('|')
  if (backdropCache?.key === key) return backdropCache.canvas

  const canvas = backdropCache?.canvas ?? document.createElement('canvas')
  canvas.width = pixelWidth
  canvas.height = pixelHeight
  const bctx = canvas.getContext('2d')
  if (bctx) {
    bctx.fillStyle = COLORS.background
    bctx.fillRect(0, 0, pixelWidth, pixelHeight)
    const [a, b, c, d, e, f] = viewportMatrix(viewport)
    bctx.setTransform(a * dpr, b * dpr, c * dpr, d * dpr, e * dpr, f * dpr)
    drawDish(bctx, worldWidth, worldHeight, scale, dpr)
  }
  backdropCache = { key, canvas }
  return canvas
}

/**
 * The dish: white paper under a soft light. Three layers, all faint, so organisms stay the most
 * visible thing: white with a soft shadow under it; a radial shade (full light in the middle, a
 * little darker towards the corners); a fine paper grain. (Drawn into the cached backdrop.)
 */
function drawDish(ctx: CanvasRenderingContext2D, width: number, height: number, scale: number, dpr: number): void {
  dishPath(ctx, width, height, scale)
  // A soft shadow under the dish. Shadow sizes are in device pixels (the transform doesn't apply).
  ctx.save()
  ctx.shadowColor = COLORS.dishShadow
  ctx.shadowBlur = 16 * dpr
  ctx.shadowOffsetY = 3 * dpr
  ctx.fillStyle = COLORS.dish
  ctx.fill()
  ctx.restore()

  const light = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.hypot(width, height) / 2)
  light.addColorStop(0.35, 'rgba(0, 0, 0, 0)')
  light.addColorStop(1, COLORS.dishShade)
  ctx.fillStyle = light
  ctx.fill()

  const grain = grainPattern(ctx)
  if (grain) {
    grain.setTransform(new DOMMatrix().scale(1 / scale)) // one grain pixel = one CSS pixel, at any zoom
    ctx.fillStyle = grain
    ctx.fill()
  }
}

/**
 * The climate's wash over the dish, each frame (it eases with the climate): the tone at 8% at full
 * strength, which over white gives the same colour as tinting the white by 8%. One cheap fill.
 */
function drawClimateWash(ctx: CanvasRenderingContext2D, width: number, height: number, climate: number, scale: number): void {
  const tone = toneOf(climate)
  if (!tone) return
  dishPath(ctx, width, height, scale)
  ctx.fillStyle = toneColor(tone.tone, 0.08 * tone.strength)
  ctx.fill()
}

/**
 * The paper grain: a small tile of random specks, made once and repeated. Math.random is fine here:
 * this is decoration, outside the simulation (which only uses its own seeded generator).
 */
let grainTile: HTMLCanvasElement | null = null
function grainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (!grainTile) {
    const size = 128
    grainTile = document.createElement('canvas')
    grainTile.width = size
    grainTile.height = size
    const tile = grainTile.getContext('2d')
    if (!tile) return null
    const pixels = tile.createImageData(size, size)
    for (let i = 0; i < pixels.data.length; i += 4) {
      const dark = Math.random() < 0.5 // half the specks a touch darker, half a touch lighter
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = dark ? 60 : 255
      pixels.data[i + 3] = Math.round(Math.random() * 255 * GRAIN_ALPHA * 2)
    }
    tile.putImageData(pixels, 0, 0)
  }
  return ctx.createPattern(grainTile, 'repeat')
}

/** The dish's edge, a soft hairline drawn over its contents, tinted by the climate. */
function drawRim(ctx: CanvasRenderingContext2D, width: number, height: number, climate: number, scale: number): void {
  dishPath(ctx, width, height, scale)
  ctx.lineWidth = 1 / scale
  ctx.strokeStyle = tint(COLORS.dishEdge, climate, 0.55)
  ctx.stroke()
}

/**
 * All pellets are drawn as ONE path: one fill() call for hundreds of circles is far cheaper than
 * one call each. moveTo() before each arc() stops the path joining circles with lines.
 */
function drawFood(ctx: CanvasRenderingContext2D, snap: Snapshot, scale: number): void {
  const radius = Math.max(FOOD_RADIUS, MIN_FOOD_RADIUS_PX / scale)
  ctx.beginPath()
  for (let n = 0; n < snap.foodCount; n++) {
    const x = snap.food[n * FOOD.stride + FOOD.x]
    const y = snap.food[n * FOOD.stride + FOOD.y]
    ctx.moveTo(x + radius, y)
    ctx.arc(x, y, radius, 0, TAU)
  }
  ctx.fillStyle = COLORS.food
  ctx.fill()
}

/**
 * Organisms are drawn bigger than their physical radius (which still decides eating, and everything
 * else in the simulation): at the physical size an organism is ~3 screen pixels across its radius,
 * too small to read its shape. A pellet now disappears inside the body, which reads naturally.
 */
const BODY_SCALE = 1.35

/** Below this radius on screen (CSS px), the eye is skipped: it would only be noise. */
const MIN_EYE_RADIUS_PX = 3

/** A per-organism number in [0, 1), from its id: gives each one its own swimming rhythm. */
function phaseOf(id: number): number {
  return (id * 0.6180339887) % 1 // the golden ratio spreads consecutive ids evenly
}

/**
 * An organism, seen from above, facing its heading: a drop, blunt end forward, tapering to a point
 * behind, with one white eye.
 *
 *          ___
 *     <···(  o )        the tip is longer for faster organisms, and sways as it swims;
 *          ‾‾‾          the colour comes from the lens (lens.ts): by default, the hue gene.
 *
 * Young organisms are drawn smaller (growth.ts). A starving organism fades (its eye, under a trait lens). The shape is drawn on an 11-unit design grid (k = one unit), the size it
 * was drawn at in the mockup, then scaled to the body's radius.
 * The sway depends on `time`, real milliseconds: presentation only, like the climate's easing.
 */
function drawOrganism(
  ctx: CanvasRenderingContext2D,
  orgs: Float64Array,
  row: number,
  radius: number,
  maxAge: number,
  maturity: number,
  scale: number,
  time: number,
  lens: Lens,
): void {
  const x = orgs[row + ORG.x]
  const y = orgs[row + ORG.y]
  const speed = orgs[row + ORG.speed]
  const r = radius * BODY_SCALE * growth(orgs[row + ORG.age], maxAge, maturity) // born small (growth.ts)
  const k = r / 11
  const phase = phaseOf(orgs[row + ORG.id])

  // "Fullness": energy relative to what it needs to reproduce.
  const fullness = Math.min(1, Math.max(0, orgs[row + ORG.energy] / orgs[row + ORG.reproductionThreshold]))
  // A starving organism fades, but not under a trait lens: there lightness IS the trait, and a faded
  // fast organism would read as a slow one. The eye dims instead (below).
  const traitLens = lens !== 'family'
  const hunger = 0.3 + 0.7 * fullness
  ctx.globalAlpha = traitLens ? 1 : hunger

  // Local coordinates: origin at the centre, +x pointing where it is heading.
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(orgs[row + ORG.heading])

  // The tip: speed trait 0.5–3 → 20–30 units behind the centre; it sways, quicker when faster.
  const tip = -(18 + 4 * speed)
  const sway = Math.sin((time / 1000) * (3 + 2 * speed) + phase * TAU) * 2.5
  ctx.beginPath()
  ctx.moveTo(13 * k, 0)
  ctx.bezierCurveTo(13 * k, 8 * k, 6 * k, 11 * k, -2 * k, 10 * k)
  ctx.bezierCurveTo(-11 * k, (9 + sway * 0.3) * k, (tip + 7) * k, (4 + sway * 0.7) * k, tip * k, sway * k)
  ctx.bezierCurveTo((tip + 7) * k, (-4 + sway * 0.7) * k, -11 * k, (-9 + sway * 0.3) * k, -2 * k, -10 * k)
  ctx.bezierCurveTo(6 * k, -11 * k, 13 * k, -8 * k, 13 * k, 0)
  ctx.fillStyle = lensColor(lens, orgs, row)
  ctx.fill()

  if (r * scale >= MIN_EYE_RADIUS_PX) {
    ctx.beginPath()
    ctx.arc(5 * k, 0, 2.6 * k, 0, TAU)
    ctx.fillStyle = COLORS.eye
    if (traitLens) ctx.globalAlpha = hunger // a starving organism's eye dims (the body keeps its shade)
    ctx.fill()
  }

  ctx.restore()
  ctx.globalAlpha = 1
}

/**
 * A predator, seen from above, facing its heading: a dark dart, pointed in front with a forked tail,
 * and two eyes facing forward (a hunter's; organisms have one).
 *
 *        \‾‾‾‾‾‾‾‾‾‾‾‾‾--__
 *         >          o o   >    near-black, drawn over the organisms;
 *        /_____________--‾‾     eyes shut while digesting a catch; fades as it starves.
 */
function drawPredator(ctx: CanvasRenderingContext2D, preds: Float64Array, row: number, radius: number, scale: number): void {
  const r = radius * BODY_SCALE
  ctx.globalAlpha = 0.35 + 0.65 * preds[row + PRED.fullness]
  ctx.save()
  ctx.translate(preds[row + PRED.x], preds[row + PRED.y])
  ctx.rotate(preds[row + PRED.heading])

  ctx.beginPath()
  ctx.moveTo(1.5 * r, 0) // the snout
  ctx.quadraticCurveTo(0.4 * r, 0.8 * r, -0.95 * r, 0.85 * r) // a flank, back to a tail point
  ctx.lineTo(-0.45 * r, 0) // the fork
  ctx.lineTo(-0.95 * r, -0.85 * r)
  ctx.quadraticCurveTo(0.4 * r, -0.8 * r, 1.5 * r, 0)
  ctx.fillStyle = COLORS.predator
  ctx.fill()

  if (r * scale >= MIN_EYE_RADIUS_PX) {
    ctx.fillStyle = COLORS.eye
    ctx.strokeStyle = COLORS.eye
    ctx.lineWidth = 0.12 * r
    for (const side of [-1, 1]) {
      const ex = 0.55 * r
      const ey = side * 0.24 * r
      if (preds[row + PRED.digesting]) {
        // Shut: a short line across where the eye was.
        ctx.beginPath()
        ctx.moveTo(ex - 0.14 * r, ey)
        ctx.lineTo(ex + 0.14 * r, ey)
        ctx.stroke()
      } else {
        ctx.beginPath()
        ctx.arc(ex, ey, 0.14 * r, 0, TAU)
        ctx.fill()
      }
    }
  }

  ctx.restore()
  ctx.globalAlpha = 1
}

/**
 * The inspected organism, in red: a ring around it, and a thin circle showing how far it can see.
 * Line widths are divided by the scale so they stay the same on screen whatever the zoom.
 */
function drawSelection(ctx: CanvasRenderingContext2D, snap: Snapshot, id: number, scale: number): void {
  const row = findRow(snap, id)
  if (row === null) return // not in this snapshot (e.g. it just died)
  const x = snap.organisms[row + ORG.x]
  const y = snap.organisms[row + ORG.y]

  ctx.beginPath()
  ctx.arc(x, y, snap.organisms[row + ORG.vision], 0, TAU)
  ctx.lineWidth = 1 / scale
  ctx.strokeStyle = COLORS.selectionVision
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(x, y, snap.organismRadius * 2.2, 0, TAU)
  ctx.lineWidth = 2.5 / scale
  ctx.strokeStyle = COLORS.selection
  ctx.stroke()
}

/** How long a split's ripple lasts, in ticks: about half a second at 1× (D35). */
const RIPPLE_TICKS = 36

/**
 * The hint that an organism just split: one thin ring that spreads from its body and fades, like a
 * drop landing on water. Very faint on purpose (it's a hint, not an event marker), in the organism's
 * own colour under the current lens, and drawn under the bodies.
 *
 * Timed in simulation ticks, from the snapshot alone (ORG.lastSplit): no state on the page, and it
 * keeps pace with everything else: at 8× it is over as quickly as the organisms move.
 */
function drawSplitRipples(ctx: CanvasRenderingContext2D, snap: Snapshot, scale: number, lens: Lens): void {
  const orgs = snap.organisms
  const body = snap.organismRadius * BODY_SCALE
  ctx.lineWidth = 1.2 / scale
  for (let n = 0; n < snap.organismCount; n++) {
    const row = n * ORG.stride
    const split = orgs[row + ORG.lastSplit]
    if (split < 0) continue
    const p = (snap.tick - split) / RIPPLE_TICKS // 0 at the split → 1 when gone
    if (p < 0 || p >= 1) continue
    const spread = 1 - (1 - p) ** 3 // fast at first, then slowing: an ease-out
    ctx.globalAlpha = 0.3 * (1 - p) ** 2
    ctx.strokeStyle = lensColor(lens, orgs, row)
    ctx.beginPath()
    ctx.arc(orgs[row + ORG.x], orgs[row + ORG.y], body * (1.1 + 1.9 * spread), 0, TAU)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

/** The row offset of the organism with this id, or null. */
function findRow(snap: Snapshot, id: number): number | null {
  for (let n = 0; n < snap.organismCount; n++) {
    if (snap.organisms[n * ORG.stride + ORG.id] === id) return n * ORG.stride
  }
  return null
}


/**
 * The line of text above the dish: the stats, then the current event with a dot in its climate's tone
 * (text stays in the text colour, readable whatever the tone; the dot carries the meaning). What fits
 * is decided by layoutHud (hud.ts): on a narrow dish parts give way, steadily, and it never runs past
 * the dish's width.
 */
function drawHud(ctx: CanvasRenderingContext2D, snap: Snapshot, viewport: Viewport): void {
  ctx.font = "500 12px 'Inter Tight Variable', 'Helvetica Neue', Arial, sans-serif"
  ctx.textBaseline = 'bottom'
  const y = viewport.top - 6
  const { text, event } = layoutHud(snap, viewport.width, (t) => ctx.measureText(t).width)

  let x = viewport.left
  ctx.fillStyle = COLORS.hud
  ctx.fillText(text, x, y)
  if (!event) return
  x += ctx.measureText(text).width
  const tone = toneOf(climateOf(snap.foodFactor))
  if (tone) {
    ctx.beginPath()
    ctx.arc(x + 4, y - 7, 4, 0, TAU)
    ctx.fillStyle = toneColor(tone.tone)
    ctx.fill()
    ctx.fillStyle = COLORS.hud
  }
  ctx.fillText(event, x + DOT_WIDTH, y)
}

/** One organism to draw on its own, outside any world (the start window's critters). */
export interface Specimen {
  /** Sets the tail's sway phase: give each specimen a different one. */
  id: number
  x: number
  y: number
  /** Radians; 0 points right. */
  heading: number
  /** The hue gene (0–360): its family colour (organismColor.ts). */
  hue: number
  /** The speed trait (0.5–3): a longer tail that sways quicker. */
  speed: number
  /** Physical radius, in the units the context is drawn in (a world uses config.organismRadius). */
  radius: number
}

/**
 * Draw one organism exactly as the dish draws it (fully fed, grown up, family colours), at
 * `time` ms for the tail's sway. The context's transform maps the specimen's units to the screen;
 * `scale` is how many screen pixels one unit is (it decides whether the eye is big enough to draw).
 */
export function drawSpecimen(ctx: CanvasRenderingContext2D, specimen: Specimen, scale: number, time: number): void {
  const row = new Float64Array(ORG.stride)
  row[ORG.id] = specimen.id
  row[ORG.x] = specimen.x
  row[ORG.y] = specimen.y
  row[ORG.heading] = specimen.heading
  row[ORG.hue] = specimen.hue
  row[ORG.speed] = specimen.speed
  row[ORG.energy] = 1
  row[ORG.reproductionThreshold] = 1 // fullness 1: no fading
  // maturity 0: no childhood, so drawn at full size (growth.ts)
  drawOrganism(ctx, row, 0, specimen.radius, 1, 0, scale, time, 'family')
}
