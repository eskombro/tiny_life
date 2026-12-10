import { describe, expect, it } from 'vitest'
import { DOT_WIDTH, SEPARATOR, layoutHud, type HudInput } from './hud.ts'

/** A fake font: every character 6 px wide, so widths are easy to reason about. */
const measure = (text: string) => text.length * 6

const BASE: HudInput = { tick: 12345, organismCount: 214, predatorCount: 0, foodCount: 612, seed: 8812, eventLabel: null, foodFactor: 1 }
const width = (line: { text: string; event: string }) =>
  measure(line.text) + (line.event ? DOT_WIDTH + measure(line.event) : 0)

describe('layoutHud', () => {
  it('shows everything when there is room', () => {
    const line = layoutHud(BASE, 2000, measure)
    expect(line.text).toBe(['tick 12,345', '214 organisms', '612 food', 'seed 8812'].join(SEPARATOR))
    expect(line.event).toBe('')
  })

  it('shows predators after the organisms while there are any, in the singular for one', () => {
    const parts = (predatorCount: number) => layoutHud({ ...BASE, predatorCount }, 2000, measure).text.split(SEPARATOR)
    expect(parts(3)).toEqual(['tick 12,345', '214 organisms', '3 predators', '612 food', 'seed 8812'])
    expect(parts(1)[2]).toBe('1 predator')
    expect(parts(0)).toEqual(['tick 12,345', '214 organisms', '612 food', 'seed 8812'])
  })

  it('drops predators after the food, before the organisms', () => {
    const line = (w: number) => layoutHud({ ...BASE, predatorCount: 3 }, w, measure).text.split(SEPARATOR)
    const widths = [2000, 1000, 400, 330, 260, 200, 100]
    const lengths = widths.map((w) => line(w).length)
    expect([...new Set(lengths)]).toEqual([5, 4, 3, 2, 1]) // every step down the list, none skipped
    expect(line(330)).toEqual(['tick 12,345', '214 organisms', '3 predators'])
  })

  it('drops the seed, then the food, then the organisms', () => {
    // Stand-in widths (6 px a character): all four parts 372 px, three 276, two 186, the tick alone 66.
    const texts = [360, 250, 150].map((w) => layoutHud(BASE, w, measure).text)
    expect(texts[0]).not.toContain('seed')
    expect(texts[0]).toContain('food')
    expect(texts[1]).not.toContain('food')
    expect(texts[1]).toContain('organisms')
    expect(texts[2]).toBe('tick 12,345')
  })

  it('never goes past the room it has, even with an event', () => {
    const famine = { ...BASE, eventLabel: 'Famine', foodFactor: 0.2 }
    for (let w = 40; w <= 700; w += 7) {
      expect(width(layoutHud(BASE, w, measure))).toBeLessThanOrEqual(w)
      expect(width(layoutHud(famine, w, measure))).toBeLessThanOrEqual(w)
    }
  })

  it('shortens the event before cutting it', () => {
    const famine = { ...BASE, eventLabel: 'Famine', foodFactor: 0.2 }
    const full = layoutHud(famine, 2000, measure)
    expect(full.event).toBe('Famine (food ×0.2)')
    const tight = layoutHud(famine, measure('tick 00,000' + SEPARATOR + 'Famine') + DOT_WIDTH + 5, measure)
    expect(tight.event).toBe('Famine')
    expect(tight.text).toBe('tick 12,345' + SEPARATOR)
  })

  it("doesn't change what it shows as the numbers change (no blinking)", () => {
    const w = 400
    const shown = (organismCount: number, foodCount: number) => layoutHud({ ...BASE, organismCount, foodCount }, w, measure).text.split(SEPARATOR).length
    const counts = [shown(9, 9), shown(99, 99), shown(100, 100), shown(999, 999), shown(1, 1)]
    expect(new Set(counts).size).toBe(1)
  })
})
