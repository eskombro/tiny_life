import { useEffect, useState } from 'react'
import { LENSES, rampGradient, traitColor, traitMean, traitPosition, type Lens, type TraitLens } from '../render/lens.ts'
import { GENE_DEFS } from '../sim/genome.ts'
import { keepFocus } from './keepFocus.ts'
import type { SimulationClient } from './simulationClient.ts'

/** How often the legend's average marker moves. It drifts over generations: twice a second is plenty. */
const MEAN_REFRESH_MS = 500

/**
 * "Colour by": which lens the dish is seen through (D33). A row of small segments, one pressed;
 * a radio group to assistive tech. It sits above the charts, in their tab row, so it stays visible
 * when the charts are folded away, and the lens sits next to the chart of the same trait.
 */
export function LensPicker({ lens, onChange }: { lens: Lens; onChange: (lens: Lens) => void }) {
  return (
    <div className="lens-picker" role="radiogroup" aria-label="Colour organisms by">
      <span className="lens-picker-label" aria-hidden="true">
        Colour by
      </span>
      {LENSES.map((l) => (
        <button
          key={l.id}
          type="button"
          role="radio"
          aria-checked={lens === l.id}
          className={lens === l.id ? 'active' : undefined}
          title={`${l.description} (L: next)`}
          onMouseDown={keepFocus}
          onClick={() => onChange(l.id)}
        >
          {l.id !== 'family' && <span className="lens-dot" style={{ background: traitColor(l.id) }} aria-hidden="true" />}
          {l.label}
        </button>
      ))}
    </div>
  )
}

/**
 * The key to a trait lens, on the dish: the ramp, the trait's whole genetic range at its ends, and
 * a marker at the population's average (the same number as the line on that trait's chart).
 * Nothing under the Family lens: hues there are names, not amounts.
 */
export function LensLegend({ client, lens }: { client: SimulationClient; lens: Lens }) {
  const [mean, setMean] = useState<number | null>(null)
  const trait = lens === 'family' ? null : lens

  useEffect(() => {
    if (!trait) return
    const update = () => {
      const snap = client.latest
      setMean(snap ? traitMean(trait, snap.organisms, snap.organismCount) : null)
    }
    update()
    const timer = setInterval(update, MEAN_REFRESH_MS)
    return () => clearInterval(timer)
  }, [client, trait])

  if (!trait) return null
  return <LegendBody trait={trait} mean={mean} />
}

function LegendBody({ trait, mean }: { trait: TraitLens; mean: number | null }) {
  const def = LENSES.find((l) => l.id === trait)!
  const { min, max } = GENE_DEFS[trait]
  const fmt = (v: number) => v.toFixed(def.decimals ?? 0)
  return (
    <figure className="lens-legend" aria-label={`${def.description} Average ${mean === null ? 'unknown' : fmt(mean)}.`}>
      <figcaption>{def.label}</figcaption>
      <div className="lens-ramp" style={{ background: rampGradient(trait) }}>
        {mean !== null && (
          <span className="lens-mean" style={{ left: `${traitPosition(trait, mean) * 100}%` }} title={`Average: ${fmt(mean)}`} />
        )}
      </div>
      <div className="lens-ends" aria-hidden="true">
        <span>
          {fmt(min)} {def.low}
        </span>
        {mean !== null && <span className="lens-avg">avg {fmt(mean)}</span>}
        <span>
          {def.high} {fmt(max)}
        </span>
      </div>
    </figure>
  )
}
