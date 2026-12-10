/**
 * What the HUD line above the dish says, given how much room there is (D29). Pure: it measures text
 * through a function it is given, so it can be tested without a canvas.
 *
 *     tick 12,345   ·   214 organisms   ·   3 predators   ·   612 food   ·   seed 8812   ·   ● Famine (food ×0.2)
 *
 * The predators part shows only while there are some.
 *
 * When the line doesn't fit, it gives way in order of importance:
 *   1. the seed, then the food, then the predators, then the organisms are dropped (the tick stays);
 *   2. the event loses its "(food ×0.2)" (the dot still shows the climate);
 *   3. whatever is left is cut with "…".
 *
 * Steady: which parts fit is decided from STAND-IN numbers (each digit a "0", counts at least 3 digits
 * wide, the tick at least 5), not the live ones. Digits in a proportional font differ in width, so
 * deciding from live numbers made parts blink in and out as counts changed (99 → 100, 1 → 8). The
 * stand-ins only change when a number gains a digit past those minimums: rarely, and the tick only
 * ever grows.
 */

export interface HudInput {
  tick: number
  organismCount: number
  predatorCount: number
  foodCount: number
  seed: number
  /** The current event's label (e.g. "Famine"), or null in normal conditions. */
  eventLabel: string | null
  foodFactor: number
}

export interface HudLine {
  /** The stats part, ending with the separator when an event follows. */
  text: string
  /** The event, or '' if none. */
  event: string
}

export const SEPARATOR = '   ·   '
/** Room taken by the event's climate dot (drawn between the stats and the event). */
export const DOT_WIDTH = 13
const ELLIPSIS = '…'

const count = new Intl.NumberFormat('en')

/** A number as shown, and its stand-in for measuring: every digit a 0, at least `digits` digits long. */
function shown(n: number, digits: number): [text: string, standIn: string] {
  const text = count.format(n)
  const standIn = count.format(Math.max(n, 10 ** (digits - 1))).replace(/\d/g, '0')
  return [text, standIn]
}

export function layoutHud(input: HudInput, available: number, measure: (text: string) => number): HudLine {
  const [tick, tickStandIn] = shown(input.tick, 5)
  const [orgs, orgsStandIn] = shown(input.organismCount, 3)
  const [food, foodStandIn] = shown(input.foodCount, 3)
  const [preds, predsStandIn] = shown(input.predatorCount, 1)
  const predator = input.predatorCount === 1 ? 'predator' : 'predators'
  const parts = [`tick ${tick}`, `${orgs} organisms`, `${preds} ${predator}`, `${food} food`, `seed ${input.seed}`]
  const standIns = [`tick ${tickStandIn}`, `${orgsStandIn} organisms`, `${predsStandIn} predators`, `${foodStandIn} food`, `seed ${input.seed}`]
  if (input.predatorCount === 0) {
    parts.splice(2, 1)
    standIns.splice(2, 1)
  }

  const hasEvent = input.eventLabel !== null
  const events = hasEvent ? [`${input.eventLabel} (food ×${input.foodFactor})`, input.eventLabel as string] : ['']
  const eventRoom = (event: string) => (event ? measure(SEPARATOR) + DOT_WIDTH + measure(event) : 0)

  // 1. Drop stats from the end until the line (with the full event) fits.
  let kept = parts.length
  while (kept > 1 && measure(standIns.slice(0, kept).join(SEPARATOR)) + eventRoom(events[0]) > available) kept--
  // 2. Still too long: the short event.
  let event = events[0]
  if (hasEvent && measure(standIns.slice(0, kept).join(SEPARATOR)) + eventRoom(event) > available) event = events[1]

  let text = parts.slice(0, kept).join(SEPARATOR)
  // 3. Still too long: cut, the event first (it's the end of the line), then the stats.
  if (event) {
    const room = available - measure(text) - measure(SEPARATOR) - DOT_WIDTH
    event = cut(event, room, measure)
    if (event) text += SEPARATOR
  }
  if (!event) text = cut(text, available, measure)
  return { text, event }
}

/** `text`, cut with "…" to fit `room`; '' if not even one letter and the "…" fit. */
function cut(text: string, room: number, measure: (text: string) => number): string {
  if (measure(text) <= room) return text
  for (let n = text.length - 1; n > 0; n--) {
    const shorter = text.slice(0, n).trimEnd() + ELLIPSIS
    if (measure(shorter) <= room) return shorter
  }
  return ''
}
