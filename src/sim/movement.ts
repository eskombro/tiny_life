/**
 * How anything that swims in the dish moves: organisms and predators share these rules, so a
 * predator turns, slows and bounces exactly like its prey.
 */

import { angleDiff, clamp } from './math.ts'

/** Whatever has a place and a heading. Organisms and predators both fit. */
export interface Mover {
  x: number
  y: number
  /** Direction of travel in radians (0 = right, π/2 = down: canvas y grows downwards). */
  heading: number
}

/**
 * The shortest stride while turning towards a target, as a share of the full one: what's left when
 * the target is beside or behind (D40). Not zero, so a mover pivots on a small circle, never on the spot.
 */
const MIN_TURNING_STRIDE = 0.1

/**
 * Turn towards (tx, ty), at most `maxTurn` radians, and return how far to move this tick.
 *
 * Slow down to turn (D40): the further the target still is off the new heading, the shorter the
 * stride (cosine: full ahead, nearly nothing beside or behind). Without this a fast mover's turning
 * circle (stride / maxTurn) can be wider than its reach, so a target beside it could only be circled.
 * Never overshoots: a target closer than the stride is reached exactly.
 */
export function steerTowards(mover: Mover, tx: number, ty: number, stride: number, maxTurn: number): number {
  const dx = tx - mover.x
  const dy = ty - mover.y
  const bearing = Math.atan2(dy, dx)
  mover.heading += clamp(angleDiff(bearing, mover.heading), -maxTurn, maxTurn)
  const offCourse = Math.abs(angleDiff(bearing, mover.heading))
  const distance = stride * Math.max(MIN_TURNING_STRIDE, Math.cos(offCourse))
  return Math.min(distance, Math.hypot(dx, dy))
}

/**
 * Turn away from (fx, fy), at most `maxTurn` radians, and return how far to move this tick: fleeing.
 * It steers towards a point straight away from the threat, so it obeys the same rules as chasing
 * (turning a full half circle costs a few slow ticks). On top of the threat, it keeps its heading.
 */
export function steerAway(mover: Mover, fx: number, fy: number, stride: number, maxTurn: number): number {
  const dx = mover.x - fx
  const dy = mover.y - fy
  const d = Math.hypot(dx, dy)
  const [ux, uy] = d > 0 ? [dx / d, dy / d] : [Math.cos(mover.heading), Math.sin(mover.heading)]
  // Aim beyond one stride, so steerTowards never shortens the stride for "arriving".
  const aim = stride + 1
  return steerTowards(mover, mover.x + ux * aim, mover.y + uy * aim, stride, maxTurn)
}

/** Move `distance` along the heading, bouncing off the dish's walls. */
export function moveForward(mover: Mover, distance: number, width: number, height: number): void {
  mover.x += Math.cos(mover.heading) * distance
  mover.y += Math.sin(mover.heading) * distance
  bounceOffWalls(mover, width, height)
}

/**
 * Keep a mover inside the world by reflecting it off the edges, like a ball:
 * the position is mirrored back inside and the heading flips on the axis it hit.
 */
function bounceOffWalls(mover: Mover, width: number, height: number): void {
  if (mover.x < 0) {
    mover.x = -mover.x
    mover.heading = Math.PI - mover.heading
  } else if (mover.x > width) {
    mover.x = 2 * width - mover.x
    mover.heading = Math.PI - mover.heading
  }
  if (mover.y < 0) {
    mover.y = -mover.y
    mover.heading = -mover.heading
  } else if (mover.y > height) {
    mover.y = 2 * height - mover.y
    mover.heading = -mover.heading
  }
}
