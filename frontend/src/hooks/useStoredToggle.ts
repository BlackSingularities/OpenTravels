import { useCallback, useState } from 'react'

/** A boolean remembered in localStorage (e.g. whether a side map is shown). */
export function useStoredToggle(key: string, initial = true): [boolean, () => void] {
  const [on, setOn] = useState(() => {
    try { const v = localStorage.getItem(key); return v == null ? initial : v === '1' } catch { return initial }
  })
  const toggle = useCallback(() => setOn(o => {
    try { localStorage.setItem(key, o ? '0' : '1') } catch { /* private mode */ }
    return !o
  }), [key])
  return [on, toggle]
}
