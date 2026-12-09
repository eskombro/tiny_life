/** Small numeric helpers shared by the engine. */

/**
 * Fold any number back into [0, 1] by bouncing off the edges, like light between two mirrors:
 *   1.2 -> 0.8,  -0.3 -> 0.3,  2.5 -> 0.5
 * Values near an edge stay near it, without piling up exactly on it (as clamping would).
 */
export function reflect01(x: number): number {
  const m = ((x % 2) + 2) % 2 // position within one "there and back" cycle, in [0, 2)
  return m > 1 ? 2 - m : m
}

/**
 * The signed shortest turn from angle `from` to angle `to`, in radians, within [-π, π).
 * Angles wrap around, so from 350° to 10° is +20°, not -340°. Works for any input angles,
 * even ones that have drifted far beyond 2π.
 */
export function angleDiff(to: number, from: number): number {
  const TAU = 2 * Math.PI
  return ((((to - from + Math.PI) % TAU) + TAU) % TAU) - Math.PI
}

/** Limit x to the range [min, max]. */
export function clamp(x: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, x))
}

/**
 * Wrap any number into [0, 1) like an angle on a circle:
 *   1.2 -> 0.2,  -0.3 -> 0.7
 */
export function wrap01(x: number): number {
  return ((x % 1) + 1) % 1
}
