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
import type { Snapshot } from '../sim/snapshot.ts'
import type { FromWorker, Selection, ToWorker } from '../worker/protocol.ts'

export class SimulationClient {
  /** The most recent snapshot received, or null before the first one arrives. */
  latest: Snapshot | null = null
  /** The followed organism, as of the latest snapshot (see Selection in protocol.ts). */
  selection: Selection | null = null

  private worker: Worker | null = null
  private waitingForSnapshot = false

  /** Start a worker running a new world. Stops any previous worker first. */
  start(config: SimConfig, seed: number): void {
    this.stop()
    // Vite recognises `new Worker(new URL(...), { type: 'module' })` and bundles the worker file.
    const worker = new Worker(new URL('../worker/simulation.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<FromWorker>) => {
      this.latest = event.data.snapshot
      this.selection = event.data.selection
      this.waitingForSnapshot = false
    }
    worker.onerror = (event) => console.error('Simulation worker error:', event.message)
    this.worker = worker
    this.send({ type: 'init', config, seed })
  }

  /** Kill the worker thread (and its timer). Safe to call twice. */
  stop(): void {
    this.worker?.terminate()
    this.worker = null
    this.waitingForSnapshot = false
    this.selection = null
  }

  /** Follow an organism (null: stop following). */
  select(id: number | null): void {
    this.send({ type: 'select', id })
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
}
