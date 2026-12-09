import type { ReactNode } from 'react'

// Icons: tiny inline SVGs, so they stay crisp at any size and take the text colour (currentColor).
const icon = (path: ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    {path}
  </svg>
)

export const PlayIcon = () => icon(<path d="M6 4.5v11l9-5.5z" />)
export const PauseIcon = () => icon(<path d="M5.5 4h3v12h-3zM11.5 4h3v12h-3z" />)
/** The classic three lines: "there's a menu here". */
export const MenuIcon = () => icon(<path d="M3 5h14v2H3zM3 9h14v2H3zM3 13h14v2H3z" />)
export const CloseIcon = () =>
  icon(<path d="M5 3.6 10 8.6l5-5L16.4 5l-5 5 5 5-1.4 1.4-5-5-5 5L3.6 15l5-5-5-5z" />)
