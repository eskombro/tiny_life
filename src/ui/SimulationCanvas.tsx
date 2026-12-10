import { useEffect, useRef } from 'react'
import { climateOf, easeClimate } from '../render/climate.ts'
import { findOrganismAt, PICK_REACH_PX, PICK_REACH_TOUCH_PX, pickRadius } from '../render/picking.ts'
import { Playback } from '../render/interpolation.ts'
import { drawWorld } from '../render/renderer.ts'
import { fitWorld, screenToWorld } from '../render/viewport.ts'
import type { Snapshot } from '../sim/snapshot.ts'
import type { SimulationClient } from './simulationClient.ts'
import type { Lens } from '../render/lens.ts'
import type { Tool } from './ToolPicker.tsx'

/**
 * React's job here is only to create the <canvas> and to start/stop the drawing loop.
 * Every frame is plain TypeScript: no React state, no re-renders.
 *
 * The simulation runs in a Web Worker (docs/decisions.md, D14). Each frame this component:
 *   1. asks the client for a fresh snapshot (it sends a request only if none is in flight),
 *   2. hands any new snapshot to the playback, and
 *   3. draws the moment the playback chooses: between two snapshots, slightly in the past (D22).
 * What a click does depends on the tool (ToolPicker): `select` picks the organism under it for the
 * inspector (empty space deselects); `feed` drops a few pellets there, and `predator` adds a predator,
 * if it's inside the dish.
 * `rotate`: draw the world a quarter turn round (a landscape world on a portrait phone, D25).
 */
export function SimulationCanvas(props: { client: SimulationClient; rotate?: boolean; tool?: Tool; lens?: Lens }) {
  const { client, rotate = false, tool = 'select', lens = 'family' } = props
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // Read by the event handlers inside the effect: a ref, so changing tools doesn't restart the loop.
  // Same for the lens, read by the drawing loop each frame.
  const toolRef = useRef(tool)
  const lensRef = useRef(lens)
  useEffect(() => {
    toolRef.current = tool
    lensRef.current = lens
  }, [tool, lens])
  // Margin around the dish. Turned (a phone held upright), the dish is limited by the screen's narrow
  // width, so every pixel of margin counts; a band above it is still kept for the HUD line, which
  // matters once the menu is open and the dish is limited by height instead.
  const padding = rotate ? 10 : 24
  const headroom = rotate ? 20 : 0 // enough for the HUD line to clear the floating buttons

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

    // Snapshots are played back smoothly, slightly in the past (see render/interpolation.ts).
    const playback = new Playback()
    let lastPushed: Snapshot | null = null
    /** What is on screen right now: NOT client.latest, but the blended moment playback chose. */
    let shown: Snapshot | null = null

    /**
     * What is under the mouse, found in what is on screen (where the user aims): the organism's id,
     * or null, and the point in world units, if it lies inside the dish.
     */
    const pointAt = (event: MouseEvent | PointerEvent) => {
      const snap = shown
      if (!snap) return { id: null, inside: null }
      const viewport = fitWorld(canvas.clientWidth, canvas.clientHeight, snap.width, snap.height, { rotate, padding, headroom })
      const p = screenToWorld(viewport, event.offsetX, event.offsetY)
      const touch = 'pointerType' in event && event.pointerType === 'touch'
      const id = findOrganismAt(snap, p.x, p.y, pickRadius(snap, viewport, touch ? PICK_REACH_TOUCH_PX : PICK_REACH_PX))
      const inDish = p.x >= 0 && p.x < snap.width && p.y >= 0 && p.y < snap.height
      return { id, inside: inDish ? p : null }
    }
    // Select on pointerdown, not click: click fires on release, ~100 ms later, by which time a moving
    // organism has drifted away from where the user aimed.
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      const { id, inside } = pointAt(event)
      switch (toolRef.current) {
        case 'select':
          client.select(id)
          return
        case 'feed':
          if (inside) client.dropFood(inside.x, inside.y)
          return
        case 'predator':
          if (inside) client.addPredator(inside.x, inside.y)
          return
      }
    }
    const onMove = (event: MouseEvent) => {
      const { id, inside } = pointAt(event)
      // Placing tools aim with a crosshair; select shows a hand over something it can pick.
      if (toolRef.current === 'select') canvas.style.cursor = id !== null ? 'pointer' : 'default'
      else canvas.style.cursor = inside ? 'crosshair' : 'default'
    }
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('mousemove', onMove)

    // The climate shown on the dish, eased towards the snapshot's (see climate.ts). Page-only state:
    // it depends on real time, so it must never flow back into the simulation.
    let climate: number | null = null
    let lastFrame = 0

    let frameId = 0
    const frame = (now: number) => {
      client.requestSnapshot()
      if (client.latest && client.latest !== lastPushed) {
        playback.push(client.latest)
        lastPushed = client.latest
      }
      // Draw every frame, even if no new snapshot has arrived: playback moves on, and the canvas may
      // have been resized.
      shown = playback.frame(now, client.run.ticksPerSecond, client.run.paused)
      const snap = shown
      if (snap) {
        const target = climateOf(snap.foodFactor)
        climate = climate === null ? target : easeClimate(climate, target, now - lastFrame)
        const viewport = fitWorld(canvas.clientWidth, canvas.clientHeight, snap.width, snap.height, { rotate, padding, headroom })
        drawWorld(ctx, snap, viewport, window.devicePixelRatio, { selectedId: client.selection?.id ?? null, climate, time: now, lens: lensRef.current, hud: client.running })
      }
      lastFrame = now
      frameId = requestAnimationFrame(frame)
    }
    frameId = requestAnimationFrame(frame)

    // Cleanup: React calls this on unmount, and twice-mounts in dev (StrictMode) precisely to check
    // that we stop everything we started.
    return () => {
      cancelAnimationFrame(frameId)
      observer.disconnect()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('mousemove', onMove)
    }
  }, [client, rotate, padding, headroom]) // turning the dish restarts the loop: a fresh playback, nothing else lost

  return <canvas ref={canvasRef} className="sim-canvas" />
}
