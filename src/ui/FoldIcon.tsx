/** A chevron for fold / unfold buttons, pointing towards where the content goes. */
export function FoldIcon({ direction }: { direction: 'left' | 'right' | 'up' | 'down' }) {
  const rotation = { right: 0, down: 90, left: 180, up: 270 }[direction]
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" style={{ transform: `rotate(${rotation}deg)` }}>
      <path d="M5 2 L10 7 L5 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
    </svg>
  )
}
