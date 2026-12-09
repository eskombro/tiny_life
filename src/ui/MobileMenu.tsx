import { useEffect, type ReactNode } from 'react'
import { CloseIcon, MenuIcon, PauseIcon, PlayIcon } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'
import type { SimControls } from './useSimControls.ts'

export interface MenuSection {
  id: string
  label: string
  content: ReactNode
}

/**
 * The two round buttons floating over the dish on a phone: play / pause, and the menu.
 * They are the only controls on screen while the menu is closed.
 */
export function FloatingButtons(props: { controls: SimControls; menuOpen: boolean; onToggleMenu: () => void }) {
  const { controls, menuOpen, onToggleMenu } = props
  return (
    <div className="fab-bar">
      <button
        type="button"
        className="fab"
        onMouseDown={keepFocus}
        onClick={controls.togglePause}
        aria-label={controls.paused ? 'Resume' : 'Pause'}
      >
        {controls.paused ? <PlayIcon /> : <PauseIcon />}
      </button>
      <button
        type="button"
        className="fab"
        onMouseDown={keepFocus}
        onClick={onToggleMenu}
        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={menuOpen}
        aria-controls="mobile-menu"
      >
        {menuOpen ? <CloseIcon /> : <MenuIcon />}
      </button>
    </div>
  )
}

/**
 * The phone menu: a sheet rising from the bottom, over the lower part of the dish (the top stays
 * visible, so you can watch what a change does). The run controls on top, then one section at a time,
 * chosen with tabs. Escape closes it.
 *
 * Rendered only while open: everything it shows keeps its state elsewhere (App, useSimControls, the
 * worker), so unmounting loses nothing, and closed it costs nothing (the charts stop polling).
 */
export function MobileMenu(props: {
  top: ReactNode
  sections: MenuSection[]
  active: string
  onSelect: (id: string) => void
  onClose: () => void
}) {
  const { top, sections, active, onSelect, onClose } = props

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const current = sections.find((s) => s.id === active) ?? sections[0]
  return (
    <div id="mobile-menu" className="sheet" role="dialog" aria-label="Menu">
      <div className="sheet-top">{top}</div>
      <div className="sheet-tabs" role="tablist">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={s.id === current.id}
            className={s.id === current.id ? 'active' : undefined}
            onMouseDown={keepFocus}
            onClick={() => onSelect(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div className="sheet-body" role="tabpanel">
        {current.content}
      </div>
    </div>
  )
}
