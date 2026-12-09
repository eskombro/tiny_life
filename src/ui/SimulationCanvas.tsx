import { useEffect, useRef } from 'react'
import { fitWorld, drawWorld } from '../render/renderer.ts'
import type { SimulationClient } from './simulationClient.ts'

/**
 * React's job here is only to create the <canvas> and to start/stop the drawing loop.
 * Every frame is plain TypeScript: no React state, no re-renders.
 *
 * The simulation runs in a Web Worker (docs/decisions.md, D14). Each frame this component:
 *   1. asks the client for a fresh snapshot (it sends a request only if none is in flight), and
 *   2. draws the latest snapshot received so far.
 */
export function SimulationCanvas({ client }: { client: SimulationClient }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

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
    const frame = () => {
      client.requestSnapshot()
      // Draw every frame, even if no new snapshot has arrived: the canvas may have been resized.
      const snap = client.latest
      if (snap) {
        const viewport = fitWorld(canvas.clientWidth, canvas.clientHeight, snap.width, snap.height)
        drawWorld(ctx, snap, viewport, window.devicePixelRatio)
      }
      frameId = requestAnimationFrame(frame)
    }
    frameId = requestAnimationFrame(frame)

    // Cleanup: React calls this on unmount, and twice-mounts in dev (StrictMode) precisely to check
    // that we stop everything we started.
    return () => {
      cancelAnimationFrame(frameId)
      observer.disconnect()
    }
  }, [client])

  return <canvas ref={canvasRef} className="sim-canvas" />
}
