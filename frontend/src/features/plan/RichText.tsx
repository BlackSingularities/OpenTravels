import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { htmlToMd, mdToHtml, nodesToMd } from './markdownHtml'
import { setActiveEditor } from './ribbonTarget'
import { t } from '../../i18n'

interface Props {
  value: string
  onChange: (md: string) => void
  placeholder?: string
  label: string
  /** "/" typed on an empty line: caller opens the insert menu at this rect. */
  onSlash?: (rect: DOMRect) => void
  /** Ctrl+V of a table or a multi-line schedule — caller turns it into a card. */
  onStructuredPaste?: (payload: { html: string; text: string }) => boolean
  className?: string
}

/** WYSIWYG text block. Uncontrolled contenteditable, markdown in and out. */
export default function RichText({ value, onChange, placeholder, label, onSlash, onStructuredPaste, className = '' }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const lastMd = useRef<string | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el || value === lastMd.current) return
    el.innerHTML = mdToHtml(value) || '<p><br></p>'
    lastMd.current = value
    el.classList.toggle('is-empty', !value.trim())
  }, [value])

  const emit = () => {
    const el = ref.current; if (!el) return
    const md = nodesToMd(el.childNodes)
    el.classList.toggle('is-empty', !el.textContent?.trim() && !el.querySelector('li'))
    if (md === lastMd.current) return
    lastMd.current = md; onChange(md)
  }

  const currentBlock = (): HTMLElement | null => {
    const sel = window.getSelection(); if (!sel?.anchorNode || !ref.current) return null
    let n: Node | null = sel.anchorNode
    while (n && n.parentNode !== ref.current) n = n.parentNode
    return n instanceof HTMLElement ? n : null
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const mod = e.ctrlKey || e.metaKey
    if (mod && !e.altKey) {
      const k = e.key.toLowerCase()
      const cmd = k === 'b' ? 'bold' : k === 'i' ? 'italic' : null
      if (cmd) { e.preventDefault(); document.execCommand(cmd); emit(); return }
      if (k === 'k') {
        e.preventDefault()
        const url = window.prompt(t('Adres linku'), 'https://')
        if (url && /^https?:\/\//i.test(url)) { document.execCommand('createLink', false, url); emit() }
        return
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      // New items of a task list start unticked.
      requestAnimationFrame(() => { ref.current?.querySelectorAll('ul[data-tasks="1"] > li:not([data-done])').forEach(li => { (li as HTMLElement).dataset.done = '0' }); emit() })
    }
  }

  /** Shortcuts read from what was typed (works for keyboards, IMEs, mobile and automation alike). */
  const onInput = (e: React.FormEvent<HTMLDivElement>) => {
    const ie = e.nativeEvent as InputEvent
    const block = currentBlock()
    if (block?.tagName === 'P' && ie.inputType === 'insertText') {
      const text = (block.textContent ?? '').replace(/\u00a0/g, ' ')
      if (text === '/' && onSlash) {
        block.dataset.slash = '1'
        const sel = window.getSelection()
        const r = sel?.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null
        onSlash(r && (r.width || r.height) ? r : block.getBoundingClientRect())
      } else {
        const m = /^(#|##|-|\*|1\.|>|\[\]) $/.exec(text)
        if (m) {
          const mark = m[1]
          block.innerHTML = '<br>'
          const range = document.createRange(); range.setStart(block, 0); range.collapse(true)
          const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(range)
          if (mark === '#' || mark === '##') document.execCommand('formatBlock', false, mark === '#' ? 'h2' : 'h3')
          else if (mark === '>') document.execCommand('formatBlock', false, 'blockquote')
          else if (mark === '1.') document.execCommand('insertOrderedList')
          else {
            document.execCommand('insertUnorderedList')
            if (mark === '[]') { const ul = currentBlock(); if (ul?.tagName === 'UL') { ul.dataset.tasks = '1'; ul.querySelectorAll('li').forEach(li => { (li as HTMLElement).dataset.done = (li as HTMLElement).dataset.done ?? '0' }) } }
          }
        }
      }
    }
    emit()
  }

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const li = (e.target as HTMLElement).closest('ul[data-tasks="1"] > li') as HTMLElement | null
    if (li) {
      const box = li.getBoundingClientRect()
      if (e.clientX < box.left + 4) { li.dataset.done = li.dataset.done === '1' ? '0' : '1'; emit() }
    }
    const a = (e.target as HTMLElement).closest('a')
    if (a && (e.ctrlKey || e.metaKey)) window.open(a.href, '_blank', 'noopener')
  }

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const html = e.clipboardData.getData('text/html')
    const text = e.clipboardData.getData('text/plain')
    if (onStructuredPaste && html.includes('<table') && onStructuredPaste({ html, text })) { e.preventDefault(); return }
    e.preventDefault()
    const clean = html ? mdToHtml(htmlToMd(html)) : mdToHtml(text)
    document.execCommand('insertHTML', false, clean)
    emit()
  }

  return <div
    ref={ref}
    className={`plan-rich ${className}`}
    contentEditable
    suppressContentEditableWarning
    role="textbox"
    aria-multiline="true"
    aria-label={label}
    data-placeholder={placeholder ?? t('Pisz tutaj… „/” wstawia kartę')}
    onFocus={() => { document.execCommand('defaultParagraphSeparator', false, 'p'); setActiveEditor(ref.current, emit) }}
    onBlur={emit}
    onInput={onInput}
    onKeyDown={onKeyDown}
    onClick={onClick}
    onPaste={onPaste}
  />
}
