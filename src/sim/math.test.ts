import { describe, expect, it } from 'vitest'
import { angleDiff, reflect01, wrap01 } from './math.ts'

describe('reflect01', () => {
  it.each([
    [0.4, 0.4], // inside: unchanged
    [1.2, 0.8], // past the top: bounces down
    [-0.3, 0.3], // past the bottom: bounces up
    [2.5, 0.5], // far past: keeps bouncing
    [0, 0],
    [1, 1],
  ])('reflect01(%d) = %d', (input, expected) => {
    expect(reflect01(input)).toBeCloseTo(expected, 10)
  })
})

describe('wrap01', () => {
  it.each([
    [0.4, 0.4],
    [1.2, 0.2], // past the top: comes back at the bottom
    [-0.3, 0.7], // past the bottom: comes back at the top
    [1, 0],
  ])('wrap01(%d) = %d', (input, expected) => {
    expect(wrap01(input)).toBeCloseTo(expected, 10)
  })
})

describe('angleDiff', () => {
  const deg = (d: number) => (d * Math.PI) / 180
  it.each([
    [10, 350, 20], // crossing 0°: +20°, not -340°
    [350, 10, -20],
    [90, 0, 90],
    [0, 90, -90],
    [45, 45 + 720, 0], // headings that drifted many turns away still work
  ])('angleDiff(%d°, %d°) = %d°', (to, from, expected) => {
    expect(angleDiff(deg(to), deg(from))).toBeCloseTo(deg(expected), 10)
  })
})
