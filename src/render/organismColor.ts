/**
 * An organism's colour, from its hue gene (0–360°, which wraps: 359° and 1° are neighbours).
 *
 * Rules (D27, widened in D48):
 *   - Red is reserved for what needs attention (the selection, changed settings), so organisms only
 *     get hues from 45° to 320°: ochres, greens, teals, blues, violets, magentas. No reds or oranges.
 *   - Neighbouring genes must keep neighbouring colours, since the hue is a lineage marker: related
 *     organisms should look related. Squeezing 360° onto that range linearly would cut the wrap (359°
 *     and 1° would land at opposite ends), so the gene is FOLDED instead: 0° → 45°, 180° → 320°, 360° →
 *     45° again.
 *   - Folding alone gives two genes (h and 360 − h) the same hue, so lightness tells the two halves of
 *     the circle apart: darker on 0–180°, lighter on 180–360°. It follows a sine, so it is smooth all
 *     the way round (no jump at 0° or 180°, where the two halves meet and the hue alone differs).
 * Saturation is fixed, so every organism reads equally well on the white dish.
 */

const HUE_MIN = 45
const HUE_SPAN = 275
/** Lightness at the folds (0° and 180°), and how far it swings either way in between. */
const LIGHTNESS = 46
const LIGHTNESS_SWING = 12

/** The degrees of a gene, brought into [0, 360). */
const degrees = (gene: number) => ((gene % 360) + 360) % 360

/** The displayed hue (45–320°) for a hue gene (any number of degrees). */
export function displayHue(gene: number): number {
  const h = degrees(gene)
  const folded = h <= 180 ? h / 180 : (360 - h) / 180 // 0 → 1 → 0 around the circle
  return HUE_MIN + folded * HUE_SPAN
}

/** The displayed lightness (34–58%) for a hue gene: darker on the circle's first half, lighter on its second. */
export function displayLightness(gene: number): number {
  return LIGHTNESS - LIGHTNESS_SWING * Math.sin((degrees(gene) * Math.PI) / 180)
}

/** The organism's colour as a CSS colour. `lightness` (in %) overrides the gene's own. */
export function organismColor(gene: number, lightness = displayLightness(gene)): string {
  return `hsl(${displayHue(gene).toFixed(1)} 62% ${lightness.toFixed(1)}%)`
}
