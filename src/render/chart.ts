/**
 * A small line chart over time, drawn on a canvas. Generic: it knows nothing about organisms or
 * food, only series of numbers (see historyCharts.ts for what feeds it).
 *
 * Why hand-drawn rather than a charting library? We need one kind of chart, redrawn a few times a
 * second, in the same canvas style as the dish. A hundred lines here are easier to read, and to bend
 * to our needs (event bands), than a library's options. If charts multiply, revisit (see D20).
 *
 * Anatomy, in drawing order:
 *
 *     ┌────────────────────────────────────────┐
 *     │ 300 ┄┄┄┄┄┄┄┄┄┄┌─ Famine ─┐┄┄┄┄┄┄┄┄┄┄┄┄┄ │  gridlines (hairlines) + y labels
 *     │ 200      ╱╲   │  shaded  │        ╱╲    │  event bands: shaded periods, labelled
 *     │ 100 ────╱  ╲──│──╲___╱───│──────╱  ╲─── │  series: a min–max wash, then a 2 px line
 *     │   0 ──────────┴──────────┴───────────── │  baseline
 *     │     0        5k        10k        15k   │  x labels (ticks)
 *     └────────────────────────────────────────┘
 *
 * A series can be put on a second scale, on the right (axis: 'right'): for something counted in
 * far smaller numbers than the rest (3 predators beside 200 pellets). The right labels take that
 * series' colour, so it's clear which line they belong to, and draw no gridlines: the gridlines are
 * the left scale's, and a second set that doesn't line up would be noise.
 *
 * A chart can instead be stacked (stacked: true): each series is a filled band on top of the ones
 * before it, so the top edge is their total (founder families, D47). No lines, washes or right scale.
 */

import { toneColor, toneOf } from './climate.ts'

export interface ChartSeries {
  label: string
  color: string
  /** One value per x. NaN leaves a gap. */
  values: ArrayLike<number>
  /** Optional range around the line (e.g. min–max), drawn as a faint wash. */
  low?: ArrayLike<number>
  high?: ArrayLike<number>
  /** How to write a value in the readout. Default: rounded to a whole number. */
  format?: (v: number) => string
  /** Which scale the series is drawn against. Default 'left'. */
  axis?: 'left' | 'right'
}

/** A shaded period, e.g. a famine. Coloured by its climate (see climate.ts): cool if scarce, warm if plentiful. */
export interface ChartBand {
  from: number
  to: number
  label: string
  /** In [-1, 1]; a stronger climate gets a stronger shade. */
  climate: number
}

export interface ChartData {
  /** The x of each point, increasing (simulation ticks). */
  x: ArrayLike<number>
  series: ChartSeries[]
  bands: ChartBand[]
  /**
   * A fixed y range for the left scale, e.g. a trait's full possible range. Without it, y goes from 0
   * to a round number above the highest value, and grows with the data. (The right scale always grows.)
   */
  yRange?: readonly [number, number]
  /** Draw the series as bands stacked on one another (left scale only), instead of lines. */
  stacked?: boolean
  /**
   * A stacked chart's remainder: what the bands leave out (e.g. the families too small to draw, D50).
   * Not drawn: only named, with its value, at the foot of the hover readout.
   */
  offChart?: { label: string; values: ArrayLike<number> }
}

/** The y axis: the range it covers, and where its gridlines go. */
export interface YAxis {
  min: number
  max: number
  ticks: number[]
}

/** Where the plot sits inside the canvas, in CSS pixels. */
export interface PlotArea {
  left: number
  top: number
  width: number
  height: number
}

export const CHART_COLORS = {
  grid: '#ecece6',
  baseline: '#111111',
  text: '#6b6b6b',
  crosshair: '#6b6b6b',
  surface: '#f4f4f0', // the page colour: rings around hover dots are cut out of it
} as const

const FONT = '11px system-ui, -apple-system, "Segoe UI", sans-serif'
const MARGIN = { left: 38, right: 10, top: 16, bottom: 20 }
/** The right margin when there is a right scale: room for its labels. */
const RIGHT_SCALE_MARGIN = 30

/** Whether any series is drawn against the right scale. */
export const hasRightScale = (data: ChartData): boolean => data.series.some((s) => s.axis === 'right')

