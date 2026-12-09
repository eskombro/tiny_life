import { describe, expect, it } from 'vitest'
import { displayHue, organismColor } from './organismColor.ts'

describe('displayHue', () => {
  it('maps the gene onto 140–320°, never red', () => {
    for (let gene = 0; gene <= 360; gene += 5) {
      const hue = displayHue(gene)
      expect(hue).toBeGreaterThanOrEqual(140)
      expect(hue).toBeLessThanOrEqual(320)
    }
  })

  it('folds the circle, so genes on either side of 0° get neighbouring colours', () => {
    expect(displayHue(0)).toBe(140)
    expect(displayHue(180)).toBe(320)
    expect(Math.abs(displayHue(359) - displayHue(1))).toBeLessThan(1)
  })

  it('handles genes outside 0–360', () => {
    expect(displayHue(-10)).toBeCloseTo(displayHue(350))
    expect(displayHue(370)).toBeCloseTo(displayHue(10))
  })
})

describe('organismColor', () => {
  it('is a CSS hsl colour', () => {
    expect(organismColor(90)).toBe('hsl(230.0 62% 46%)')
    expect(organismColor(90, 70)).toBe('hsl(230.0 62% 70%)')
  })
})
