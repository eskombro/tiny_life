import { describe, expect, it } from 'vitest'
import { fitWorld, screenToWorld, worldToScreen } from './viewport.ts'

const POINTS = [[0, 0], [1000, 700], [1000, 0], [0, 700], [123.4, 567.8]]

describe('fitWorld', () => {
  it('fits and centres the world, keeping its aspect ratio', () => {
    const v = fitWorld(800, 600, 1000, 700, { padding: 0 })
    expect(v.scale).toBe(0.8)
    expect([v.width, v.height]).toEqual([800, 560])
    expect([v.left, v.top]).toEqual([0, 20])
  })

  it('turned, puts the world on its side: a landscape world becomes tall', () => {
    const v = fitWorld(390, 800, 1000, 700, { padding: 0, rotate: true })
    expect(v.height).toBeGreaterThan(v.width)
    expect(v.width).toBeCloseTo(700 * v.scale)
  })

  it('turned, makes a landscape world bigger on a portrait phone', () => {
    const straight = fitWorld(390, 750, 1000, 700)
    const turned = fitWorld(390, 750, 1000, 700, { rotate: true })
    expect(turned.scale / straight.scale).toBeGreaterThan(1.3)
  })
})

describe('screen ↔ world', () => {
  for (const rotate of [false, true]) {
    it(`screenToWorld undoes worldToScreen (${rotate ? 'turned' : 'straight'})`, () => {
      const v = fitWorld(390, 750, 1000, 700, { rotate })
      for (const [x, y] of POINTS) {
        const s = worldToScreen(v, x, y)
        const back = screenToWorld(v, s.x, s.y)
        expect(back.x).toBeCloseTo(x, 9)
        expect(back.y).toBeCloseTo(y, 9)
      }
    })

    it(`maps the world's corners onto the dish's rectangle (${rotate ? 'turned' : 'straight'})`, () => {
      const v = fitWorld(390, 750, 1000, 700, { rotate })
      for (const [x, y] of POINTS.slice(0, 4)) {
        const s = worldToScreen(v, x, y)
        expect([v.left, v.left + v.width].some((edge) => Math.abs(s.x - edge) < 1e-9)).toBe(true)
        expect([v.top, v.top + v.height].some((edge) => Math.abs(s.y - edge) < 1e-9)).toBe(true)
      }
    })
  }

  it('turns clockwise: the world origin goes to the top-right corner, x runs down', () => {
    const v = fitWorld(390, 750, 1000, 700, { rotate: true })
    const origin = worldToScreen(v, 0, 0)
    expect(origin.x).toBeCloseTo(v.left + v.width)
    expect(origin.y).toBeCloseTo(v.top)
    expect(worldToScreen(v, 10, 0).y).toBeGreaterThan(origin.y)
  })
})

describe('fitWorld headroom', () => {
  it('keeps the band above the dish free and centres the dish in what is left', () => {
    // Limited by height: 400 - 2·10 - 20 = 360 px for 700 units.
    const v = fitWorld(2000, 400, 1000, 700, { padding: 10, headroom: 20 })
    expect(v.scale).toBeCloseTo(360 / 700)
    expect(v.top).toBeCloseTo(30)
    expect(v.top + v.height).toBeCloseTo(390)
  })

  it('changes nothing by default', () => {
    expect(fitWorld(800, 600, 1000, 700)).toEqual(fitWorld(800, 600, 1000, 700, { headroom: 0 }))
  })
})
