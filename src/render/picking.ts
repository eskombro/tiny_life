/**
 * "Which organism is under the mouse?" Answered on the page, from the latest snapshot: it already
 * holds every position, so there's no need to ask the worker (and wait for its answer).
 */

import { ORG, type Snapshot } from '../sim/snapshot.ts'
import type { Viewport } from './renderer.ts'

/**
 * The inverse of the renderer's transform. Drawing maps world → screen with
 *   screen = offset + world × scale
 * so a click maps back with
 *   world = (screen − offset) / scale
 * (`x`, `y` in CSS pixels relative to the canvas, e.g. a mouse event's offsetX / offsetY.)
 */
export function screenToWorld(viewport: Viewport, x: number, y: number): { x: number; y: number } {
  return {
    x: (x - viewport.offsetX) / viewport.scale,
    y: (y - viewport.offsetY) / viewport.scale,
  }
}

/**
 * The id of the organism closest to (x, y) in world units, if it lies within `maxDistance`;
 * otherwise null. Compares squared distances (no square root needed to find the smallest).
 */
export function findOrganismAt(snap: Snapshot, x: number, y: number, maxDistance: number): number | null {
  let bestId: number | null = null
  let bestDistSq = maxDistance * maxDistance
  for (let n = 0; n < snap.organismCount; n++) {
    const row = n * ORG.stride
    const dx = snap.organisms[row + ORG.x] - x
    const dy = snap.organisms[row + ORG.y] - y
    const distSq = dx * dx + dy * dy
    if (distSq <= bestDistSq) {
      bestDistSq = distSq
      bestId = snap.organisms[row + ORG.id]
    }
  }
  return bestId
}

/**
 * How far from an organism a click still counts, in CSS pixels on screen. Organisms MOVE: at 1× an
 * evolved one covers ~90 px per second, so by the time a hand has aimed and pressed, its target has
 * drifted several pixels. A generous reach is safe because the closest organism always wins: it
 * never selects the wrong one when a closer one exists.
 */
export const PICK_REACH_PX = 20

/** The same for a finger: bigger and blunter than a mouse pointer, and it hides what it touches. */
export const PICK_REACH_TOUCH_PX = 28

/** A reach in screen pixels, in world units (and never less than a little more than the body itself). */
export function pickRadius(snap: Snapshot, viewport: Viewport, reachPx = PICK_REACH_PX): number {
  return Math.max(snap.organismRadius * 2, reachPx / viewport.scale)
}