/**
 * The plot area for a canvas of the given CSS size: room is left for the axis labels (on the right
 * too, if the chart has a right scale).
 */
export function plotArea(width: number, height: number, rightScale = false): PlotArea {
  const right = rightScale ? RIGHT_SCALE_MARGIN : MARGIN.right
  return {
    left: MARGIN.left,
    top: MARGIN.top,
    width: Math.max(1, width - MARGIN.left - right),
    height: Math.max(1, height - MARGIN.top - MARGIN.bottom),
  }
}

/** A round step (1, 2 or 5 × a power of ten) that cuts `range` into at most `maxSteps` steps. */
function niceStep(range: number, maxSteps: number): number {
  const rough = range / Math.max(1, maxSteps)
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const n = rough / magnitude
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * magnitude
}

/** Rounds away float noise: 0.1 + 0.2 = 0.30000000000000004 would otherwise become a tick label. */
const clean = (t: number) => Math.round(t * 1e6) / 1e6

/**
 * Round axis ticks from 0 to at least `max`, at most `maxTicks` steps. The last one is the axis's
 * top. E.g. (237, 4) → [0, 100, 200, 300].
 */
export function niceTicks(max: number, maxTicks: number): number[] {
  if (!(max > 0)) return [0, 1]
  const step = niceStep(max, maxTicks)
  const ticks: number[] = []
  for (let t = 0; t < max + step - 1e-9; t += step) ticks.push(clean(t))
  return ticks
}

/** Round ticks inside a fixed range [min, max], e.g. (0.5, 3, 3) → [1, 2, 3]. */
export function niceTicksWithin(min: number, max: number, maxTicks: number): number[] {
  const step = niceStep(max - min, maxTicks)
  const ticks: number[] = []
  for (let t = Math.ceil(min / step - 1e-9) * step; t <= max + 1e-9; t += step) ticks.push(clean(t))
  return ticks
}

const full = new Intl.NumberFormat('en')
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

/** A tick label formatter, one style per axis: in full below 10,000 (2,500), compact above (25K). */
export function tickFormatter(axisMax: number): (n: number) => string {
  return axisMax >= 10_000 ? (n) => compact.format(n) : (n) => full.format(n)
}

/** Index of the point whose x is closest to `x` (x must be increasing), or -1 if there are none. */
export function nearestIndex(xs: ArrayLike<number>, x: number): number {
  if (xs.length === 0) return -1
  let lo = 0
  let hi = xs.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (xs[mid] <= x) lo = mid
    else hi = mid
  }
  return Math.abs(xs[hi] - x) < Math.abs(x - xs[lo]) ? hi : lo
}

/** The x range shown: from 0 to the last point (at least 1, so a single point has room). */
export function xDomain(data: ChartData): number {
  return Math.max(1, data.x.length > 0 ? data.x[data.x.length - 1] : 0)
}

/**
 * A y axis, left or right: the fixed range if the data has one (left only), otherwise from 0 to a
 * round number above every value (and every range high) of the series drawn against that side.
 */
export function yAxis(data: ChartData, plotHeight: number, side: 'left' | 'right' = 'left'): YAxis {
  const maxTicks = Math.max(2, Math.floor(plotHeight / 30))
  if (data.yRange && side === 'left') {
    const [min, max] = data.yRange
    return { min, max, ticks: niceTicksWithin(min, max, maxTicks) }
  }
  let max = 0
  if (data.stacked && side === 'left') {
    for (let i = 0; i < data.x.length; i++) {
      let total = 0
      for (const s of data.series) if (!Number.isNaN(s.values[i])) total += s.values[i]
      if (total > max) max = total
    }
    const ticks = niceTicks(max, maxTicks)
    return { min: 0, max: ticks[ticks.length - 1], ticks }
  }
  for (const s of data.series) {
    if ((s.axis ?? 'left') !== side) continue
    for (const arr of [s.values, s.high]) {
      if (!arr) continue
      for (let i = 0; i < arr.length; i++) if (arr[i] > max) max = arr[i]
    }
  }
  // The right scale gets headroom: it holds small counts that often sit flat at their highest
  // (3 predators for thousands of ticks), and a line on the top edge reads as the chart's frame.
  const ticks = niceTicks(side === 'right' ? max * 1.2 : max, maxTicks)
  return { min: 0, max: ticks[ticks.length - 1], ticks }
}

