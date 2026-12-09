import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../sim/config.ts'
import { FOOD, ORG, takeSnapshot, type Snapshot } from '../sim/snapshot.ts'
import { createWorld, step } from '../sim/world.ts'
import { blend, Playback, playbackDelay } from './interpolation.ts'

/** A hand-made snapshot: organisms given as [id, x, y, heading]. */
function snap(tick: number, orgs: [number, number, number, number][], seed = 1, food: number[] = []): Snapshot {
  const organisms = new Float64Array(orgs.length * ORG.stride)
  orgs.forEach(([id, x, y, heading], n) => {
    organisms.set([id, x, y, heading], n * ORG.stride) // id, x, y, heading are the first four columns
  })
  return {
    seed, tick, foodFactor: 1, eventLabel: null, width: 100, height: 100, organismRadius: 5, maxAge: 3000, maturity: 0.2,
    organismCount: orgs.length, organisms, foodCount: food.length / FOOD.stride, food: new Float32Array(food),
  }
}

/** [id, x, y, heading] of each organism in a snapshot. */
function rows(s: Snapshot): number[][] {
  const out: number[][] = []
  for (let n = 0; n < s.organismCount; n++) out.push(Array.from(s.organisms.subarray(n * ORG.stride, n * ORG.stride + 4)))
  return out
}

describe('blend', () => {
  it('moves each organism part of the way from a to b', () => {
    const a = snap(10, [[1, 0, 0, 0]])
    const b = snap(12, [[1, 10, 20, 0]])
    expect(rows(blend(a, b, 0.25))).toEqual([[1, 2.5, 5, 0]])
  })

  it('shows newborns where they are in b, and drops the dead', () => {
    const a = snap(10, [[1, 0, 0, 0], [2, 50, 50, 0]]) // 2 dies
    const b = snap(11, [[1, 10, 0, 0], [3, 70, 70, 0]]) // 3 is born
    expect(rows(blend(a, b, 0.5))).toEqual([[1, 5, 0, 0], [3, 70, 70, 0]])
  })

  it('turns the short way round', () => {
    const a = snap(0, [[1, 0, 0, 0.9 * 2 * Math.PI]]) // 324°
    const b = snap(1, [[1, 0, 0, 0.1 * 2 * Math.PI]]) // 36°: +72° through 0°, not −288°
    const heading = blend(a, b, 0.5).organisms[ORG.heading]
    expect(heading).toBeCloseTo(2 * Math.PI) // 360°, i.e. 0°
  })

  it('keeps the food of a, and everything else from b', () => {
    const a = snap(10, [], 1, [1, 1, 2, 2]) // two pellets
    const b = snap(11, [], 1, []) // both eaten
    const out = blend(a, b, 0.5)
    expect(out.foodCount).toBe(2)
    expect(out.tick).toBe(11)
  })

  it('matches real snapshots, births and deaths included', () => {
    const world = createWorld(DEFAULT_CONFIG, 2)
    for (let i = 0; i < 300; i++) step(world)
    const a = takeSnapshot(world)
    for (let i = 0; i < 20; i++) step(world)
    const b = takeSnapshot(world)
    // All the way: b's positions (to rounding), and b's organisms, newborns included.
    const full = blend(a, b, 1)
    expect(full.organismCount).toBe(b.organismCount)
    for (let n = 0; n < b.organismCount; n++) {
      for (const f of [ORG.id, ORG.x, ORG.y]) {
        expect(full.organisms[n * ORG.stride + f]).toBeCloseTo(b.organisms[n * ORG.stride + f], 9)
      }
    }
  })
})

describe('Playback', () => {
  it('shows nothing before the first snapshot, then that snapshot', () => {
    const p = new Playback()
    expect(p.frame(0, 60, false)).toBeNull()
    const first = snap(0, [[1, 0, 0, 0]])
    p.push(first)
    expect(p.frame(16, 60, false)).toBe(first)
  })

  it('moves evenly between snapshots, a little behind the newest', () => {
    const p = new Playback()
    const tps = 30 // ½×: a new tick every other frame
    const xs: number[] = []
    let tick = 0
    p.push(snap(0, [[1, 0, 0, 0]]))
    for (let frame = 0; frame < 240; frame++) {
      const now = frame * (1000 / 60)
      const due = Math.floor((now / 1000) * tps)
      while (tick < due) {
        tick++
        p.push(snap(tick, [[1, tick * 10, 0, 0]])) // moves 10 per tick
      }
      xs.push(p.frame(now, tps, false)!.organisms[ORG.x])
    }
    // Once settled (it starts at the newest snapshot and falls back to its place within ~1 s), every
    // frame moves the same distance: 10 per tick × ½ tick per frame = 5. Without playback, it would
    // be 0, 10, 0, 10…
    const settled = xs.slice(120)
    for (let i = 1; i < settled.length; i++) expect(Math.abs(settled[i] - settled[i - 1] - 5)).toBeLessThan(0.1)
    // And it lags the newest tick by about the playback delay.
    const lag = tick - xs[xs.length - 1] / 10
    expect(Math.abs(lag - playbackDelay(tps))).toBeLessThanOrEqual(playbackDelay(tps) * 0.4 + 0.5)
  })

  it('shows the newest snapshot exactly while paused', () => {
    const p = new Playback()
    p.push(snap(0, [[1, 0, 0, 0]]))
    p.frame(0, 60, false)
    const newest = snap(1, [[1, 10, 0, 0]], 1, [5, 5])
    p.push(newest)
    expect(p.frame(16, 60, true)).toBe(newest)
  })

  it('starts over with a new world', () => {
    const p = new Playback()
    p.push(snap(500, [[1, 0, 0, 0]], 1))
    p.frame(0, 60, false)
    const fresh = snap(0, [[1, 99, 99, 0]], 2)
    p.push(fresh)
    expect(p.frame(16, 60, false)).toBe(fresh)
  })
})
