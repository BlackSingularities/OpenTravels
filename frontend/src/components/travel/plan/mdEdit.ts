import { t } from '../../../i18n'
/** Markdown helpers for plain <textarea> editors (cells, day descriptions). */

export type MdAction = 'bold' | 'italic' | 'strike' | 'code' | 'list' | 'numbered' | 'heading' | 'link' | 'check'

const WRAP: Partial<Record<MdAction, string>> = { bold: '**', italic: '*', strike: '~~', code: '`' }
const PREFIX: Partial<Record<MdAction, string>> = { list: '- ', numbered: '1. ', heading: '### ', check: '- [ ] ' }

/** Applies a markdown action to the textarea selection; returns new value and selection. */
export function applyMd(value: string, start: number, end: number, action: MdAction, url?: string): { value: string; start: number; end: number } {
  const wrap = WRAP[action]
  if (wrap) {
    const sel = value.slice(start, end)
    // Toggle off when the selection is already wrapped.
    if (value.slice(start - wrap.length, start) === wrap && value.slice(end, end + wrap.length) === wrap) {
      return { value: value.slice(0, start - wrap.length) + sel + value.slice(end + wrap.length), start: start - wrap.length, end: end - wrap.length }
    }
    const body = sel || 'tekst'
    return { value: value.slice(0, start) + wrap + body + wrap + value.slice(end), start: start + wrap.length, end: start + wrap.length + body.length }
  }
  if (action === 'link') {
    const label = value.slice(start, end) || 'link'
    const ins = `[${label}](${url || 'https://'})`
    return { value: value.slice(0, start) + ins + value.slice(end), start: start + 1, end: start + 1 + label.length }
  }
  const prefix = PREFIX[action]!
  const lineStart = value.lastIndexOf('\n', start - 1) + 1
  const lineEnd = (() => { const i = value.indexOf('\n', end); return i < 0 ? value.length : i })()
  const lines = value.slice(lineStart, lineEnd).split('\n')
  const all = lines.every(l => l.startsWith(prefix))
  const next = lines.map((l, i) => all ? l.slice(prefix.length) : (action === 'numbered' ? `${i + 1}. ` : prefix) + l.replace(/^(#{1,3}\s|[-*]\s(\[[ x]\]\s)?|\d+[.)]\s)/, '')).join('\n')
  return { value: value.slice(0, lineStart) + next + value.slice(lineEnd), start: lineStart, end: lineStart + next.length }
}

export function runMd(el: HTMLTextAreaElement, action: MdAction, onValue: (v: string) => void, url?: string) {
  const r = applyMd(el.value, el.selectionStart, el.selectionEnd, action, url)
  onValue(r.value)
  requestAnimationFrame(() => { el.focus(); el.setSelectionRange(r.start, r.end) })
}

/** Ctrl/Cmd+B / I / K shortcuts. Returns true when handled. */
export function mdShortcut(e: React.KeyboardEvent<HTMLTextAreaElement>, onValue: (v: string) => void) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return false
  const map: Record<string, MdAction> = { b: 'bold', i: 'italic', k: 'link', e: 'code' }
  const action = map[e.key.toLowerCase()]
  if (!action) return false
  e.preventDefault()
  runMd(e.currentTarget, action, onValue, action === 'link' ? window.prompt(t('Adres linku'), 'https://') ?? undefined : undefined)
  return true
}
