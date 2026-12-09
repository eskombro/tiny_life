import type { ReactNode } from 'react'
import { FoldIcon } from './FoldIcon.tsx'

/**
 * A section title that folds its section: a button with a chevron (▸ folded, ▾ open), placed inside
 * the section's heading. `controls` is the id of what it shows and hides (aria-controls), so assistive
 * tech announces it as a disclosure ("expanded" / "collapsed").
 *
 * `changed`: some setting inside differs from the scenario. Shown as a small red dot only while
 * folded, so a change is never hidden away unnoticed (open, the values themselves are red).
 */
export function FoldTitle(props: { open: boolean; onToggle: () => void; controls: string; changed?: boolean; children: ReactNode }) {
  const { open, onToggle, controls, changed = false, children } = props
  return (
    <button type="button" className="fold-title" aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      <FoldIcon direction={open ? 'down' : 'right'} />
      {children}
      {!open && changed && <span className="fold-changed" title="Some settings here differ from the scenario" aria-label="(changed)" />}
    </button>
  )
}
