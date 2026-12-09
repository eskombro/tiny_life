/**
 * The "climate" colour language: how the app shows that food is scarce or plentiful right now.
 * One source, used by the dish, the HUD, the chart bands and the scenario's timeline, so the same
 * colour means the same thing everywhere: cool blue = scarce (famine, winter), warm amber = plenty.
 *
 * Everything starts from one number, the CLIMATE, in [-1, 1], derived from the timeline's food
 * factor on a log scale: halving food (×0.5) is as strong a change as doubling it (×2), with
 * opposite signs.
 *
 *     food factor   ×0.25   ×0.5    ×1    ×2    ×4
 *     climate        -1     -0.5     0   +0.5   +1     (clamped beyond)
 */

export type Tone = 'scarce' | 'plenty'

/** The two tones, as RGB. */
export const TONE_RGB: Record<Tone, readonly [number, number, number]> = {
  scarce: [90, 150, 240],
  plenty: [240, 180, 70],
}

/** The climate of a food factor: 0 at ×1, ±1 at ×4 or ×1/4 and beyond. ×0 (no food at all) is -1. */
export function climateOf(foodFactor: number): number {
  if (!(foodFactor > 0)) return -1
  return Math.max(-1, Math.min(1, Math.log2(foodFactor) / 2))
}

/** Which tone a climate has, and how strongly (0–1). Null at exactly 0: normal conditions. */
export function toneOf(climate: number): { tone: Tone; strength: number } | null {
  if (climate === 0) return null
  return { tone: climate < 0 ? 'scarce' : 'plenty', strength: Math.min(1, Math.abs(climate)) }
}

/** A tone as a CSS colour, e.g. for a translucent wash. */
export function toneColor(tone: Tone, alpha = 1): string {
  const [r, g, b] = TONE_RGB[tone]
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/**
 * A base colour (#rrggbb) pulled towards the climate's tone: by `amount` at full strength, less for
 * a milder climate. At climate 0 the base colour comes back unchanged.
 */
export function tint(baseHex: string, climate: number, amount: number): string {
  const t = toneOf(climate)
  if (!t) return baseHex
  const base = [1, 3, 5].map((i) => parseInt(baseHex.slice(i, i + 2), 16))
  const k = amount * t.strength
  const [r, g, b] = base.map((c, i) => Math.round(c + (TONE_RGB[t.tone][i] - c) * k))
  return `rgb(${r}, ${g}, ${b})`
}

/**
 * Move a displayed climate towards its target, smoothly: each frame closes part of the gap, so the
 * dish changes mood over about a second instead of flipping at the event's tick. Frame-rate
 * independent: the same real time gives the same result, whether in 60 small steps or 30 bigger ones.
 * This is presentation only (page-side, real time): the simulation's food factor changes instantly.
 */
export function easeClimate(current: number, target: number, elapsedMs: number, timeConstantMs = 400): number {
  return target + (current - target) * Math.exp(-Math.max(0, elapsedMs) / timeConstantMs)
}
