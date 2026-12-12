/**
 * „Obejrzyj prezentację”: imported before anything else in main.tsx.
 *
 * Opening `/tour` switches this page into a closed demo: storage lives in memory
 * (nothing is written to the real localStorage, the real session stays as it
 * was), the API client answers from recorded fixtures (see adapter.ts), and the
 * director drives the real interface. A reload leaves the tour.
 */
import { BASE_PATH } from '../../config/env'

const root = BASE_PATH.replace(/\/$/, '')

export const TOUR = typeof window !== 'undefined' && /^\/tour\/?$/.test(window.location.pathname.slice(root.length))

class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  get length() { return this.map.size }
  clear() { this.map.clear() }
  getItem(key: string) { return this.map.has(key) ? this.map.get(key)! : null }
  key(index: number) { return [...this.map.keys()][index] ?? null }
  removeItem(key: string) { this.map.delete(key) }
  setItem(key: string, value: string) { this.map.set(key, String(value)) }
}

if (TOUR) {
  const mem = new MemoryStorage()
  try {
    // Look and language carry over; the account does not.
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (key && !key.startsWith('auth_')) mem.setItem(key, window.localStorage.getItem(key) ?? '')
    }
  } catch { /* storage blocked: the tour still runs on defaults */ }
  if (!mem.getItem('lang')) mem.setItem('lang', navigator.language?.toLowerCase().startsWith('pl') ? 'pl' : 'en')
  mem.setItem('currency', 'PLN')
  mem.setItem('auth_token', 'tour')
  mem.setItem('auth_username', 'ola')
  mem.setItem('auth_is_admin', 'true')
  mem.setItem('auth_user_id', '1')
  Object.defineProperty(window, 'localStorage', { value: mem, configurable: true })
  Object.defineProperty(window, 'sessionStorage', { value: new MemoryStorage(), configurable: true })
  window.history.replaceState(null, '', `${root}/dashboard`)
  document.documentElement.classList.add('tour-on')
}

/** Leave the tour: a full reload brings the real storage and server back. */
export function leaveTour() {
  window.location.href = `${root}/`
}
