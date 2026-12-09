import { useEffect } from 'react'
import { FeedIcon, PointerIcon } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'

/**
 * What a click on the dish does:
 *   - select: pick an organism for the inspector (empty space deselects);
 *   - feed:   drop a few pellets where you click (organisms are not selected).
 */
export type Tool = 'select' | 'feed'

const TOOLS: { id: Tool; label: string; key: string; icon: typeof PointerIcon }[] = [
  { id: 'select', label: 'Select organisms', key: 'V', icon: PointerIcon },
  { id: 'feed', label: 'Drop food', key: 'F', icon: FeedIcon },
]

/**
 * The tool palette floating over the dish's corner: two icon buttons, one of them pressed.
 * A radio group to assistive tech (exactly one is on). Keys: V = select, F = feed.
 */
export function ToolPicker({ tool, onChange }: { tool: Tool; onChange: (tool: Tool) => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Not while typing or choosing in a form control, and not a browser shortcut (Cmd+F…).
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) return
      const match = TOOLS.find((t) => t.key === event.key.toUpperCase())
      if (match) onChange(match.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onChange])

  return (
    <div className="tools" role="radiogroup" aria-label="Click tool">
      {TOOLS.map(({ id, label, key, icon: Icon }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={tool === id}
          aria-label={label}
          title={`${label} (${key})`}
          className={tool === id ? 'tool active' : 'tool'}
          onMouseDown={keepFocus}
          onClick={() => onChange(id)}
        >
          <Icon />
        </button>
      ))}
    </div>
  )
}
