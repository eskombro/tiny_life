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

import { FOOD, ORG, type Snapshot } from '../sim/snapshot.ts'
import { climateOf, tint, toneColor, toneOf } from './climate.ts'

const TAU = Math.PI * 2

const COLORS = {
  background: '#0b0f14',
  dish: '#111821',
  dishEdge: '#1e2a36',
  foodHalo: 'rgba(130, 230, 150, 0.14)',
  food: '#9be8ae',
  nucleus: '#0b0f14',
  hud: '#7d8b96',
  selection: '#ffffff',
  selectionVision: 'rgba(255, 255, 255, 0.35)',
}

/** Visual size of a food pellet, in world units. (Organism size is physical: it comes from the config.) */
const FOOD_RADIUS = 1.2

/** Where the world sits on screen, in CSS pixels. */
export interface Viewport {
  /** CSS pixels per world unit. */
  scale: number
  offsetX: number
  offsetY: number
}

/** Scale the world to fit inside the canvas (keeping its aspect ratio) and centre it. */
export function fitWorld(cssWidth: number, cssHeight: number, worldWidth: number, worldHeight: number, padding = 24): Viewport {
  const scale = Math.min((cssWidth - 2 * padding) / worldWidth, (cssHeight - 2 * padding) / worldHeight)
  return {
    scale: Math.max(scale, 0.01),
    offsetX: (cssWidth - worldWidth * scale) / 2,
    offsetY: (cssHeight - worldHeight * scale) / 2,
  }
}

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
}

export function drawWorld(
  ctx: CanvasRenderingContext2D,
  snap: Snapshot,
  viewport: Viewport,
  dpr: number,
  options: DrawOptions = {},
): void {
  const { selectedId = null, climate = climateOf(snap.foodFactor), time = 0 } = options
  const { width, height } = snap

  // 1. Clear the whole canvas, in raw device pixels.
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = COLORS.background
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)

  // 2. Switch to world units: one transform maps world -> CSS pixels -> device pixels.
  const s = viewport.scale * dpr
  ctx.setTransform(s, 0, 0, s, viewport.offsetX * dpr, viewport.offsetY * dpr)

  drawDish(ctx, width, height, climate)

  // Everything in the dish is clipped to it: a tail or a vision circle reaching past the edge is cut
  // there. The rim is drawn last, on top, so things slide under the dish's edge rather than vanish
  // at an invisible line.
  ctx.save()
  dishPath(ctx, width, height)
  ctx.clip()
  drawFood(ctx, snap)
  for (let n = 0; n < snap.organismCount; n++) {
    drawOrganism(ctx, snap.organisms, n * ORG.stride, snap.organismRadius, viewport.scale, time)
  }
  if (selectedId !== null) drawSelection(ctx, snap, selectedId, viewport.scale)
  ctx.restore()
  drawRim(ctx, width, height, climate)

  // 3. Back to screen space (CSS pixels) for text, so it stays the same size whatever the zoom.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  drawHud(ctx, snap, viewport)
}

/** The dish's outline: the world's area, with rounded corners. Used to fill, clip and stroke. */
function dishPath(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.beginPath()
  ctx.roundRect(0, 0, width, height, 12)
}

/**
 * The "petri dish": the world's area, slightly lighter than the background, tinted by the climate:
 * barely in the middle (organisms must stay the most visible thing), more along the rim.
 */
function drawDish(ctx: CanvasRenderingContext2D, width: number, height: number, climate: number): void {
  dishPath(ctx, width, height)
  ctx.fillStyle = tint(COLORS.dish, climate, 0.08)
  ctx.fill()
}

/** The dish's rim, drawn over its contents. */
function drawRim(ctx: CanvasRenderingContext2D, width: number, height: number, climate: number): void {
  dishPath(ctx, width, height)
  ctx.lineWidth = 3
  ctx.strokeStyle = tint(COLORS.dishEdge, climate, 0.55)
  ctx.stroke()
}

/**
 * All pellets are drawn as ONE path per layer: one fill() call for hundreds of circles is far
 * cheaper than one call each. moveTo() before each arc() stops the path joining circles with lines.
 */
function drawFood(ctx: CanvasRenderingContext2D, snap: Snapshot): void {
  const layers: [radius: number, color: string][] = [
    [FOOD_RADIUS * 2.4, COLORS.foodHalo],
    [FOOD_RADIUS, COLORS.food],
  ]
  for (const [radius, color] of layers) {
    ctx.beginPath()
    for (let n = 0; n < snap.foodCount; n++) {
      const x = snap.food[n * FOOD.stride + FOOD.x]
      const y = snap.food[n * FOOD.stride + FOOD.y]
      ctx.moveTo(x + radius, y)
      ctx.arc(x, y, radius, 0, TAU)
    }
    ctx.fillStyle = color
    ctx.fill()
  }
}

