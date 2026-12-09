/**
 * An organism's colour, from its hue gene (0–360°, which wraps: 359° and 1° are neighbours).
 *
 * Two rules (D27):
 *   - Red is reserved for what needs attention (the selection, changed settings), so organisms only
 *     get hues from 140° to 320°: greens, blues, violets, magentas.
 *   - Neighbouring genes must keep neighbouring colours, since the hue is a lineage marker: related
 *     organisms should look related. Squeezing 360° onto 180° linearly would cut the wrap (359° and 1°
 *     would land at opposite ends), so the gene is FOLDED instead: 0° → 140°, 180° → 320°, 360° →
 *     140° again. The cost: two genes (h and 360 - h) share a colour.
 * Saturation and lightness are fixed, so every organism reads equally well on the white dish.
 */

const HUE_MIN = 140
const HUE_SPAN = 180

/** The displayed hue (140–320°) for a hue gene (any number of degrees). */
export function displayHue(gene: number): number {
  const h = ((gene % 360) + 360) % 360
  const folded = h <= 180 ? h / 180 : (360 - h) / 180 // 0 → 1 → 0 around the circle
  return HUE_MIN + folded * HUE_SPAN
}

/** The organism's colour as a CSS colour, optionally lighter or darker (lightness in %). */
export function organismColor(gene: number, lightness = 46): string {
  return `hsl(${displayHue(gene).toFixed(1)} 62% ${lightness}%)`
}
