/**
 * Translations. Polish text in the code is the key: `t('Zapisz')` returns it as it
 * is, or its English counterpart from `en.ts`. `{name}` is replaced from `vars`.
 *
 * The language is fixed while the page is open (changing it reloads), so `t` also
 * works in constants evaluated on import.
 */
import en from './en'

export type Lang = 'pl' | 'en'

const KEY = 'lang'
const stored = localStorage.getItem(KEY)

export const lang: Lang = stored === 'en' ? 'en' : 'pl'
export const locale = lang === 'en' ? 'en-GB' : 'pl-PL'
document.documentElement.lang = lang

export function t(text: string, vars?: Record<string, string | number | null | undefined>): string {
  const base = lang === 'en' ? en[text] ?? text : text
  return vars ? base.replace(/\{(\w+)\}/g, (all, name) => String(vars[name] ?? all)) : base
}

/** Count noun. Polish has three forms, English two: `tn(5, 'dzień', 'dni', 'dni')`. */
export function tn(n: number, one: string, few: string, many: string): string {
  if (lang === 'en') return t(n === 1 ? one : many)
  if (n === 1) return one
  const d = n % 10, h = n % 100
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many
}

export function setLang(next: Lang) {
  localStorage.setItem(KEY, next)
  if (next !== lang) window.location.reload()
}

/** Follow the language of the installation until this browser picks its own. */
export function adoptInstanceLang(next: Lang) {
  if (!stored && next !== lang) setLang(next)
}
