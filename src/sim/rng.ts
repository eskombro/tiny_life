/**
 * Seeded pseudo-random number generator: the ONLY source of randomness in the simulation.
 *
 * Algorithm: sfc32 ("Small Fast Counting"), 128-bit state, passes PractRand.
 * Seeding:   splitmix32 expands one 32-bit seed into the four state words.
 *
 * All arithmetic is forced to 32-bit integers:
 *   x | 0          -> wrap to signed 32-bit
 *   x >>> 0        -> reinterpret as unsigned 32-bit
 *   Math.imul(a,b) -> 32-bit integer multiply (plain `*` would lose bits as a float)
 */

/** The full internal state. Plain data, so it can be saved, cloned or sent to a Worker. */
export interface RngState {
  a: number
  b: number
  c: number
  d: number
}

/** splitmix32: turns a seed into a well-mixed stream, used only to initialise sfc32. */
function splitmix32(seed: number): () => number {
  let x = seed | 0
  return () => {
    x = (x + 0x9e3779b9) | 0
    let t = x ^ (x >>> 16)
    t = Math.imul(t, 0x21f0aaad)
    t ^= t >>> 15
    t = Math.imul(t, 0x735a2d97)
    t ^= t >>> 15
    return t >>> 0
  }
}

export class Rng {
  private a: number
  private b: number
  private c: number
  private d: number

  private constructor(state: RngState) {
    this.a = state.a
    this.b = state.b
    this.c = state.c
    this.d = state.d
  }

  /** Create a generator from a seed. Same seed => same sequence, forever. */
  static fromSeed(seed: number): Rng {
    const mix = splitmix32(seed)
    const rng = new Rng({ a: mix(), b: mix(), c: mix(), d: mix() })
    // Warm-up: discard a few outputs so similar seeds diverge fully before we use the stream.
    for (let i = 0; i < 12; i++) rng.nextUint32()
    return rng
  }

  /** Restore a generator exactly where a previous one was (see getState). */
  static fromState(state: RngState): Rng {
    return new Rng(state)
  }

  getState(): RngState {
    return { a: this.a, b: this.b, c: this.c, d: this.d }
  }

  /** Core sfc32 step: a uniformly distributed unsigned 32-bit integer. */
  nextUint32(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0
    this.d = (this.d + 1) | 0 // the "counter" that guarantees a minimum period of 2^32
    this.a = this.b ^ (this.b >>> 9)
    this.b = (this.c + (this.c << 3)) | 0
    this.c = (this.c << 21) | (this.c >>> 11)
    this.c = (this.c + t) | 0
    return t >>> 0
  }

  /** Uniform float in [0, 1). */
  float(): number {
    return this.nextUint32() / 4294967296 // 2^32
  }

  /** Uniform float in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.float()
  }

  /**
   * Uniform integer in [min, max) — max is exclusive, like Array.slice.
   * (Tiny bias for huge ranges; irrelevant for ranges far below 2^32.)
   */
  int(min: number, max: number): number {
    return min + Math.floor((max - min) * this.float())
  }

  /** true with probability p. */
  chance(p: number): boolean {
    return this.float() < p
  }

  /**
   * Normally distributed number (Box–Muller transform). Used for mutations:
   * most changes are small, a few are large.
   */
  gaussian(mean = 0, stdDev = 1): number {
    const u1 = 1 - this.float() // in (0, 1], so log(u1) is finite
    const u2 = this.float()
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
    return mean + stdDev * z
  }
}
