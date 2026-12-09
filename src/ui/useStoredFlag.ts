import { useState } from 'react'

/**
 * A yes/no preference that survives a reload (e.g. "the side panel is folded"), kept in localStorage.
 * Like useState, plus: read once at mount, written on every change. localStorage can be unavailable
 * (some private modes throw on access): the flag then simply isn't remembered.
 */
export function useStoredFlag(key: string, initial: boolean): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(key)
      return stored === null ? initial : stored === 'true'
    } catch {
      return initial
    }
  })

  const set = (next: boolean) => {
    setValue(next)
    try {
      localStorage.setItem(key, String(next))
    } catch {
      // not remembered, but still applied
    }
  }

  return [value, set]
}
