import { useEffect, type ReactNode } from 'react'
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

// Icons: tiny inline SVGs, so they stay crisp at any size and take the text colour (currentColor).
const icon = (path: ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    {path}
  </svg>
)
const PlayIcon = () => icon(<path d="M6 4.5v11l9-5.5z" />)
const PauseIcon = () => icon(<path d="M5.5 4h3v12h-3zM11.5 4h3v12h-3z" />)
const MenuIcon = () => icon(<path d="M3 5h14v2H3zM3 9h14v2H3zM3 13h14v2H3z" />)
const CloseIcon = () =>
  icon(<path d="M5 3.6 10 8.6l5-5L16.4 5l-5 5 5 5-1.4 1.4-5-5-5 5L3.6 15l5-5-5-5z" />)
