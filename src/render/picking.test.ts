import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../sim/config.ts'
import { ORG, takeSnapshot } from '../sim/snapshot.ts'
import { createWorld } from '../sim/world.ts'
import { PICK_REACH_PX, findOrganismAt, pickRadius, screenToWorld } from './picking.ts'
import { fitWorld } from './renderer.ts'

describe('screenToWorld', () => {
  it('undoes the renderer’s transform (world → screen → world)', () => {
    const viewport = fitWorld(800, 600, 1000, 700)
    for (const [wx, wy] of [[0, 0], [1000, 700], [123.4, 567.8]]) {
      const sx = viewport.offsetX + wx * viewport.scale // what the renderer does
      const sy = viewport.offsetY + wy * viewport.scale
      const back = screenToWorld(viewport, sx, sy)
      expect(back.x).toBeCloseTo(wx, 9)
      expect(back.y).toBeCloseTo(wy, 9)
    }
  })
})

describe('findOrganismAt', () => {
  const snap = takeSnapshot(createWorld(DEFAULT_CONFIG, 1))
  const at = (n: number) => ({
    id: snap.organisms[n * ORG.stride + ORG.id],
    x: snap.organisms[n * ORG.stride + ORG.x],
    y: snap.organisms[n * ORG.stride + ORG.y],
  })

  it('finds an organism when clicking right on it, or near it', () => {
    const { id, x, y } = at(7)
    expect(findOrganismAt(snap, x, y, 5)).toBe(id)
    expect(findOrganismAt(snap, x + 3, y - 2, 5)).toBe(id)
  })

  it('finds nothing when the click is farther than maxDistance from every organism', () => {
    // A point outside the world is far from everyone.
    expect(findOrganismAt(snap, -1000, -1000, 5)).toBeNull()
  })

  it('picks the closest when several are within reach', () => {
    // Hand-built snapshot: three organisms on a line, at x = 0, 10 and 30.
    const scene = { ...snap, organismCount: 3, organisms: new Float64Array(3 * ORG.stride) }
    ;[0, 10, 30].forEach((x, n) => {
      scene.organisms[n * ORG.stride + ORG.id] = 100 + n
      scene.organisms[n * ORG.stride + ORG.x] = x
    })
    expect(findOrganismAt(scene, 4, 0, 50)).toBe(100) // 4 from the first, 6 from the second
    expect(findOrganismAt(scene, 6, 0, 50)).toBe(101) // 6 from the first, 4 from the second
    expect(findOrganismAt(scene, 25, 0, 50)).toBe(102)
  })
})

describe('pickRadius', () => {
  it('reaches PICK_REACH_PX on screen, whatever the zoom', () => {
    const snap = takeSnapshot(createWorld(DEFAULT_CONFIG, 1))
    const zoomedOut = { scale: 0.1, offsetX: 0, offsetY: 0 }
    expect(pickRadius(snap, zoomedOut) * zoomedOut.scale).toBeCloseTo(PICK_REACH_PX)
    const zoomedIn = { scale: 100, offsetX: 0, offsetY: 0 } // the body itself is bigger than the reach
    expect(pickRadius(snap, zoomedIn)).toBe(snap.organismRadius * 2)
  })
})
