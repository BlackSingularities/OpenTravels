import { Children, Fragment, isValidElement, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Copy, Pencil, Plus, Trash2 } from '../../components/icons/symbols'
import { locale, t } from '../../i18n'
import { MAIN } from '../../config/currency'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import PageBar from '../../components/ui/PageBar'
import FilterBar, { FilterPill, FilterSearch } from '../../components/ui/FilterBar'
import type { BarStat } from '../../components/ui/BarStats'
import type { AppIconName } from '../../components/icons/AppIcon'

/* Shared building blocks of the travel editor's record steps (Noclegi, Transport,
   Wydatki, Podsumowanie): one header with figures, chip filters with counts,
   rows grouped by day, one empty state and one toast. Forms stay in EditorModal. */

export interface Figure { label: string; value: ReactNode; hint?: string; icon?: AppIconName }

/** Collapse a fragment into its children so FilterBar can place each control on its own. */
const controlsOf = (node: ReactNode): ReactNode[] => {
  const list = Children.toArray(isValidElement(node) && node.type === Fragment ? (node.props as { children?: ReactNode }).children : node)
  return list.flatMap(c => (isValidElement(c) && c.type === Fragment ? controlsOf(c) : [c]))
}

/** A step of the editor, laid out like the app's other pages: figures (with icons) and
 *  filters centred in the app top bar (PageBar), actions on its right. */
export function EdStep({ title = '', figures, actions, toolbar, children, className }: {
  title?: string; figures?: Figure[]; actions?: ReactNode; toolbar?: ReactNode; children: ReactNode; className?: string
}) {
  const [bar, setBar] = useState<HTMLElement | null>(null)
  const wide = useMediaQuery('(min-width: 641px)')
  useEffect(() => { setBar(document.getElementById('topbar-actions')) }, [])
  const stats: BarStat[] = (figures ?? []).map(f => ({ icon: f.icon ?? 'list', label: f.label, value: f.value }))
  const controls = toolbar ? controlsOf(toolbar) : []
  const search = controls.find(c => isValidElement(c) && c.type === FilterSearch)
  const rest = controls.filter(c => c !== search)
  const acts = actions ? <div className="ed-head-actions">{actions}</div> : null
  return <section className={`ed-step${className ? ` ${className}` : ''}`}>
    {(stats.length > 0 || controls.length > 0) && <PageBar label={title} stats={stats}
      tools={controls.length ? <FilterBar lead={search}>{rest}</FilterBar> : undefined} />}
    {acts && (bar && wide ? createPortal(acts, bar) : acts)}
    {children}
  </section>
}

export interface Chip<K extends string> { key: K; label: string; count?: number; icon?: ReactNode }
/** One choice of several (the first one is "all"), as a filter pill like on the registry pages. */
export function EdChips<K extends string>({ chips, value, onChange, label = t('Filtr'), icon }: {
  chips: Chip<K>[]; value: K; onChange: (k: K) => void; label?: string; icon?: AppIconName
}) {
  const [all, ...rest] = chips
  return <FilterPill label={label} icon={icon} value={value === all.key ? undefined : value}
    allLabel={all.count != null ? `${all.label} (${all.count})` : all.label}
    options={rest.map(c => ({ value: c.key, label: c.label, count: c.count }))}
    onChange={v => onChange((v || all.key) as K)} />
}

/** Primary "Dodaj" button; with several kinds it opens a small menu. */
export function EdAdd({ label = t('Dodaj'), options, onAdd }: {
  label?: string; options?: Array<{ key: string; label: string; icon?: ReactNode }>; onAdd: (key?: string) => void
}) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as HTMLElement).closest('.ed-add-menu, .ed-add')) setOpen(false)
    }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close) }
  }, [open])
  if (!options || options.length < 2) {
    return <button type="button" className="btn-primary ed-add" onClick={() => onAdd(options?.[0]?.key)}><Plus size={16} />{label}</button>
  }
  return <>
    <button ref={btn} type="button" className="btn-primary ed-add" aria-haspopup="menu" aria-expanded={open}
      onClick={() => {
        const r = btn.current!.getBoundingClientRect()
        setPos({ top: r.bottom + 6, right: window.innerWidth - r.right }); setOpen(o => !o)
      }}><Plus size={16} />{label}<ChevronDown size={14} /></button>
    {open && pos && createPortal(<div className="ed-add-menu" role="menu" style={{ top: pos.top, right: pos.right }}>
      {options.map(o => <button key={o.key} type="button" role="menuitem" onClick={() => { setOpen(false); onAdd(o.key) }}>{o.icon}{o.label}</button>)}
    </div>, document.body)}
  </>
}

/* ── Rows grouped by day ───────────────────────────────────────────────── */

const dayKey = (iso?: string) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : '')

export function groupByDay<T>(items: T[], dateOf: (entry: T) => string | undefined) {
  const sorted = [...items].sort((a, b) => (dateOf(a) || '9999').localeCompare(dateOf(b) || '9999'))
  const groups: Array<{ day: string; items: T[] }> = []
  for (const it of sorted) {
    const d = dayKey(dateOf(it))
    const last = groups[groups.length - 1]
    if (last && last.day === d) last.items.push(it); else groups.push({ day: d, items: [it] })
  }
  return groups
}

