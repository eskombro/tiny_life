import { useEffect, useRef } from 'react'
import { drawSpecimen, type Specimen } from '../render/renderer.ts'

/**
 * A small shoal of organisms swimming across a strip at the top of the start window: a taste of what's behind
 * it. Drawn by the dish's own code (drawSpecimen), so they are the real thing, not a picture of it.
 * Pure decoration: hidden from assistive tech, and still (one frame) for prefers-reduced-motion.
 *
 * Each swims at its own pace along a slow wave, nose along its path, and re-enters on the far side
 * when it leaves the strip. Positions depend only on the time, so nothing accumulates frame to frame.
 */
interface Critter {
  /** Family colour (hue gene, see organismColor.ts): spread over the greens, blues, violets and magentas. */
  hue: number
  speed: number
  radius: number
  /** Px per second; negative swims left. */
  pace: number
  /** Where along the strip it starts (0–1 of the loop) and the height of its path (0–1 of the strip). */
  start: number
  lane: number
  /** The wave it swims along: height (px) and length (px). */
  amplitude: number
  wavelength: number
}

const CRITTERS: Critter[] = [
  { hue: 30, speed: 2.2, radius: 6, pace: 26, start: 0.1, lane: 0.42, amplitude: 7, wavelength: 220 },
  { hue: 80, speed: 1.4, radius: 7, pace: 17, start: 0.55, lane: 0.62, amplitude: 5, wavelength: 260 },
  { hue: 140, speed: 2.8, radius: 4.5, pace: -21, start: 0.35, lane: 0.3, amplitude: 6, wavelength: 180 },
  { hue: 10, speed: 1.8, radius: 5, pace: -14, start: 0.8, lane: 0.72, amplitude: 4, wavelength: 200 },
  { hue: 110, speed: 2.5, radius: 3.8, pace: 31, start: 0.7, lane: 0.22, amplitude: 5, wavelength: 160 },
  { hue: 165, speed: 1.1, radius: 5.5, pace: 12, start: 0.25, lane: 0.8, amplitude: 3, wavelength: 240 },
  { hue: 55, speed: 2, radius: 4, pace: -27, start: 0.95, lane: 0.52, amplitude: 8, wavelength: 190 },
]

/** How far past the strip's ends a critter swims before it re-enters (its body length and a bit). */
const OFFSTAGE = 40

export function StartCritters() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const draw = (now: number) => {
      const dpr = window.devicePixelRatio
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr)
      if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      const loop = width + 2 * OFFSTAGE
      CRITTERS.forEach((c, n) => {
        const travelled = c.start * loop + (c.pace * now) / 1000
        const x = (((travelled % loop) + loop) % loop) - OFFSTAGE
        const k = (2 * Math.PI) / c.wavelength
        const y = c.lane * height + c.amplitude * Math.sin(k * x + n)
        // Nose along the path: the wave's slope, turned round when swimming left.
        const slope = c.amplitude * k * Math.cos(k * x + n)
        const heading = Math.atan2(c.pace > 0 ? slope : -slope, c.pace > 0 ? 1 : -1)
        const specimen: Specimen = { id: n + 1, x, y, heading, hue: c.hue, speed: c.speed, radius: c.radius }
        drawSpecimen(ctx, specimen, 1, now)
      })
    }

    if (still) {
      draw(0)
      return
    }
    let frameId = requestAnimationFrame(function frame(now) {
      draw(now)
      frameId = requestAnimationFrame(frame)
    })
    return () => cancelAnimationFrame(frameId)
  }, [])

  return <canvas ref={canvasRef} className="start-critters" aria-hidden="true" />
}
