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
}

export function drawWorld(
  ctx: CanvasRenderingContext2D,
  snap: Snapshot,
  viewport: Viewport,
  dpr: number,
  options: DrawOptions = {},
): void {
  const { selectedId = null, climate = climateOf(snap.foodFactor) } = options
  const { width, height } = snap

  // 1. Clear the whole canvas, in raw device pixels.
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = COLORS.background
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)

  // 2. Switch to world units: one transform maps world -> CSS pixels -> device pixels.
  const s = viewport.scale * dpr
  ctx.setTransform(s, 0, 0, s, viewport.offsetX * dpr, viewport.offsetY * dpr)

  drawDish(ctx, width, height, climate)
  drawFood(ctx, snap)
  for (let n = 0; n < snap.organismCount; n++) drawOrganism(ctx, snap.organisms, n * ORG.stride, snap.organismRadius)
  if (selectedId !== null) drawSelection(ctx, snap, selectedId, viewport.scale)

  // 3. Back to screen space (CSS pixels) for text, so it stays the same size whatever the zoom.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  drawHud(ctx, snap, viewport)
}

/**
 * The "petri dish": the world's area, slightly lighter than the background, tinted by the climate:
 * barely in the middle (organisms must stay the most visible thing), more along the rim.
 */
function drawDish(ctx: CanvasRenderingContext2D, width: number, height: number, climate: number): void {
  ctx.beginPath()
  ctx.roundRect(0, 0, width, height, 12)
  ctx.fillStyle = tint(COLORS.dish, climate, 0.08)
  ctx.fill()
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
 * An organism: a body tinted by its hue gene, a tail whose length shows its speed trait,
 * and a nucleus facing where it is heading. It fades as it starves.
 */
function drawOrganism(ctx: CanvasRenderingContext2D, orgs: Float64Array, row: number, radius: number): void {
  const x = orgs[row + ORG.x]
  const y = orgs[row + ORG.y]
  const heading = orgs[row + ORG.heading]
  const hue = orgs[row + ORG.hue]
  const speed = orgs[row + ORG.speed]
  const r = radius
  const dx = Math.cos(heading)
  const dy = Math.sin(heading)

  // "Fullness": energy relative to what it needs to reproduce. Starving organisms fade out.
  const fullness = Math.min(1, Math.max(0, orgs[row + ORG.energy] / orgs[row + ORG.reproductionThreshold]))
  ctx.globalAlpha = 0.25 + 0.75 * fullness

  // Tail: longer for faster organisms (speed trait 0.5–3 -> 0.6r–2.4r).
  const tail = r * (0.6 + 0.6 * speed)
  ctx.beginPath()
  ctx.moveTo(x - dx * r * 0.6, y - dy * r * 0.6)
  ctx.lineTo(x - dx * (r + tail), y - dy * (r + tail))
  ctx.lineWidth = 1.6
  ctx.lineCap = 'round'
  ctx.strokeStyle = `hsl(${hue} 70% 60% / 0.7)`
  ctx.stroke()

  // Membrane halo.
  ctx.beginPath()
  ctx.arc(x, y, r * 1.45, 0, TAU)
  ctx.fillStyle = `hsl(${hue} 70% 55% / 0.18)`
  ctx.fill()

  // Body.
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.fillStyle = `hsl(${hue} 75% 62%)`
  ctx.fill()

  // Nucleus, pushed towards the heading so you can see where it is going.
  ctx.beginPath()
  ctx.arc(x + dx * r * 0.4, y + dy * r * 0.4, r * 0.35, 0, TAU)
  ctx.fillStyle = COLORS.nucleus
  ctx.fill()

  ctx.globalAlpha = 1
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

/**
 * The line of text above the dish. The current event gets a dot in its climate's tone: text stays in
 * the text colour (readable whatever the tone), the dot carries the meaning.
 */
function drawHud(ctx: CanvasRenderingContext2D, snap: Snapshot, viewport: Viewport): void {
  ctx.font = '12px system-ui, -apple-system, sans-serif'
  ctx.fillStyle = COLORS.hud
  ctx.textBaseline = 'bottom'
  const y = viewport.offsetY - 6
  let x = viewport.offsetX
  let text = `seed ${snap.seed}   ·   tick ${snap.tick}   ·   ${snap.organismCount} organisms   ·   ${snap.foodCount} food`
  if (snap.eventLabel === null) {
    ctx.fillText(text, x, y)
    return
  }
  text += '   ·   '
  ctx.fillText(text, x, y)
  x += ctx.measureText(text).width
  const tone = toneOf(climateOf(snap.foodFactor))
  if (tone) {
    ctx.beginPath()
    ctx.arc(x + 4, y - 7, 4, 0, TAU)
    ctx.fillStyle = toneColor(tone.tone)
    ctx.fill()
    ctx.fillStyle = COLORS.hud
    x += 13
  }
  ctx.fillText(`${snap.eventLabel} (food ×${snap.foodFactor})`, x, y)
}
