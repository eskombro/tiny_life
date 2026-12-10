import { useEffect, useRef, useState } from 'react'
import { drawChart, hasRightScale, nearestIndex, plotArea, xDomain, type ChartData, type ChartSeries } from '../render/chart.ts'

const ticksFormat = new Intl.NumberFormat('en')

/** How a series writes its values: its own format, or rounded. NaN (no organisms) is a dash. */
function formatOf(series: ChartSeries): (v: number) => string {
  const f = series.format ?? ((v: number) => String(Math.round(v)))
  return (v) => (Number.isNaN(v) ? '–' : f(v))
}

/** How many families a stacked chart's readout lists, largest first, before "and N more". */
const STACK_READOUT_ROWS = 5

/** The hovered point, as the mouse or the keyboard chose it (see TimeChart). */
type Hover = { by: 'pointer'; px: number } | { by: 'keyboard'; tick: number } | null

/**
 * One chart over time: a title, a legend, the canvas, and a hover readout.
 *
 * Unlike the dish, a chart only changes a few times a second, so plain React fits: the data and the
 * hovered point are state, and an effect redraws the canvas when either changes.
 *
 * Hover: a crosshair snaps to the nearest point; the readout lists every series there. What is
 * remembered depends on who points (the chart rescales as the run grows, and rows merge):
 *   - the mouse: a position in pixels, so the crosshair stays under a pointer that holds still;
 *   - the keyboard (focus the chart, ←/→, Home/End; Escape hides): a tick, so the crosshair stays on
 *     the moment chosen. Not an index: when rows merge, indices shift, ticks don't.
 */
export function TimeChart({ title, note, data }: { title: string; note?: string; data: ChartData }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [hoverAt, setHoverAt] = useState<Hover>(null)

  // Follow the canvas's on-page size.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(() => setSize({ width: canvas.clientWidth, height: canvas.clientHeight }))
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  /** The x value (tick) under a pointer position, in CSS pixels from the canvas's left edge. */
  const xAt = (offsetX: number): number => {
    const area = plotArea(size.width, size.height, hasRightScale(data))
    const t = (offsetX - area.left) / area.width
    return Math.min(1, Math.max(0, t)) * xDomain(data)
  }

  const hover =
    hoverAt === null ? null : nearestIndex(data.x, hoverAt.by === 'pointer' ? xAt(hoverAt.px) : hoverAt.tick)

  // Redraw whenever the data, the size or the hovered point changes.
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || size.width === 0) return
    const dpr = window.devicePixelRatio
    canvas.width = Math.round(size.width * dpr)
    canvas.height = Math.round(size.height * dpr)
    drawChart(ctx, data, size.width, size.height, dpr, hover)
  }, [data, size, hover])

  const onKeyDown = (event: React.KeyboardEvent) => {
    const last = data.x.length - 1
    if (last < 0) return
    const moves: Record<string, number> = {
      ArrowLeft: Math.max(0, (hover ?? last + 1) - 1),
      ArrowRight: Math.min(last, (hover ?? last - 1) + 1),
      Home: 0,
      End: last,
    }
    if (event.key in moves) {
      event.preventDefault()
      setHoverAt({ by: 'keyboard', tick: data.x[moves[event.key]] })
    } else if (event.key === 'Escape') {
      setHoverAt(null)
    }
  }

  // Readout position: beside the crosshair, flipped to its left on the right half of the chart.
  let readout = null
  if (hover !== null && hover >= 0 && size.width > 0) {
    const area = plotArea(size.width, size.height, hasRightScale(data))
    const x = area.left + (data.x[hover] / xDomain(data)) * area.width
    const onRight = x > size.width / 2
    const tick = data.x[hover]
    const band = data.bands.find((b) => tick >= b.from && tick < b.to)
    readout = (
      <div
        className="chart-readout"
        style={onRight ? { right: size.width - x + 12 } : { left: x + 12 }}
        aria-live="polite"
      >
        <div className="chart-readout-title">
          Tick {ticksFormat.format(tick)}
          {band && <span className="muted"> · {band.label}</span>}
        </div>
        {readoutSeries(data, hover).map((s) => {
          const f = formatOf(s)
          return (
            <div key={s.label} className="chart-readout-row">
              <span className="line-key" style={{ background: s.color }} />
              <strong>{f(s.values[hover])}</strong>
              <span className="muted">
                {s.label}
                {s.low && s.high && ` (${f(s.low[hover])}–${f(s.high[hover])})`}
              </span>
            </div>
          )
        })}
        {data.stacked && <StackRest data={data} hover={hover} />}
      </div>
    )
  }

  const latest = data.x.length - 1
  const summary = data.stacked
    ? `${latest >= 0 ? present(data, latest).length : 0} of ${data.series.length} alive`
    : data.series.map((s) => `${s.label} ${latest >= 0 ? formatOf(s)(s.values[latest]) : 'none'}`).join(', ')

  return (
    <figure className="time-chart">
      <figcaption className="time-chart-header">
        <span className="time-chart-title">{title}</span>
        {/* Legend: a line key per series (the chart draws lines), names in text colour. A single
            series needs none: the title says what it is, and an optional note says how to read it. */}
        {data.series.length > 1 && !data.stacked ? (
          <span className="time-chart-legend">
            {data.series.map((s) => (
              <span key={s.label}>
                <span className="line-key" style={{ background: s.color }} />
                {s.label}
                {s.axis === 'right' && <span className="muted"> (right scale)</span>}
              </span>
            ))}
          </span>
        ) : (
          note && <span className="time-chart-note">{note}</span>
        )}
      </figcaption>
      <div className="time-chart-body">
        <canvas
          ref={canvasRef}
          className="time-chart-canvas"
          tabIndex={0}
          role="img"
          aria-label={`${title} over time. Latest: ${summary}. Use the arrow keys to read past values.`}
          onPointerMove={(e) => setHoverAt({ by: 'pointer', px: e.nativeEvent.offsetX })}
          onPointerLeave={() => setHoverAt(null)}
          onBlur={() => setHoverAt(null)}
          onKeyDown={onKeyDown}
        />
        {readout}
      </div>
    </figure>
  )
}

/** A stacked chart's series that are there at row `i` (at least half a member, once rows are averaged), largest first. */
function present(data: ChartData, i: number): ChartSeries[] {
  return data.series.filter((s) => s.values[i] >= 0.5).sort((a, b) => b.values[i] - a.values[i])
}

/** The readout rows: every series of a line chart; the largest few of a stacked one. */
function readoutSeries(data: ChartData, i: number): ChartSeries[] {
  return data.stacked ? present(data, i).slice(0, STACK_READOUT_ROWS) : data.series
}

/**
 * Under a stacked chart's readout: how many more bands there are, what the chart leaves out (if
 * anything), and the total. Not "how many alive": the left-out part can hold many families.
 */
function StackRest({ data, hover }: { data: ChartData; hover: number }) {
  const shown = present(data, hover)
  const off = data.offChart ? data.offChart.values[hover] : 0
  const total = shown.reduce((sum, s) => sum + s.values[hover], 0) + off
  const more = shown.length - STACK_READOUT_ROWS
  return (
    <>
      {data.offChart && off >= 0.5 && (
        <div className="chart-readout-row muted">
          {Math.round(off)} {data.offChart.label}
        </div>
      )}
      <div className="chart-readout-row muted">
        {more > 0 ? `and ${more} more · ` : ''}
        {Math.round(total)} organisms in all
      </div>
    </>
  )
}
