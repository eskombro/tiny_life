import { useStoredFlag } from './useStoredFlag.ts'

/**
 * Whether a sidebar section is open, and a toggle. Remembered per section; `openByDefault` is the
 * state before the visitor has ever toggled it.
 * `key`: a stable name for the section, e.g. 'environment' or 'environment.food'.
 */
export function useFold(key: string, openByDefault: boolean): [open: boolean, toggle: () => void] {
  const [open, setOpen] = useStoredFlag(`tinylife.open.${key}`, openByDefault)
  return [open, () => setOpen(!open)]
}
