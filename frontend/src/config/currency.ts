/**
 * The installation's main currency: every sum and every `pricePln` field (the name
 * dates from when it was always PLN) is in it. Like the language it is fixed while
 * the page is open, so constants evaluated on import can use it.
 */
import { CURRENCIES, MAIN_CURRENCY } from './constants'

export const MAIN = MAIN_CURRENCY
export { CURRENCIES }

/** Follow the installation; a change reloads once so every screen uses the new one. */
export function adoptInstanceCurrency(next: string | undefined) {
  if (!next || next === MAIN) return
  localStorage.setItem('currency', next)
  if (localStorage.getItem('currency') === next) window.location.reload()
}
