import { useSyncExternalStore } from 'react'

/**
 * Whether a CSS media query matches right now, e.g. useMediaQuery('(max-width: 800px)'), kept up
 * to date as the window resizes or the phone rotates.
 *
 * useSyncExternalStore is React's tool for reading something that lives outside React (here, the
 * browser's media query state): give it a way to subscribe to changes and a way to read the current
 * value, and React re-renders exactly when the value changes.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
  )
}
