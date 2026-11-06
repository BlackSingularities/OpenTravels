import { useRef, useState } from 'react'
import { Bold, Italic, Strikethrough, List, ListOrdered, ListChecks, Heading3, Link2, Code } from 'lucide-react'
import MarkdownText from '../../ui/MarkdownText'
import { mdShortcut, runMd, type MdAction } from './mdEdit'

export const MD_TOOLS: { action: MdAction; icon: typeof Bold; title: string }[] = [
  { action: 'bold', icon: Bold, title: 'Pogrubienie (Ctrl+B)' },
  { action: 'italic', icon: Italic, title: 'Kursywa (Ctrl+I)' },
  { action: 'strike', icon: Strikethrough, title: 'Przekreślenie' },
  { action: 'code', icon: Code, title: 'Kod / numer rezerwacji (Ctrl+E)' },
  { action: 'heading', icon: Heading3, title: 'Nagłówek' },
  { action: 'list', icon: List, title: 'Lista punktowana' },
  { action: 'numbered', icon: ListOrdered, title: 'Lista numerowana' },
  { action: 'check', icon: ListChecks, title: 'Lista zadań' },
  { action: 'link', icon: Link2, title: 'Link (Ctrl+K)' },
]

export function MdToolbar({ target, onValue, className = '' }: { target: () => HTMLTextAreaElement | null; onValue: (v: string) => void; className?: string }) {
  return <div className={`plan-md-tools ${className}`} role="toolbar" aria-label="Formatowanie markdown" onMouseDown={e => e.preventDefault()}>
    {MD_TOOLS.map(({ action, icon: Icon, title }) => <button key={action} type="button" className="plan-tb-btn" title={title} aria-label={title}
      onClick={() => {
        const el = target(); if (!el) return
        const url = action === 'link' ? window.prompt('Adres linku', 'https://') : undefined
        if (url === null) return
        runMd(el, action, onValue, url)
      }}><Icon size={14} /></button>)}
  </div>
}

/** Markdown text field: rendered preview until focused, then textarea + formatting toolbar. Height is capped, content scrolls. */
export default function MarkdownField({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string }) {
  const [editing, setEditing] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  if (!editing) {
    return <div className="plan-md-field is-preview" tabIndex={0} role="button" aria-label={`${label} — kliknij, aby edytować`}
      onClick={e => { if (!(e.target as HTMLElement).closest('a')) setEditing(true) }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); setEditing(true) } }}>
      {value.trim() ? <MarkdownText text={value} className="plan-md" /> : <span className="plan-md-placeholder">{placeholder ?? 'Kliknij, aby dodać opis'}</span>}
    </div>
  }
  return <div className="plan-md-field is-editing" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setEditing(false) }}>
    <MdToolbar target={() => ref.current} onValue={onChange} />
    <textarea ref={ref} autoFocus aria-label={label} value={value} placeholder={placeholder}
      onChange={e => onChange(e.target.value)}
      onKeyDown={e => { if (mdShortcut(e, onChange)) return; if (e.key === 'Escape') { e.preventDefault(); setEditing(false) } }} />
  </div>
}
