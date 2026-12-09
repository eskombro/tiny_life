import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react'
import type { SimConfig } from '../sim/config.ts'
import { TICKS_PER_SECOND } from '../worker/protocol.ts'
import type { SimulationClient } from './simulationClient.ts'

/** The speed slider's notches, as multiples of normal speed (TICKS_PER_SECOND). 0 = paused. */
const SPEEDS = [0, 0.5, 1, 2, 4, 8, 16] as const
const NORMAL_SPEED_INDEX = SPEEDS.indexOf(1)

const speedLabel = (multiplier: number) => (multiplier === 0.5 ? '½×' : `${multiplier}×`)

/** A fresh seed for "reset". Randomness is fine here: this is the UI, not the engine (D3). */
const randomSeed = () => Math.floor(Math.random() * 1_000_000)

/**
 * Speed slider (0 = paused), step, reset.
 *
 * The pattern: each event handler updates React state (what the controls show) AND sends the
 * matching messages to the worker, in the same place. No effect watches the state to send messages:
 * the user's action is the cause, so its handler does the work (D15).
 *
 * The protocol keeps pause and speed separate (D15). The slider is just a presentation of both:
 * notch 0 sends setPaused(true); any other notch sends setSpeed and setPaused(false).
 */
export function Controls({ client, config }: { client: SimulationClient; config: SimConfig }) {
  const [speedIndex, setSpeedIndex] = useState(NORMAL_SPEED_INDEX)
  /** The last non-zero notch, so Space resumes at the speed you paused from. */
  const [resumeIndex, setResumeIndex] = useState(NORMAL_SPEED_INDEX)
  const paused = SPEEDS[speedIndex] === 0

  const changeSpeed = (index: number) => {
    setSpeedIndex(index)
    const multiplier = SPEEDS[index]
    if (multiplier === 0) {
      client.send({ type: 'setPaused', paused: true })
    } else {
      setResumeIndex(index)
      client.send({ type: 'setSpeed', ticksPerSecond: TICKS_PER_SECOND * multiplier })
      client.send({ type: 'setPaused', paused: false })
    }
  }
  const togglePause = () => changeSpeed(paused ? resumeIndex : 0)
  const stepOnce = () => {
    if (!paused) changeSpeed(0) // stepping only makes sense on a stopped world
    client.send({ type: 'stepOnce' })
  }
  /** A new world from the current settings, including the "on reset" ones. */
  const reset = () => client.send({ type: 'init', config, seed: randomSeed() })

  /**
   * Clicking a button with the mouse would focus it, and browsers make Space press the focused
   * button: after clicking Step, Space would step again (or Reset!) instead of pause/resume.
   * So a mouse click doesn't take focus. Keyboard users reaching a button with Tab still get the
   * normal behaviour: Space presses the button they chose.
   */
  const keepFocus = (event: MouseEvent) => event.preventDefault()

  // Keyboard: Space = pause / resume, "." = pause and step.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A focused button already reacts to Space by itself: don't act twice.
      if (event.target instanceof HTMLButtonElement) return
      if (event.code === 'Space') {
        event.preventDefault() // don't scroll the page
        togglePause()
      } else if (event.key === '.') {
        stepOnce()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="controls" role="toolbar" aria-label="Simulation controls">
      <div className="speed">
        <span className="speed-value" aria-hidden="true">
          {paused ? 'Paused' : speedLabel(SPEEDS[speedIndex])}
        </span>
        <div className="speed-track">
          <input
            type="range"
            min={0}
            max={SPEEDS.length - 1}
            step={1}
            value={speedIndex}
            onChange={(event) => changeSpeed(Number(event.target.value))}
            aria-label="Speed"
            aria-valuetext={paused ? 'Paused' : `${speedLabel(SPEEDS[speedIndex])} speed`}
            title="Speed (Space: pause / resume)"
          />
          {/* One label under each notch. --pos (0…1) places it; clicking it is a shortcut. */}
          <div className="speed-labels" aria-hidden="true">
            {SPEEDS.map((multiplier, index) => (
              <span
                key={multiplier}
                className={index === speedIndex ? 'active' : undefined}
                style={{ '--pos': index / (SPEEDS.length - 1) } as CSSProperties}
                onClick={() => changeSpeed(index)}
              >
                {speedLabel(multiplier)}
              </span>
            ))}
          </div>
        </div>
      </div>

      <button type="button" onMouseDown={keepFocus} onClick={stepOnce} title="Pause and run one tick (.)">
        Step
      </button>
      <button type="button" onMouseDown={keepFocus} onClick={reset} title="New world with a random seed">
        Reset
      </button>
    </div>
  )
}
