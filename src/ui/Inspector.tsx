import { useEffect, useState } from 'react'
import { lensColorOfTraits, type Lens } from '../render/lens.ts'
import { organismColor } from '../render/organismColor.ts'
import { GENE_DEFS, GENE_NAMES, type GeneName } from '../sim/genome.ts'
import type { Selection } from '../worker/protocol.ts'
import type { SimulationClient } from './simulationClient.ts'

/** How often the card refreshes. The canvas redraws at 60 fps; text you read needs far less. */
const REFRESH_MS = 100

const GENE_LABELS: Record<GeneName, string> = {
  speed: 'Speed',
  vision: 'Vision',
  metabolism: 'Metabolism',
  reproductionThreshold: 'Split at',
  caution: 'Flees at',
  hue: 'Hue',
}

const formatTrait: Record<GeneName, (v: number) => string> = {
  speed: (v) => `${v.toFixed(2)} / tick`,
  vision: (v) => v.toFixed(0),
  metabolism: (v) => `×${v.toFixed(2)}`,
  reproductionThreshold: (v) => `${v.toFixed(0)} energy`,
  caution: (v) => `${(v * 100).toFixed(0)}% of vision`,
  hue: (v) => `${v.toFixed(0)}°`,
}

/**
 * Details of the selected organism, live. Shown only while something is selected.
 *
 * The selection lives in the client (updated with every snapshot, up to 60 times a second). This
 * component copies it into React state on a timer: React re-renders only when we ask, not per frame.
 */
export function Inspector({ client, lens = 'family' }: { client: SimulationClient; lens?: Lens }) {
  const [selection, setSelection] = useState<Selection | null>(null)

  useEffect(() => {
    const timer = setInterval(() => setSelection(client.selection), REFRESH_MS)
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') client.select(null)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      clearInterval(timer)
      window.removeEventListener('keydown', onKey)
    }
  }, [client])

  if (!selection) return null
  const { id, alive, details } = selection

  return (
    <section className="inspector" aria-label={`Organism ${id}`}>
      <header className="inspector-header">
        {details && <span className="swatch" style={{ background: lensColorOfTraits(lens, details.traits) }} />}
        <h2>Organism #{id}</h2>
        <span className={alive ? 'status alive' : 'status dead'}>{alive ? 'alive' : 'died'}</span>
        <button type="button" className="close" onClick={() => client.select(null)} aria-label="Close (Escape)">
          ×
        </button>
      </header>

      {!details ? (
        <p className="inspector-empty">No longer in the dish.</p>
      ) : (
        <>
          {!alive && <p className="inspector-note">Last seen at tick {details.tick}.</p>}

          <dl className="facts">
            <dt>Generation</dt>
            <dd>{details.generation}</dd>
            <dt>Parent</dt>
            <dd>
              {details.parentId === null ? (
                'founder'
              ) : details.parentAlive ? (
                <button type="button" className="link" onClick={() => client.select(details.parentId)}>
                  #{details.parentId}
                </button>
              ) : (
                <span className="muted">#{details.parentId} (dead)</span>
              )}
            </dd>
            <dt>Living children</dt>
            <dd>{details.livingChildren}</dd>
          </dl>

          <Meter
            label="Energy"
            value={details.energy}
            max={details.traits.reproductionThreshold}
            text={`${details.energy.toFixed(0)} / ${details.traits.reproductionThreshold.toFixed(0)}`}
            hint="Splits in two when full"
          />
          <Meter
            label="Age"
            value={details.age}
            max={details.maxAge}
            text={`${Math.floor(details.age)} / ${details.maxAge}${details.age < details.adultAge ? ' · young' : ''}`}
            hint={`Ages ×${details.traits.metabolism.toFixed(2)} per tick (its metabolism). Can split from age ${Math.round(details.adultAge)}; dies of old age when full`}
          />

          <h3>Genes</h3>
          <p className="inspector-note">Bar: where the gene sits in its range. Value: the trait it gives.</p>
          {GENE_NAMES.map((name) => (
            <Meter
              key={name}
              label={GENE_LABELS[name]}
              value={details.genes[name]}
              max={1}
              text={formatTrait[name](details.traits[name])}
              hint={GENE_DEFS[name].description}
              color={name === 'hue' ? organismColor(details.traits.hue) : undefined}
            />
          ))}
        </>
      )}
    </section>
  )
}

function Meter(props: { label: string; value: number; max: number; text: string; hint: string; color?: string }) {
  const fraction = Math.min(1, Math.max(0, props.value / props.max))
  return (
    <div className="meter" title={props.hint}>
      <span className="meter-label">{props.label}</span>
      <span className="meter-text">{props.text}</span>
      <span className="meter-bar">
        <span style={{ width: `${fraction * 100}%`, background: props.color }} />
      </span>
    </div>
  )
}
