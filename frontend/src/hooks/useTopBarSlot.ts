import { useEffect, useState } from 'react'
import { useMediaQuery } from './useMediaQuery'

/**
 * The app top bar's `#topbar-slot` (rendered by TopBar) on wide screens, else null.
 * Pages portal their header controls into it — `slot ? createPortal(x, slot) : x`.
 */
export function useTopBarSlot(minWidth = 1000): HTMLElement | null {
  const wide = useMediaQuery(`(min-width: ${minWidth}px)`)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useEffect(() => { setSlot(document.getElementById('topbar-slot')) }, [])
  return wide ? slot : null
}
