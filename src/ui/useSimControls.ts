import { useEffect, useState } from 'react'
import type { SimConfig } from '../sim/config.ts'
import { TICKS_PER_SECOND } from '../worker/protocol.ts'
import { randomSeed } from './seed.ts'
import type { SimulationClient } from './simulationClient.ts'

/** The speed slider's notches, as multiples of normal speed (TICKS_PER_SECOND). 0 = paused. */
export const SPEEDS = [0, 0.5, 1, 2, 4, 8, 16] as const
const NORMAL_SPEED_INDEX = SPEEDS.indexOf(1)

export const speedLabel = (multiplier: number) => (multiplier === 0.5 ? '½×' : `${multiplier}×`)

export interface SimControls {
  /** The current notch in SPEEDS. */
  speedIndex: number
  paused: boolean
  changeSpeed: (index: number) => void
  togglePause: () => void
  stepOnce: () => void
  reset: () => void
}

/**
 * The state and actions behind the run controls: speed (0 = paused), step, reset, and the keyboard
 * shortcuts (Space: pause / resume, ".": step).
 *
 * A hook rather than state inside <Controls>, because more than one place shows it: on a phone, a
 * floating play/pause button AND the slider inside the menu, which unmounts when the menu closes.
 * State that several components need lives above them (here, in App), and each one just shows it.
 *
 * The pattern stays the one from D15: each action updates React state AND sends the matching
 * messages to the worker, in the same place. The protocol keeps pause and speed separate: notch 0
 * sends setPaused(true); any other notch sends setSpeed and setPaused(false).
 */
export function useSimControls(client: SimulationClient, config: SimConfig): SimControls {
  const [speedIndex, setSpeedIndex] = useState(NORMAL_SPEED_INDEX)
  /** The last non-zero notch, so resuming goes back to the speed you paused from. */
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

  return { speedIndex, paused, changeSpeed, togglePause, stepOnce, reset }
}