/**
 * Organisms are drawn bigger than their physical radius (which still decides eating, and everything
 * else in the simulation): at the physical size an organism is ~3 screen pixels across its radius,
 * too small to have a face. A pellet now disappears inside the body, which reads naturally.
 */
const BODY_SCALE = 1.35

/** Below this radius on screen (CSS px), faces and cheeks are skipped: they would only be noise. */
const MIN_FACE_RADIUS_PX = 3

/** A per-organism number in [0, 1), from its id: gives each one its own blink and wiggle rhythm. */
function phaseOf(id: number): number {
  return (id * 0.6180339887) % 1 // the golden ratio spreads consecutive ids evenly
}

/**
 * An organism, seen from above, facing its heading:
 *
 *            ∿∿∿∿(  ● ●  )        a wavy tail (longer and quicker for faster organisms),
 *                                 a soft glossy body tinted by its hue gene, and two eyes.
 *
 * Its face shows how it is doing, so the dish can be read at a glance:
 *   - fed enough to divide soon: rosy cheeks;
 *   - starving: sleepy, half-closed eyes, and the whole body fades.
 * Animation (blinks, breathing, the tail's beat) depends on `time`, real milliseconds: presentation
 * only, like the climate's easing. With time 0 everything is drawn at rest.
 */
function drawOrganism(
  ctx: CanvasRenderingContext2D,
  orgs: Float64Array,
  row: number,
  radius: number,
  scale: number,
  time: number,
): void {
  const x = orgs[row + ORG.x]
  const y = orgs[row + ORG.y]
  const hue = orgs[row + ORG.hue]
  const speed = orgs[row + ORG.speed]
  const r = radius * BODY_SCALE
  const t = time / 1000
  const phase = phaseOf(orgs[row + ORG.id])
  const detailed = r * scale >= MIN_FACE_RADIUS_PX

  // "Fullness": energy relative to what it needs to reproduce.
  const fullness = Math.min(1, Math.max(0, orgs[row + ORG.energy] / orgs[row + ORG.reproductionThreshold]))
  ctx.globalAlpha = 0.35 + 0.65 * fullness

  // Local coordinates: origin at the centre, +x pointing where it is heading.
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(orgs[row + ORG.heading])

  // Tail: a wave travelling down a flagellum. Speed trait 0.5–3 → length 0.8r–2.3r, faster beat.
  const length = r * (0.5 + 0.6 * speed)
  const beat = t * (4 + 3 * speed) + phase * TAU
  ctx.beginPath()
  for (let i = 0; i <= 8; i++) {
    const u = i / 8
    const px = -r * 0.8 - u * length
    const py = Math.sin(u * TAU - beat) * r * 0.28 * u // still at the body, swinging at the tip
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.lineWidth = r * 0.22
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = `hsl(${hue} 65% 62% / 0.75)`
  ctx.stroke()

  // Body: a soft, slightly wide blob that gently breathes (squashes one way, stretches the other).
  const breath = 1 + 0.05 * Math.sin(t * 2.2 + phase * TAU)
  ctx.beginPath()
  ctx.ellipse(0, 0, r * 1.05 * breath, (r * 0.97) / breath, 0, 0, TAU)
  // Lit from the top-left of its own frame: a lighter spot towards the front gives it volume.
  const shine = ctx.createRadialGradient(r * 0.25, -r * 0.35, r * 0.1, 0, 0, r * 1.1)
  shine.addColorStop(0, `hsl(${hue} 90% 82%)`)
  shine.addColorStop(1, `hsl(${hue} 65% 52%)`)
  ctx.fillStyle = shine
  ctx.fill()
  ctx.lineWidth = r * 0.1
  ctx.strokeStyle = `hsl(${hue} 55% 35% / 0.6)`
  ctx.stroke()

  if (detailed) drawFace(ctx, r, fullness, t, phase)
  ctx.restore()
  ctx.globalAlpha = 1
}

/** Eyes (and cheeks), in the organism's local frame: +x forward, eyes side by side across it. */
function drawFace(ctx: CanvasRenderingContext2D, r: number, fullness: number, t: number, phase: number): void {
  // Cheeks: fade in as it gets close to dividing.
  const blush = Math.max(0, (fullness - 0.7) / 0.3)
  if (blush > 0) {
    ctx.fillStyle = `hsl(350 90% 72% / ${0.55 * blush})`
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.ellipse(r * 0.12, side * r * 0.62, r * 0.17, r * 0.12, 0, 0, TAU)
      ctx.fill()
    }
  }

  // Eyes: open, closing for a blink (~0.15 s, every 3–5 s, each organism on its own rhythm),
  // or half-closed when starving.
  const period = 3 + 2 * phase
  const blinking = (t + phase * period) % period < 0.15
  const open = blinking ? 0.12 : fullness < 0.2 ? 0.45 : 1
  for (const side of [-1, 1]) {
    const ex = r * 0.42
    const ey = side * r * 0.32
    ctx.beginPath()
    ctx.ellipse(ex, ey, r * 0.24 * open, r * 0.26, 0, 0, TAU) // across the heading, so "closing" is along x
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    if (open > 0.3) {
      // Pupil, looking ahead, with a tiny highlight: the classic trick that makes eyes look alive.
      ctx.beginPath()
      ctx.arc(ex + r * 0.07, ey, r * 0.14 * Math.min(1, open * 1.4), 0, TAU)
      ctx.fillStyle = COLORS.nucleus
      ctx.fill()
      ctx.beginPath()
      ctx.arc(ex + r * 0.12, ey - r * 0.06, r * 0.045, 0, TAU)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
    }
  }
}