const dayDate = (day: string) => new Date(`${day}T12:00:00Z`)
export function dayLabel(day: string, tripStart?: string) {
  if (!day) return { main: t('Bez daty'), sub: '' }
  const d = dayDate(day)
  const main = d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  let sub = ''
  if (tripStart && dayKey(tripStart)) {
    const n = Math.round((d.getTime() - dayDate(dayKey(tripStart)).getTime()) / 86400000) + 1
    sub = n >= 1 ? t('Dzień {n}', { n }) : n === 0 ? t('Dzień przed wyjazdem') : t('{x} dni przed wyjazdem', { x: -n + 1 })
  }
  return { main, sub }
}

export function EdDays<T>({ items, dateOf, tripStart, render }: {
  items: T[]; dateOf: (entry: T) => string | undefined; tripStart?: string; render: (entry: T) => ReactNode
}) {
  return <div className="ed-days">
    {groupByDay(items, dateOf).map(g => {
      const l = dayLabel(g.day, tripStart)
      return <section key={g.day || 'none'} className="ed-day">
        <h3 className="ed-day-head"><span>{l.main}</span>{l.sub && <small>{l.sub}</small>}</h3>
        <div className="ed-rows">{g.items.map(render)}</div>
      </section>
    })}
  </div>
}

export interface RowAction { label: string; icon: ReactNode; onClick: () => void; danger?: boolean }

export function EdRow({ icon, media, tone, title, meta, badges, price, priceNote, time, onOpen, onEdit, onDuplicate, onDelete, extraActions }: {
  icon?: ReactNode; media?: ReactNode; tone?: string; title: ReactNode; meta?: Array<ReactNode | false | null | undefined>
  badges?: ReactNode; price?: string; priceNote?: string; time?: string
  onOpen: () => void; onEdit?: () => void; onDuplicate?: () => void; onDelete?: () => void; extraActions?: RowAction[]
}) {
  const stop = (fn?: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn?.() }
  const parts = (meta ?? []).filter(Boolean)
  return <div className={`ed-row${tone ? ` is-${tone}` : ''}`} role="button" tabIndex={0} onClick={onOpen}
    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen() } }}>
    <span className="ed-row-time">{time}</span>
    <span className={`ed-row-icon${media ? ' has-media' : ''}`} aria-hidden="true">{media ?? icon}</span>
    <span className="ed-row-body">
      <span className="ed-row-title"><span className="ed-row-title-text">{title}</span>{badges}</span>
      {parts.length > 0 && <span className="ed-row-meta">{parts.map((p, i) => <span key={i}>{p}</span>)}</span>}
    </span>
    {(price || priceNote) && <span className="ed-row-price">{price && <b>{price}</b>}{priceNote && <small>{priceNote}</small>}</span>}
    <span className="ed-row-actions">
      {extraActions?.map(a => <button key={a.label} type="button" title={a.label} aria-label={a.label} className={a.danger ? 'is-danger' : undefined} onClick={stop(a.onClick)}>{a.icon}</button>)}
      <button type="button" title={t('Edytuj')} aria-label={t('Edytuj')} onClick={stop(onEdit ?? onOpen)}><Pencil size={15} /></button>
      {onDuplicate && <button type="button" title={t('Duplikuj')} aria-label={t('Duplikuj')} onClick={stop(onDuplicate)}><Copy size={15} /></button>}
      {onDelete && <button type="button" title={t('Usuń')} aria-label={t('Usuń')} className="is-danger" onClick={stop(onDelete)}><Trash2 size={15} /></button>}
    </span>
  </div>
}

export function EdBadge({ tone = 'neutral', title, children }: { tone?: 'ok' | 'info' | 'warn' | 'neutral'; title?: string; children: ReactNode }) {
  return <span className={`ed-badge is-${tone}`} title={title}>{children}</span>
}

export function EdEmpty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return <div className="ed-empty">
    {icon && <span className="ed-empty-icon" aria-hidden="true">{icon}</span>}
    <strong>{title}</strong>
    {text && <p>{text}</p>}
    {action}
  </div>
}

export function EdLoading({ rows = 3 }: { rows?: number }) {
  return <div className="ed-rows ed-loading" aria-busy="true" aria-label={t('Wczytywanie')}>
    {Array.from({ length: rows }, (_, i) => <div key={i} className="ed-row is-skeleton"><span /><span /><span /></div>)}
  </div>
}

/** Small transient confirmation, bottom-centre. */
export function useEdToast() {
  const [msg, setMsg] = useState<{ text: string; tone: 'ok' | 'bad' } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const show = (text: string, tone: 'ok' | 'bad' = 'ok') => {
    setMsg({ text, tone }); window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMsg(null), tone === 'bad' ? 5000 : 2200)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const node = msg ? createPortal(<div className={`ed-toast is-${msg.tone}`} role="status">{msg.text}</div>, document.body) : null
  return { show, node }
}

/* ── Formatting ────────────────────────────────────────────────────────── */

export const fmtMoney = (n: number, cur = MAIN) =>
  `${n.toLocaleString(locale, { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })} ${cur}`

export const fmtTime = (iso?: string) => (iso && /T\d{2}:\d{2}/.test(iso) ? iso.slice(11, 16) : '')

export const fmtShortDate = (iso?: string) => {
  const d = dayKey(iso)
  return d ? dayDate(d).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }) : ''
}

/** Sum of PLN values; returns null when nothing has a price. */
export function sumPln<T>(items: T[], pln: (entry: T) => number | null | undefined) {
  let total = 0; let any = false
  for (const it of items) { const v = pln(it); if (typeof v === 'number' && Number.isFinite(v) && v > 0) { total += v; any = true } }
  return any ? total : null
}
