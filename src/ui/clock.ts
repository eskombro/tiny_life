/**
 * Fixed-timestep clock: turns real time (milliseconds) into a whole number of simulation ticks.
 *
 * Why: requestAnimationFrame runs at the display's refresh rate (60 Hz, 120 Hz, …). Running one tick
 * per frame would make the simulation run twice as fast on a 120 Hz screen. Instead we accumulate
 * elapsed real time and run as many whole ticks as fit, carrying the remainder to the next frame.
 *
 * Real time lives HERE, in the UI layer. The engine only ever sees whole ticks, so determinism (D3)
 * is untouched: how many ticks run per frame can vary, but each tick is identical.
 */
export class FixedStepClock {
  /** Target simulation rate. Changing it is how the speed control will work. */
  ticksPerSecond: number
  /** Safety cap: never run more than this many ticks in one frame. */
  maxTicksPerFrame: number

  private lastTime: number | null = null
  private accumulated = 0 // ms of real time not yet turned into ticks

  constructor(ticksPerSecond: number, maxTicksPerFrame: number) {
    this.ticksPerSecond = ticksPerSecond
    this.maxTicksPerFrame = maxTicksPerFrame
  }

  /**
   * Call once per frame with the current time in ms (requestAnimationFrame's timestamp).
   * Returns how many ticks the simulation should run this frame.
   */
  advance(now: number): number {
    if (this.lastTime === null) {
      this.lastTime = now // first frame: nothing has elapsed yet
      return 0
    }
    this.accumulated += now - this.lastTime
    this.lastTime = now

    const msPerTick = 1000 / this.ticksPerSecond
    // The tiny epsilon absorbs floating-point error: 1000/60 is not exact, so an accumulator holding
    // "exactly one tick" can be 16.66666666666 instead of 16.666666666667 and would floor to 0.
    let ticks = Math.floor(this.accumulated / msPerTick + 1e-6)
    this.accumulated -= ticks * msPerTick

    if (ticks > this.maxTicksPerFrame) {
      // We fell behind (slow device, or the tab was hidden). Catching up on all the missed ticks
      // would freeze the page, so we drop the backlog: the simulation briefly runs slower than real time.
      ticks = this.maxTicksPerFrame
      this.accumulated = 0
    }
    return ticks
  }
}
