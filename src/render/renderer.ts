/**
 * Draws the world on a Canvas 2D context. Reads simulation data, never changes it.
 *
 * Three coordinate spaces:
 *   - world units:    what the engine uses (e.g. 1000 × 700)
 *   - CSS pixels:     the canvas's size on the page
 *   - device pixels:  the canvas's real resolution = CSS pixels × devicePixelRatio (2 on Retina)
 * We draw the world in world units and let a transform scale everything to device pixels.
 */

import type { Organism, World } from '../sim/world.ts'

const TAU = Math.PI * 2

const COLORS = {
  background: '#0b0f14',
  dish: '#111821',
  dishEdge: '#1e2a36',
  foodHalo: 'rgba(130, 230, 150, 0.14)',
  food: '#9be8ae',
  nucleus: '#0b0f14',
  hud: '#7d8b96',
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

export function drawWorld(ctx: CanvasRenderingContext2D, world: World, viewport: Viewport, dpr: number): void {
  const { width, height } = world.config

  // 1. Clear the whole canvas, in raw device pixels.
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = COLORS.background
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)

  // 2. Switch to world units: one transform maps world -> CSS pixels -> device pixels.
  const s = viewport.scale * dpr
  ctx.setTransform(s, 0, 0, s, viewport.offsetX * dpr, viewport.offsetY * dpr)

  drawDish(ctx, width, height)
  drawFood(ctx, world)
  for (const org of world.organisms) drawOrganism(ctx, org, world.config.organismRadius)

  // 3. Back to screen space (CSS pixels) for text, so it stays the same size whatever the zoom.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  drawHud(ctx, world, viewport)
}

/** The "petri dish": the world's area, slightly lighter than the background. */
function drawDish(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.beginPath()
  ctx.roundRect(0, 0, width, height, 12)
  ctx.fillStyle = COLORS.dish
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = COLORS.dishEdge
  ctx.stroke()
}

/**
 * All pellets are drawn as ONE path per layer: one fill() call for hundreds of circles is far
 * cheaper than one call each. moveTo() before each arc() stops the path joining circles with lines.
 */
function drawFood(ctx: CanvasRenderingContext2D, world: World): void {
  const layers: [radius: number, color: string][] = [
    [FOOD_RADIUS * 2.4, COLORS.foodHalo],
    [FOOD_RADIUS, COLORS.food],
  ]
  for (const [radius, color] of layers) {
    ctx.beginPath()
    for (const f of world.food) {
      ctx.moveTo(f.x + radius, f.y)
      ctx.arc(f.x, f.y, radius, 0, TAU)
    }
    ctx.fillStyle = color
    ctx.fill()
  }
}

/**
 * An organism: a body tinted by its hue gene, a tail whose length shows its speed trait,
 * and a nucleus facing where it is heading. It fades as it starves.
 */
function drawOrganism(ctx: CanvasRenderingContext2D, org: Organism, radius: number): void {
  const { x, y, heading, traits } = org
  const hue = traits.hue
  const r = radius
  const dx = Math.cos(heading)
  const dy = Math.sin(heading)

  // "Fullness": energy relative to what it needs to reproduce. Starving organisms fade out.
  const fullness = Math.min(1, Math.max(0, org.energy / traits.reproductionThreshold))
  ctx.globalAlpha = 0.25 + 0.75 * fullness

  // Tail: longer for faster organisms (speed trait 0.5–3 -> 0.6r–2.4r).
  const tail = r * (0.6 + 0.6 * traits.speed)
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

function drawHud(ctx: CanvasRenderingContext2D, world: World, viewport: Viewport): void {
  ctx.font = '12px system-ui, -apple-system, sans-serif'
  ctx.fillStyle = COLORS.hud
  ctx.textBaseline = 'bottom'
  const text = `tick ${world.tick}   ·   ${world.organisms.length} organisms   ·   ${world.food.length} food`
  ctx.fillText(text, viewport.offsetX, viewport.offsetY - 6)
}