/**
 * Draw the chart. `width` and `height` are CSS pixels; the canvas must already be that size × dpr.
 * `hover` is the index of the highlighted point (crosshair + dots), or null.
 */
export function drawChart(
  ctx: CanvasRenderingContext2D,
  data: ChartData,
  width: number,
  height: number,
  dpr: number,
  hover: number | null,
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0) // draw in CSS pixels from here on
  ctx.clearRect(0, 0, width, height)
  ctx.font = FONT
  ctx.textBaseline = 'middle'

  const rightScale = hasRightScale(data)
  const area = plotArea(width, height, rightScale)
  const xMax = xDomain(data)
  const axis = yAxis(data, area.height)
  const right = rightScale ? yAxis(data, area.height, 'right') : null
  const px = (x: number) => area.left + (x / xMax) * area.width
  const scaleY = (a: YAxis) => (y: number) => area.top + area.height - ((y - a.min) / (a.max - a.min)) * area.height
  const py = scaleY(axis)
  const pyRight = right ? scaleY(right) : py
  /** The y scale a series is drawn against. */
  const pyOf = (s: ChartSeries) => (s.axis === 'right' ? pyRight : py)

  // Event bands, behind everything, each labelled at its top-left if the label fits.
  for (const band of data.bands) {
    const x0 = px(Math.max(0, band.from))
    const x1 = px(Math.min(xMax, band.to))
    const tone = toneOf(band.climate)
    if (x1 <= x0 || !tone) continue
    // From a faint shade for a mild climate (summer, ×2) to a clear one for a harsh one (famine).
    ctx.fillStyle = toneColor(tone.tone, 0.06 + 0.1 * tone.strength)
    ctx.fillRect(x0, area.top - 12, x1 - x0, area.height + 12)
    if (ctx.measureText(band.label).width + 8 <= x1 - x0) {
      ctx.fillStyle = CHART_COLORS.text
      ctx.textAlign = 'left'
      ctx.fillText(band.label, x0 + 4, area.top - 5)
    }
  }

  // Gridlines and y labels, then the baseline (the bottom of the axis), a step stronger.
  // +0.5: a 1 px line centred on a pixel stays crisp.
  const hairline = (y: number, color: string) => {
    ctx.strokeStyle = color
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(area.left, y)
    ctx.lineTo(area.left + area.width, y)
    ctx.stroke()
  }
  const yLabel = tickFormatter(axis.max)
  ctx.textAlign = 'right'
  ctx.fillStyle = CHART_COLORS.text
  for (const t of axis.ticks) {
    const y = Math.round(py(t)) + 0.5
    if (t !== axis.min) hairline(y, CHART_COLORS.grid)
    ctx.fillText(yLabel(t), area.left - 6, y)
  }
  hairline(Math.round(py(axis.min)) + 0.5, CHART_COLORS.baseline)

  // The right scale's labels, in the colour of the (first) series drawn against it.
  if (right) {
    const rightLabel = tickFormatter(right.max)
    ctx.textAlign = 'left'
    ctx.fillStyle = data.series.find((s) => s.axis === 'right')!.color
    for (const t of right.ticks) ctx.fillText(rightLabel(t), area.left + area.width + 6, Math.round(pyRight(t)) + 0.5)
  }

  // X labels, under the baseline. Ticks are simulation ticks.
  const xt = niceTicks(xMax, Math.max(2, Math.floor(area.width / 70)))
  const xLabel = tickFormatter(xt[xt.length - 1])
  ctx.textAlign = 'center'
  ctx.fillStyle = CHART_COLORS.text
  for (const t of xt) if (t <= xMax) ctx.fillText(xLabel(t), px(t), area.top + area.height + 11)

  // Series: the range wash first, then the line, so lines are never covered by a wash. Clipped to
  // the plot (plus room for the line's width), so a wash wider than a fixed range stays inside.
  ctx.save()
  ctx.beginPath()
  ctx.rect(area.left, area.top - 2, area.width, area.height + 4)
  ctx.clip()
  if (data.stacked) {
    drawStack(ctx, data, px, py)
  } else {
    for (const s of data.series) if (s.low && s.high) drawRange(ctx, data.x, s.low, s.high, s.color, px, pyOf(s))
    for (const s of data.series) drawLine(ctx, data.x, s.values, s.color, px, pyOf(s))
  }
  ctx.restore()

  // Hover: a crosshair at the point, and a dot on each series, ringed with the surface colour.
  if (hover !== null && hover >= 0 && hover < data.x.length) {
    const x = Math.round(px(data.x[hover])) + 0.5
    ctx.strokeStyle = CHART_COLORS.crosshair
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x, area.top)
    ctx.lineTo(x, area.top + area.height)
    ctx.stroke()
    // Stacked bands need no dots: the readout says what is under the crosshair.
    for (const s of data.stacked ? [] : data.series) {
      const v = s.values[hover]
      if (Number.isNaN(v)) continue
      ctx.beginPath()
      ctx.arc(x, pyOf(s)(v), 4, 0, 2 * Math.PI)
      ctx.fillStyle = s.color
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = CHART_COLORS.surface
      ctx.stroke()
    }
  }
}

