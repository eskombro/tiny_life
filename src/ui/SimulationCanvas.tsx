import { useEffect, useRef } from 'react'
import { fitWorld, drawWorld } from '../render/renderer.ts'
import { DEFAULT_CONFIG } from '../sim/config.ts'
import { takeSnapshot } from '../sim/snapshot.ts'
import { createWorld, step } from '../sim/world.ts'
import { FixedStepClock } from '../worker/clock.ts'

const TICKS_PER_SECOND = 60
const MAX_TICKS_PER_FRAME = 10

/**
 * React's job here is only to create the <canvas> and to start/stop the animation loop.
 * Every frame is plain TypeScript: no React state, no re-renders (that would be 60+ renders a second
 * for nothing, since React has nothing to update in the DOM).
 *
 * For now the simulation runs right here, on the main thread. In step 4 it moves into a Web Worker.
 */
export function SimulationCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    let seed = 1
    let world = createWorld(DEFAULT_CONFIG, seed)
    const clock = new FixedStepClock(TICKS_PER_SECOND, MAX_TICKS_PER_FRAME)

    // Keep the canvas's real resolution equal to its on-page size × devicePixelRatio (sharp on Retina).
    const resize = () => {
      const dpr = window.devicePixelRatio
      canvas.width = Math.round(canvas.clientWidth * dpr)
      canvas.height = Math.round(canvas.clientHeight * dpr)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()

    let frameId = 0
    const frame = (now: number) => {
      const ticks = clock.advance(now)
      for (let i = 0; i < ticks; i++) step(world)

      // If the population dies out, start a fresh world with the next seed.
      if (world.organisms.length === 0) world = createWorld(DEFAULT_CONFIG, ++seed)

      // The renderer only ever gets a snapshot. Here that's wasteful (we could pass the world), but it
      // is exactly what the renderer will receive from the Worker in step 4.3.
      const snap = takeSnapshot(world)
      const viewport = fitWorld(canvas.clientWidth, canvas.clientHeight, snap.width, snap.height)
      drawWorld(ctx, snap, viewport, window.devicePixelRatio)

      frameId = requestAnimationFrame(frame)
    }
    frameId = requestAnimationFrame(frame)

    // Cleanup: React calls this on unmount, and twice-mounts in dev (StrictMode) precisely to check
    // that we stop everything we started. Without it, two loops would run on the same canvas.
    return () => {
      cancelAnimationFrame(frameId)
      observer.disconnect()
    }
  }, [])

  return <canvas ref={canvasRef} className="sim-canvas" />
}
