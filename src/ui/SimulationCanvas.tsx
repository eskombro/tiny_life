import { useEffect, useRef } from 'react'
import { fitWorld, drawWorld } from '../render/renderer.ts'
import { DEFAULT_CONFIG } from '../sim/config.ts'
import type { Snapshot } from '../sim/snapshot.ts'
import type { FromWorker, ToWorker } from '../worker/protocol.ts'

/**
 * React's job here is only to create the <canvas> and to start/stop the worker and the drawing loop.
 * Every frame is plain TypeScript: no React state, no re-renders.
 *
 * The simulation runs in a Web Worker (docs/decisions.md, D14). This thread only:
 *   1. asks the worker for a snapshot (one request in flight at a time), and
 *   2. draws the latest snapshot it has received, every frame.
 */
export function SimulationCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    // Vite recognises `new Worker(new URL(...), { type: 'module' })` and bundles the worker file.
    const worker = new Worker(new URL('../worker/simulation.worker.ts', import.meta.url), { type: 'module' })
    const send = (msg: ToWorker) => worker.postMessage(msg)

    let latest: Snapshot | null = null
    let waitingForSnapshot = false
    worker.onmessage = (event: MessageEvent<FromWorker>) => {
      latest = event.data.snapshot
      waitingForSnapshot = false
    }
    worker.onerror = (event) => console.error('Simulation worker error:', event.message)

    send({ type: 'init', config: DEFAULT_CONFIG, seed: 1 })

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
      if (!waitingForSnapshot) {
        send({ type: 'requestSnapshot' })
        waitingForSnapshot = true
      }
      // Draw every frame, even if no new snapshot has arrived: the canvas may have been resized.
      if (latest) {
        const viewport = fitWorld(canvas.clientWidth, canvas.clientHeight, latest.width, latest.height)
        drawWorld(ctx, latest, viewport, window.devicePixelRatio)
      }
      frameId = requestAnimationFrame(frame)
    }
    frameId = requestAnimationFrame(frame)

    // Cleanup: React calls this on unmount, and twice-mounts in dev (StrictMode) precisely to check
    // that we stop everything we started. terminate() kills the worker thread and its timer.
    return () => {
      cancelAnimationFrame(frameId)
      observer.disconnect()
      worker.terminate()
    }
  }, [])

  return <canvas ref={canvasRef} className="sim-canvas" />
}
