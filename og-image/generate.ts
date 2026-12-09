/**
 * Regenerates public/og-image.jpg, the picture shown when a link to the site is shared.
 *
 *   npm run og-image                       seed 7, 2400 ticks
 *   npm run og-image -- --seed 12 --ticks 3000
 *
 * How: starts a Vite dev server (so card.html can import the app's renderer as it is), opens
 * card.html in headless Chrome at exactly 1200 × 630, waits for the card to say it's drawn, and saves
 * a JPEG screenshot. JPEG, not PNG: some apps (WhatsApp) skip preview images that are too large.
 *
 * Needs Google Chrome or Chromium. Set CHROME_PATH if it isn't found in the usual places.
 * Talks to Chrome over the DevTools protocol with Node's built-in WebSocket (Node 22+).
 */

import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { createServer } from 'vite'

const ROOT = resolve(import.meta.dirname, '..')
const OUTPUT = join(ROOT, 'public', 'og-image.jpg')
const WIDTH = 1200
const HEIGHT = 630
const JPEG_QUALITY = 88

const { values: args } = parseArgs({ options: { seed: { type: 'string', default: '7' }, ticks: { type: 'string', default: '2400' } } })

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
]

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

async function main(): Promise<void> {
  const chromePath = CHROME_CANDIDATES.find((p) => p && existsSync(p))
  if (!chromePath) throw new Error('Chrome not found: set CHROME_PATH to a Chrome or Chromium executable.')

  const vite = await createServer({ root: ROOT, logLevel: 'error', server: { port: 5199 } })
  await vite.listen()
  const base = vite.resolvedUrls?.local[0]
  if (!base) throw new Error('The Vite server did not report its address.')

  // A throwaway profile; port 0 lets Chrome pick a free port and write it to DevToolsActivePort.
  const profile = mkdtempSync(join(tmpdir(), 'tinylife-og-'))
  const chrome = spawn(chromePath, ['--headless=new', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })

  try {
    const cdp = await connect(profile)
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false })
    await cdp.send('Page.navigate', { url: `${base}og-image/card.html?seed=${args.seed}&ticks=${args.ticks}` })

    // Running the world takes a moment: wait for the card's own "done" signal, not a fixed delay.
    for (let tries = 0; ; tries++) {
      const ready = await cdp.send('Runtime.evaluate', { expression: 'window.cardReady === true' })
      if (ready.result?.value === true) break
      if (tries > 150) throw new Error('The card never finished drawing (see og-image/card.ts).')
      await sleep(200)
    }

    const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: JPEG_QUALITY, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 } })
    writeFileSync(OUTPUT, Buffer.from(shot.data as string, 'base64'))
    console.log(`Wrote ${OUTPUT} (seed ${args.seed}, ${args.ticks} ticks, ${Math.round(readFileSync(OUTPUT).length / 1024)} KB)`)
    cdp.close()
  } finally {
    // Wait for Chrome to exit before deleting its profile: it keeps writing there while it shuts down.
    const exited = new Promise((done) => chrome.once('exit', done))
    chrome.kill()
    await exited
    await vite.close()
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  }
}

/** A minimal DevTools-protocol client: send a command, get its result. */
async function connect(profile: string) {
  const portFile = join(profile, 'DevToolsActivePort')
  for (let tries = 0; !existsSync(portFile); tries++) {
    if (tries > 100) throw new Error('Chrome did not start.')
    await sleep(100)
  }
  const port = readFileSync(portFile, 'utf8').split('\n')[0]
  const targets = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[]
  const page = targets.find((t) => t.type === 'page')
  if (!page) throw new Error('No page in Chrome to drive.')

  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((open) => socket.addEventListener('open', open, { once: true }))
  let nextId = 0
  const pending = new Map<number, (result: Record<string, unknown> & { result?: { value?: unknown } }) => void>()
  socket.addEventListener('message', (event) => {
    const msg = JSON.parse(String(event.data))
    if (msg.id !== undefined) pending.get(msg.id)?.(msg.result ?? {})
    pending.delete(msg.id)
  })
  return {
    send(method: string, params: Record<string, unknown> = {}) {
      const id = ++nextId
      return new Promise<Record<string, unknown> & { result?: { value?: unknown } }>((reply) => {
        pending.set(id, reply)
        socket.send(JSON.stringify({ id, method, params }))
      })
    },
    close: () => socket.close(),
  }
}

await main()
