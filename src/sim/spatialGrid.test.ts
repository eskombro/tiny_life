import { describe, expect, it } from 'vitest'
import { Rng } from './rng.ts'
import { SpatialGrid, type Positioned } from './spatialGrid.ts'

/** The obvious, slow, obviously-correct answer: check everything. The grid must agree with it. */
function bruteForceNearest<T extends Positioned>(items: T[], x: number, y: number, maxRadius: number): T | null {
  let nearest: T | null = null
  let nearestDist2 = maxRadius * maxRadius
  for (const item of items) {
    const dist2 = (item.x - x) ** 2 + (item.y - y) ** 2
    if (dist2 < nearestDist2) {
      nearest = item
      nearestDist2 = dist2
    }
  }
  return nearest
}

describe('SpatialGrid', () => {
  it('finds nothing in an empty grid', () => {
    expect(new SpatialGrid(100, 100, 10).nearest(50, 50, 30)).toBeNull()
  })

  it('finds an item in a neighbouring cell, and ignores one beyond the radius', () => {
    const grid = new SpatialGrid<Positioned>(100, 100, 10)
    const near = { x: 55, y: 50 } // different cell from the query point (45, 50)
    const far = { x: 90, y: 90 }
    grid.insert(near)
    grid.insert(far)
    expect(grid.nearest(45, 50, 20)).toBe(near)
    expect(grid.nearest(45, 50, 5)).toBeNull()
  })

  it('handles points on and beyond the edges', () => {
    const grid = new SpatialGrid<Positioned>(100, 100, 10)
    const corner = { x: 100, y: 100 } // exactly on the far edge
    grid.insert(corner)
    expect(grid.nearest(99, 99, 5)).toBe(corner)
    expect(grid.nearest(-3, -3, 5)).toBeNull() // search area partly outside the world
  })

  it('forgets removed items, and refuses to remove unknown ones', () => {
    const grid = new SpatialGrid<Positioned>(100, 100, 10)
    const item = { x: 20, y: 20 }
    grid.insert(item)
    grid.remove(item)
    expect(grid.nearest(20, 20, 10)).toBeNull()
    expect(() => grid.remove(item)).toThrow()
  })

  it('agrees with brute force on 2,000 random queries (various cell sizes and radii)', () => {
    const rng = Rng.fromSeed(1)
    for (const cellSize of [7, 25, 60, 200]) {
      const grid = new SpatialGrid<Positioned>(1000, 700, cellSize)
      const items = Array.from({ length: 300 }, () => ({ x: rng.range(0, 1000), y: rng.range(0, 700) }))
      items.forEach((item) => grid.insert(item))
      for (let q = 0; q < 500; q++) {
        const [x, y, r] = [rng.range(-50, 1050), rng.range(-50, 750), rng.range(1, 150)]
        expect(grid.nearest(x, y, r)).toBe(bruteForceNearest(items, x, y, r))
      }
    }
  })
})
