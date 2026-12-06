import { nodesToMd } from './markdownHtml'

/** The text block the ribbon formats: the last one that had focus. */
let active: { el: HTMLElement; emit: () => void } | null = null
const listeners = new Set<() => void>()

export function setActiveEditor(el: HTMLElement | null, emit: () => void) {
  active = el ? { el, emit } : null
  listeners.forEach(l => l())
}

export const getActiveEditor = () => (active && document.contains(active.el) ? active : null)

export function onActiveEditorChange(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } }

/** Runs a formatting command in the active block, restoring focus first. */
export function format(cmd: string, value?: string) {
  const a = getActiveEditor(); if (!a) return false
  if (!a.el.contains(document.activeElement) && document.activeElement !== a.el) a.el.focus()
  document.execCommand(cmd, false, value)
  a.emit()
  return true
}

export function toggleTaskList() {
  const a = getActiveEditor(); if (!a) return
  a.el.focus()
  const sel = window.getSelection()
  let n: Node | null = sel?.anchorNode ?? null
  while (n && n !== a.el && !(n instanceof HTMLElement && (n.tagName === 'UL' || n.tagName === 'OL'))) n = n.parentNode
  if (n instanceof HTMLElement && n.tagName === 'UL') {
    if (n.dataset.tasks === '1') { delete n.dataset.tasks; n.querySelectorAll('li').forEach(li => delete (li as HTMLElement).dataset.done) }
    else { n.dataset.tasks = '1'; n.querySelectorAll('li').forEach(li => { (li as HTMLElement).dataset.done = '0' }) }
  } else {
    document.execCommand('insertUnorderedList')
    let m: Node | null = window.getSelection()?.anchorNode ?? null
    while (m && m !== a.el && !(m instanceof HTMLElement && m.tagName === 'UL')) m = m.parentNode
    if (m instanceof HTMLElement && m.tagName === 'UL') { m.dataset.tasks = '1'; m.querySelectorAll('li').forEach(li => { (li as HTMLElement).dataset.done = '0' }) }
  }
  a.emit()
}

/** Which block style the caret is in, for the ribbon's style picker. */
export function currentStyle(): 'p' | 'h2' | 'h3' | 'blockquote' | null {
  const a = getActiveEditor(); if (!a) return null
  let n: Node | null = window.getSelection()?.anchorNode ?? null
  if (!n || !a.el.contains(n)) return null
  while (n && n.parentNode !== a.el) n = n.parentNode
  const tag = n instanceof HTMLElement ? n.tagName.toLowerCase() : 'p'
  return tag === 'h2' || tag === 'h3' || tag === 'blockquote' ? tag : 'p'
}

/** Splits the active block at the line holding the "/" — returns markdown before and after it. */
export function splitAtSlash(): { before: string; after: string } | null {
  const a = getActiveEditor(); if (!a) return null
  const marker = a.el.querySelector<HTMLElement>('[data-slash="1"]')
  if (!marker) return null
  const kids = Array.from(a.el.childNodes)
  const i = kids.indexOf(marker)
  return { before: htmlNodes(kids.slice(0, i)), after: htmlNodes(kids.slice(i + 1)) }
}

export function clearSlash() {
  getActiveEditor()?.el.querySelectorAll<HTMLElement>('[data-slash]').forEach(el => delete el.dataset.slash)
}

const htmlNodes = (nodes: Node[]) => nodesToMd(nodes)
