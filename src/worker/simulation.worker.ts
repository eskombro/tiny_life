/**
 * The Worker's entry point: glue between the browser's messaging and SimulationHost.
 * All the logic lives in host.ts (tested); this file only wires it to the outside.
 *
 * The page starts it with:
 *   new Worker(new URL('../worker/simulation.worker.ts', import.meta.url), { type: 'module' })
 * Vite sees that pattern and bundles this file (and everything it imports) as a separate script.
 */

import { SimulationHost } from './host.ts'
import { transferables, type FromWorker, type ToWorker } from './protocol.ts'

/**
 * How often the timer wakes the host up. Not the tick rate: the clock decides how many ticks are due
 * each time (often 0, sometimes 1). Waking often keeps ticks evenly spread; browsers clamp timers to
 * ~4 ms anyway.
 */
const TIMER_INTERVAL_MS = 5

/**
 * Our project's TypeScript setup uses the DOM types, where `self` is a Window. Inside a Worker it is
 * really a DedicatedWorkerGlobalScope. Rather than a separate tsconfig for one file, we describe the
 * only two things we use from it.
 */
interface WorkerScope {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null
  postMessage(message: FromWorker, transfer: Transferable[]): void
}
const scope = self as unknown as WorkerScope

const host = new SimulationHost()

scope.onmessage = (event) => {
  const reply = host.handle(event.data)
  if (reply) scope.postMessage(reply, transferables(reply))
}

setInterval(() => host.advance(performance.now()), TIMER_INTERVAL_MS)
