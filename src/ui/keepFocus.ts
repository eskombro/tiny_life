import type { MouseEvent } from 'react'

/**
 * For a button's onMouseDown. Clicking a button with the mouse would focus it, and browsers make
 * Space press the focused button: after clicking Step, Space would step again (or Reset!) instead of
 * pause / resume. So a mouse click doesn't take focus. Keyboard users reaching a button with Tab still
 * get the normal behaviour: Space presses the button they chose.
 */
export const keepFocus = (event: MouseEvent) => event.preventDefault()
