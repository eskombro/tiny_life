import { describe, expect, it } from 'vitest'
import { displayHue, displayLightness, organismColor } from './organismColor.ts'

describe('displayHue', () => {
  it('maps the gene onto 45–320°, never red or orange', () => {
    for (let gene = 0; gene <= 360; gene += 5) {
      const hue = displayHue(gene)
      expect(hue).toBeGreaterThanOrEqual(45)
      expect(hue).toBeLessThanOrEqual(320)
    }
  })

  it('folds the circle, so genes on either side of 0° get neighbouring colours', () => {
    expect(displayHue(0)).toBe(45)
    expect(displayHue(180)).toBe(320)
    expect(Math.abs(displayHue(359) - displayHue(1))).toBeLessThan(1)
  })

  it('handles genes outside 0–360', () => {
    expect(displayHue(-10)).toBeCloseTo(displayHue(350))
    expect(displayHue(370)).toBeCloseTo(displayHue(10))
  })
})

describe('displayLightness', () => {
  it('tells apart the genes that share a hue (h and 360 − h): darker first half, lighter second', () => {
    expect(displayHue(90)).toBeCloseTo(displayHue(270))
    expect(displayLightness(90)).toBeLessThan(displayLightness(270))
  })

  it('changes smoothly all the way round, the wrap included', () => {
    for (let gene = 0; gene < 360; gene += 1) {
      expect(Math.abs(displayLightness(gene + 1) - displayLightness(gene))).toBeLessThan(0.25)
    }
  })
})

describe('organismColor', () => {
  it('is a CSS hsl colour', () => {
    expect(organismColor(90)).toBe('hsl(182.5 62% 34.0%)')
    expect(organismColor(90, 70)).toBe('hsl(182.5 62% 70.0%)')
  })
})
