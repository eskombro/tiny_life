/**
 * How big an organism is drawn for its age (D30): born small, growing up quickly, then slowly to the
 * end of its life. A factor on its drawn size; presentation only: the physical radius (eating,
 * reproduction, everything in the simulation) never changes with age.
 *
 *   size
 *   1.1 |                                      ________________
 *   1.0 |                 _________-------‾‾‾‾‾
 *       |            _-‾‾
 *       |        _-‾                 childhood: from BIRTH_SIZE to 1, easing out (fast, then gently),
 *   0.5 |____-‾‾                     over the first CHILDHOOD of the lifespan; then up to OLD_SIZE
 *       +----+-----------------------------------------------+ age / lifespan
 *       0   0.2                                              1
 *
 * Measured against the lifespan (config.maxAge), not in ticks, so a longer-lived world simply has
 * longer childhoods.
 */

/** Size at birth, relative to an adult's. */
export const BIRTH_SIZE = 0.5
/** The share of the lifespan it takes to reach adult size. */
export const CHILDHOOD = 0.2
/** Size at the end of a life: adults keep growing a little. */
export const OLD_SIZE = 1.1

/** The size factor for an organism `age` ticks old in a world where organisms live `maxAge` ticks. */
export function growth(age: number, maxAge: number): number {
  const life = maxAge > 0 ? Math.min(1, Math.max(0, age / maxAge)) : 1
  if (life < CHILDHOOD) {
    const t = life / CHILDHOOD
    const eased = 1 - (1 - t) * (1 - t) // ease out: grows fastest just after birth
    return BIRTH_SIZE + (1 - BIRTH_SIZE) * eased
  }
  return 1 + (OLD_SIZE - 1) * ((life - CHILDHOOD) / (1 - CHILDHOOD))
}
