import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { DATE_RE, REF_TOKEN_RE, detectDateOrder, refDefinitions, refKey } from './planImport'
import { t } from '../../../i18n'

const URL_RE = /(https?:\/\/[^\s<>()]+[^\s<>().,;:!?])/g

export function linkify(text: string, query = ''): ReactNode[] {
  const parts = text.split(URL_RE)
  return parts.map((part, i) => i % 2
    ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{highlight(part.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48), query)}</a>
    : <Fragment key={i}>{highlight(part, query)}</Fragment>)
}

export function highlight(text: string, query: string): ReactNode {
  if (!query) return text
  const lower = text.toLowerCase()
  const q = query.toLowerCase()
  const out: ReactNode[] = []
  let at = 0
  for (let i = lower.indexOf(q); i >= 0; i = lower.indexOf(q, at)) {
    if (i > at) out.push(text.slice(at, i))
    out.push(<mark key={i}>{text.slice(i, i + q.length)}</mark>)
    at = i + q.length
  }
  out.push(text.slice(at))
  return out
}

const WEEKDAYS = [t('nd'), t('pn'), t('wt'), t('śr'), t('cz'), t('pt'), t('sb')]

/** Free-text plan ("Terminarz / Przejazdy / Noclegi") with date rows, section headings and clickable ¦-references. */
export default function PlanTextView({ text, query, fallbackYear, sheetId }: { text: string; query: string; fallbackYear?: number; sheetId: string }) {
  const defs = useMemo(() => refDefinitions(text), [text])
  const [flash, setFlash] = useState('')
  const lines = text.split('\n')
  const order = useMemo(() => detectDateOrder(lines), [text]) // eslint-disable-line react-hooks/exhaustive-deps
  const anchor = (key: string) => `${sheetId}-ref-${encodeURIComponent(key)}`
  const jump = (key: string, n: string) => {
    const el = document.getElementById(anchor(key)) ?? document.querySelector(`[data-ref-sheet="${sheetId}"][data-ref-num="${n}"]`)
    if (!el) return
    key = el.id ? decodeURIComponent(el.id.slice(anchor('').length)) : key
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setFlash(key); window.setTimeout(() => setFlash(f => f === key ? '' : f), 1600)
  }

  const renderRefs = (body: string): ReactNode[] => {
    const out: ReactNode[] = []
    let at = 0
    for (const m of body.matchAll(REF_TOKEN_RE)) {
      const i = m.index ?? 0
      if (i > at) out.push(<Fragment key={`t${i}`}>{linkify(body.slice(at, i).replace(/[−-]\s*$/, ''), query)}</Fragment>)
      const key = refKey(m[1], m[2])
      const def = defs.get(m[1], m[2])
      out.push(def
        ? <button key={`r${i}`} type="button" className="plan-ref" title={def} onClick={() => jump(key, m[1])}><b>{m[1]}</b>{m[2]}</button>
        : <span key={`r${i}`} className="plan-ref is-missing"><b>{m[1]}</b>{m[2]}</span>)
      at = i + m[0].length
    }
    out.push(<Fragment key="end">{linkify(body.slice(at), query)}</Fragment>)
    return out
  }

  const isHeading = (line: string, i: number) => {
    const entry = line.trim()
    if (!entry || entry.length > 42 || DATE_RE.test(entry) || /¦|https?:/.test(entry) || /[.:,;]$/.test(entry)) return false
    const next = lines.slice(i + 1).find(l => l.trim())
    return !!next && (DATE_RE.test(next) || /^\s*\d{1,3}¦/.test(next) || (i === 0 || !lines[i - 1].trim()))
  }

  const matches = (line: string) => !query || line.toLowerCase().includes(query.toLowerCase())

  return <div className="plan-text">{lines.map((line, i) => {
    const entry = line.trim()
    if (!entry) return <div key={i} className="plan-text-gap" />
    const dim = query && !matches(line) ? ' is-dim' : ''
    if (isHeading(line, i)) return <h4 key={i} className={`plan-text-heading${dim}`}>{highlight(entry, query)}</h4>
    const def = entry.match(/^(\d{1,3})¦(\S*)\s*(.*)$/)
    if (def) {
      const key = refKey(def[1], def[2])
      return <div key={i} id={anchor(key)} data-ref-sheet={sheetId} data-ref-num={def[1]} className={`plan-text-def${dim}${flash === key ? ' is-flash' : ''}`}>
        <span className="plan-ref is-static"><b>{def[1]}</b>{def[2]}</span><span>{linkify(def[3], query)}</span>
      </div>
    }
    const date = entry.match(DATE_RE)
    if (date) {
      const d = order === 'md' ? +date[2] : +date[1], m = order === 'md' ? +date[1] : +date[2]
      const y = date[3] ? (+date[3] < 100 ? 2000 + +date[3] : +date[3]) : fallbackYear
      const wd = y ? WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] : ''
      const today = new Date()
      const isToday = y === today.getFullYear() && m === today.getMonth() + 1 && d === today.getDate()
      return <div key={i} className={`plan-text-day${dim}${isToday ? ' is-today' : ''}`}>
        <span className="plan-text-date"><b>{String(d).padStart(2, '0')}.{String(m).padStart(2, '0')}</b>{wd && <small>{wd}</small>}</span>
        <span className="plan-text-route">{renderRefs(entry.slice(date[0].length).trim())}</span>
      </div>
    }
    return <p key={i} className={`plan-text-line${dim}`}>{renderRefs(line)}</p>
  })}</div>
}
