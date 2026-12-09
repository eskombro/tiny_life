import { useEffect } from 'react'
import { LENSES, type Lens } from '../render/lens.ts'

/** Key L moves to the next lens, wherever the picker is (on a phone it's inside the closed menu). */
export function useLensShortcut(lens: Lens, onChange: (lens: Lens) => void): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.key.toLowerCase() !== 'l') return
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) return
      const i = LENSES.findIndex((l) => l.id === lens)
      onChange(LENSES[(i + 1) % LENSES.length].id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lens, onChange])
}
