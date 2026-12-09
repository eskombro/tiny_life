/**
 * Uniform spatial grid: answers "what is near this point?" without checking everything.
 *
 * The world is cut into square cells; each cell lists the items inside it. A query only visits
 * the cells overlapping the search area, so its cost depends on how crowded the neighbourhood is,
 * not on the size of the whole world.
 *
 * Built for items that rarely move (food): insert once, remove once. Moving items would need an
 * update on every move, or a rebuild each tick.
 */

export interface Positioned {
  x: number
  y: number
}

export class SpatialGrid<T extends Positioned> {
  readonly cellSize: number
  private readonly cols: number
  private readonly rows: number
  /** One array per cell, row by row: cell (cx, cy) is cells[cy * cols + cx]. */
  private readonly cells: T[][]

  constructor(width: number, height: number, cellSize: number) {
    this.cellSize = cellSize
    this.cols = Math.max(1, Math.ceil(width / cellSize))
    this.rows = Math.max(1, Math.ceil(height / cellSize))
    this.cells = Array.from({ length: this.cols * this.rows }, () => [])
  }

  insert(item: T): void {
    this.cellAt(item.x, item.y).push(item)
  }

  /** Remove an item. It must not have moved since it was inserted (its cell is found from x, y). */
  remove(item: T): void {
    const cell = this.cellAt(item.x, item.y)
    const index = cell.indexOf(item)
    if (index === -1) throw new Error('SpatialGrid.remove: item not found (did it move since insert?)')
    cell.splice(index, 1)
  }

  /**
   * The nearest item strictly closer than `maxRadius` to (x, y), or null.
   * Visits only the cells overlapping the square [x ± maxRadius] × [y ± maxRadius].
   * Deterministic: cells and items are always visited in the same order.
   */
  nearest(x: number, y: number, maxRadius: number): T | null {
    const minCx = this.col(x - maxRadius)
    const maxCx = this.col(x + maxRadius)
    const minCy = this.row(y - maxRadius)
    const maxCy = this.row(y + maxRadius)

    let nearest: T | null = null
    let nearestDist2 = maxRadius * maxRadius
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (const item of this.cells[cy * this.cols + cx]) {
          const dx = item.x - x
          const dy = item.y - y
          const dist2 = dx * dx + dy * dy
          if (dist2 < nearestDist2) {
            nearest = item
            nearestDist2 = dist2
          }
        }
      }
    }
    return nearest
  }

  private cellAt(x: number, y: number): T[] {
    return this.cells[this.row(y) * this.cols + this.col(x)]
  }

  /** Column of an x coordinate, clamped to the grid (so x === width, or a search past the edge, is fine). */
  private col(x: number): number {
    return Math.min(this.cols - 1, Math.max(0, Math.floor(x / this.cellSize)))
  }

  private row(y: number): number {
    return Math.min(this.rows - 1, Math.max(0, Math.floor(y / this.cellSize)))
  }
}
