/**
 * The page's side of the worker protocol (src/worker/protocol.ts): owns the Worker, sends commands,
 * and keeps the latest snapshot it has received.
 *
 * Shared by the canvas (which pulls and draws snapshots) and the controls (which send commands).
 *
 * Creating it does NOT start a thread: `start()` / `stop()` do, called from a React effect. That way
 * React can create the object during render (which must have no side effects, and which StrictMode
 * runs twice in development) without spawning stray workers.
 */

import type { SimConfig } from '../sim/config.ts'
import type { HistoryData } from '../sim/history.ts'
import { emptySnapshot, type Snapshot } from '../sim/snapshot.ts'
import { TICKS_PER_SECOND, type FromWorker, type RunState, type Selection, type ToWorker } from '../worker/protocol.ts'

export class SimulationClient {
  /** The most recent snapshot received, or null before the first one arrives. */
  latest: Snapshot | null = null
  /** The followed organism, as of the latest snapshot (see Selection in protocol.ts). */
  selection: Selection | null = null
  /** Speed, pause state, and whether life has ended, as of the latest snapshot. */
  run: RunState = { ticksPerSecond: TICKS_PER_SECOND, paused: false, ended: null }
  /** The latest stats history received (only arrives if someone calls requestHistory). */
  history: HistoryData | null = null

  private worker: Worker | null = null
  private waitingForSnapshot = false
  private waitingForHistory = false

  /** Start a worker running a new world. Stops any previous worker first. */
  start(config: SimConfig, seed: number): void {
    this.stop()
    // Vite recognises `new Worker(new URL(...), { type: 'module' })` and bundles the worker file.
    const worker = new Worker(new URL('../worker/simulation.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<FromWorker>) => {
      const msg = event.data
      switch (msg.type) {
        case 'snapshot':
          this.latest = msg.snapshot
          this.selection = msg.selection
          this.run = msg.run
          this.waitingForSnapshot = false
          break
        case 'history':
          this.history = msg.history
          this.waitingForHistory = false
          break
      }
    }
    worker.onerror = (event) => console.error('Simulation worker error:', event.message)
    this.worker = worker
    this.send({ type: 'init', config, seed })
  }

  /** True once start() has run (and until stop()): a world exists and is being simulated. */
  get running(): boolean {
    return this.worker !== null
  }

  /**
   * Show an empty dish of this config's size, with no world behind it (before the first start).
   * The canvas draws `latest` like any snapshot; the first real one replaces it.
   */
  preview(config: SimConfig): void {
    if (!this.worker) this.latest = emptySnapshot(config)
  }

  /** Kill the worker thread (and its timer). Safe to call twice. */
  stop(): void {
    this.worker?.terminate()
    this.worker = null
    this.waitingForSnapshot = false
    this.waitingForHistory = false
    this.selection = null
    this.history = null
    this.run = { ...this.run, ended: null } // the ended world is gone with its worker
  }

  /** Follow an organism (null: stop following). */
  select(id: number | null): void {
    this.send({ type: 'select', id })
  }

  /** Scatter a few pellets around (x, y), in world units. */
  dropFood(x: number, y: number): void {
    this.send({ type: 'dropFood', x, y })
  }

  /** Add a predator at (x, y), in world units. */
  addPredator(x: number, y: number): void {
    this.send({ type: 'addPredator', x, y })
  }

  send(msg: ToWorker): void {
    this.worker?.postMessage(msg)
  }

  /** Ask for a fresh snapshot, unless one is already on its way. Call once per frame. */
  requestSnapshot(): void {
    if (!this.worker || this.waitingForSnapshot) return
    this.send({ type: 'requestSnapshot' })
    this.waitingForSnapshot = true
  }

  /** Ask for the stats history, unless a request is already on its way. */
  requestHistory(): void {
    if (!this.worker || this.waitingForHistory) return
    this.send({ type: 'requestHistory' })
    this.waitingForHistory = true
  }
}