type Scale = (v: number) => number

/** A 2 px line through the points; NaN values break it into pieces. */
function drawLine(ctx: CanvasRenderingContext2D, xs: ArrayLike<number>, ys: ArrayLike<number>, color: string, px: Scale, py: Scale): void {
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  let drawing = false
  for (let i = 0; i < xs.length; i++) {
    if (Number.isNaN(ys[i])) {
      drawing = false
      continue
    }
    if (drawing) ctx.lineTo(px(xs[i]), py(ys[i]))
    else ctx.moveTo(px(xs[i]), py(ys[i]))
    drawing = true
  }
  ctx.stroke()
}

/** A faint wash between `low` and `high`: along the highs, then back along the lows. */
function drawRange(
  ctx: CanvasRenderingContext2D, xs: ArrayLike<number>, low: ArrayLike<number>, high: ArrayLike<number>,
  color: string, px: Scale, py: Scale,
): void {
  if (xs.length < 2) return
  ctx.beginPath()
  for (let i = 0; i < xs.length; i++) ctx.lineTo(px(xs[i]), py(high[i]))
  for (let i = xs.length - 1; i >= 0; i--) ctx.lineTo(px(xs[i]), py(low[i]))
  ctx.closePath()
  ctx.globalAlpha = 0.14
  ctx.fillStyle = color
  ctx.fill()
  ctx.globalAlpha = 1
}

/**
 * Stacked bands: each series filled from the running total of the ones before it up to that total plus
 * its own values, in series order (the first sits on the baseline). A hairline in the page colour along
 * each band's top keeps neighbours of similar colour apart. NaN counts as 0.
 *
 * Each band's shape covers only the stretch where it has a value (and one point either side, so it
 * tapers to nothing), not the whole chart: a family that died out early is a short shape, not a long
 * flat one. Drawing cost follows the area actually covered (D50).
 */
function drawStack(ctx: CanvasRenderingContext2D, data: ChartData, px: Scale, py: Scale): void {
  const n = data.x.length
  if (n < 2) return
  const below = new Float64Array(n)
  const top = new Float64Array(n)
  for (const s of data.series) {
    let first = -1
    let last = -1
    for (let i = 0; i < n; i++) {
      const v = Number.isNaN(s.values[i]) ? 0 : s.values[i]
      top[i] = below[i] + v
      if (v > 0) {
        if (first < 0) first = i
        last = i
      }
    }
    if (first >= 0) {
      const from = Math.max(0, first - 1)
      const to = Math.min(n - 1, last + 1)
      ctx.beginPath()
      for (let i = from; i <= to; i++) ctx.lineTo(px(data.x[i]), py(top[i]))
      for (let i = to; i >= from; i--) ctx.lineTo(px(data.x[i]), py(below[i]))
      ctx.closePath()
      ctx.fillStyle = s.color
      ctx.fill()
      ctx.beginPath()
      for (let i = from; i <= to; i++) ctx.lineTo(px(data.x[i]), py(top[i]))
      ctx.strokeStyle = CHART_COLORS.surface
      ctx.lineWidth = 1
      ctx.stroke()
    }
    below.set(top)
  }
}
