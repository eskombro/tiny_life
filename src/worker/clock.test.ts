import { describe, expect, it } from 'vitest'
import { FixedStepClock } from './clock.ts'

/** Simulate a display refreshing at `hz` for `seconds`, and count the ticks the clock hands out. */
function ticksOver(clock: FixedStepClock, hz: number, seconds: number): number {
  let total = 0
  for (let frame = 0; frame <= hz * seconds; frame++) total += clock.advance((frame * 1000) / hz)
  return total
}

describe('FixedStepClock', () => {
  it('runs no ticks on the very first frame', () => {
    expect(new FixedStepClock(60, 10).advance(1234)).toBe(0)
  })

  it('runs the same number of ticks per second on 60 Hz and 120 Hz displays', () => {
    expect(ticksOver(new FixedStepClock(60, 10), 60, 10)).toBe(600)
    expect(ticksOver(new FixedStepClock(60, 10), 120, 10)).toBe(600)
  })

  it('runs several ticks per frame when the display is slower than the simulation', () => {
    expect(ticksOver(new FixedStepClock(60, 10), 30, 10)).toBe(600)
  })

  it('carries leftover time to the next frame instead of losing it', () => {
    const clock = new FixedStepClock(10, 10) // one tick every 100 ms
    clock.advance(0)
    expect(clock.advance(150)).toBe(1) // 50 ms left over…
    expect(clock.advance(200)).toBe(1) // …plus 50 ms = one more tick
  })

  it('caps ticks per frame and drops the backlog after a long pause', () => {
    const clock = new FixedStepClock(60, 5)
    clock.advance(0)
    expect(clock.advance(60_000)).toBe(5) // a minute in a background tab: not 3600 ticks
    expect(clock.advance(60_000 + 1000 / 60)).toBe(1) // and back to normal right after
  })
})
