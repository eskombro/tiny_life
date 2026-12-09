import type { CSSProperties } from 'react'
import { keepFocus } from './keepFocus.ts'
import { SPEEDS, speedLabel, type SimControls } from './useSimControls.ts'

/**
 * Speed slider (0 = paused), step, reset. Only shows the controls: their state and actions come from
 * useSimControls (owned by App), so this can be unmounted (the phone menu closing) without losing them.
 */
export function Controls({ controls }: { controls: SimControls }) {
  const { speedIndex, paused, changeSpeed, stepOnce, reset } = controls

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