/**
 * The inspected organism: a ring around it, and a dashed circle showing how far it can see.
 * Line widths are divided by the scale so they stay the same on screen whatever the zoom.
 */
function drawSelection(ctx: CanvasRenderingContext2D, snap: Snapshot, id: number, scale: number): void {
  const row = findRow(snap, id)
  if (row === null) return // not in this snapshot (e.g. it just died)
  const x = snap.organisms[row + ORG.x]
  const y = snap.organisms[row + ORG.y]

  ctx.beginPath()
  ctx.arc(x, y, snap.organisms[row + ORG.vision], 0, TAU)
  ctx.setLineDash([4 / scale, 4 / scale])
  ctx.lineWidth = 1 / scale
  ctx.strokeStyle = COLORS.selectionVision
  ctx.stroke()
  ctx.setLineDash([])

  ctx.beginPath()
  ctx.arc(x, y, snap.organismRadius * 2.2, 0, TAU)
  ctx.lineWidth = 2 / scale
  ctx.strokeStyle = COLORS.selection
  ctx.stroke()
}

/** The row offset of the organism with this id, or null. */
function findRow(snap: Snapshot, id: number): number | null {
  for (let n = 0; n < snap.organismCount; n++) {
    if (snap.organisms[n * ORG.stride + ORG.id] === id) return n * ORG.stride
  }
  return null
}

const count = new Intl.NumberFormat('en')

/** The HUD's parts, most important first; parts are dropped from the end until the line fits. */
function hudParts(snap: Snapshot): string[] {
  return [
    `tick ${count.format(snap.tick)}`,
    `${count.format(snap.organismCount)} organisms`,
    `${count.format(snap.foodCount)} food`,
    `seed ${snap.seed}`,
  ]
}

const SEPARATOR = '   ·   '

/**
 * The line of text above the dish. The current event comes last, with a dot in its climate's tone:
 * text stays in the text colour (readable whatever the tone), the dot carries the meaning. On a narrow
 * dish (a phone), the least important parts are dropped until the line fits: the seed first, then
 * food. The event always stays: it's what changes.
 */
function drawHud(ctx: CanvasRenderingContext2D, snap: Snapshot, viewport: Viewport): void {
  ctx.font = '12px system-ui, -apple-system, sans-serif'
  ctx.textBaseline = 'bottom'
  const y = viewport.offsetY - 6
  const available = snap.width * viewport.scale
  const tone = snap.eventLabel === null ? null : toneOf(climateOf(snap.foodFactor))
  const event = snap.eventLabel === null ? '' : `${snap.eventLabel} (food ×${snap.foodFactor})`
  const eventWidth = event ? ctx.measureText(SEPARATOR + event).width + (tone ? 13 : 0) : 0

  const parts = hudParts(snap)
  let text = parts.join(SEPARATOR)
  while (parts.length > 1 && ctx.measureText(text).width + eventWidth > available) {
    parts.pop()
    text = parts.join(SEPARATOR)
  }

  let x = viewport.offsetX
  ctx.fillStyle = COLORS.hud
  if (!event) {
    ctx.fillText(text, x, y)
    return
  }
  text += SEPARATOR
  ctx.fillText(text, x, y)
  x += ctx.measureText(text).width
  if (tone) {
    ctx.beginPath()
    ctx.arc(x + 4, y - 7, 4, 0, TAU)
    ctx.fillStyle = toneColor(tone.tone)
    ctx.fill()
    ctx.fillStyle = COLORS.hud
    x += 13
  }
  ctx.fillText(event, x, y)
}
