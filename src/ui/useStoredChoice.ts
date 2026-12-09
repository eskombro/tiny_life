import { useState } from 'react'

/**
 * One of a few named options that survives a reload (e.g. the colour lens), kept in localStorage.
 * Like useStoredFlag, for strings: a stored value that is no longer valid (an option was renamed or
 * removed) falls back to `initial` instead of breaking the page.
 */
export function useStoredChoice<T extends string>(key: string, initial: T, isValid: (value: string) => value is T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key)
      return stored !== null && isValid(stored) ? stored : initial
    } catch {
      return initial
    }
  })

  const set = (next: T) => {
    setValue(next)
    try {
      localStorage.setItem(key, next)
    } catch {
      // not remembered, but still applied
    }
  }

  return [value, set]
}
