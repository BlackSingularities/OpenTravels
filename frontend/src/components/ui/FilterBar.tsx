import {
  useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react'
import AppIcon, { type AppIconName } from '../icons/AppIcon'
import Popover from './Popover'
import { t } from '../../i18n'

/**
 * The application's one filter toolbar.
 *
 * Every view used to lay its own `<select>`s out in a flex row; in the app top
 * bar that row is `nowrap`, so the controls simply ran off the right edge of
 * the screen. Here the row is a measured scroller: controls that do not fit are
 * moved into a "Więcej" popover instead of overflowing, and the panels of the
 * controls themselves are portalled (see `Popover`) so they are never clipped.
 */

export interface FilterOption {
  value: string
  label: string
  hint?: string
  count?: number
  /** Accent colour for the option's dot. */
  color?: string
}

// ── Pill: a labelled value that opens a list ──────────────────────────────────

interface PillProps {
  label: string
  value?: string
  options: FilterOption[]
  onChange: (value: string) => void
  allLabel?: string
  icon?: AppIconName
  /** Force the search box on/off; by default it appears above 8 options. */
  searchable?: boolean
  /** A control that always carries a value (a mode switch): never shown as "filtered". */
  neutral?: boolean
  className?: string
}

export function FilterPill({
  label, value, options, onChange, allLabel = t('Wszystkie'), icon, searchable, neutral, className,
}: PillProps) {
  const btn = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const id = useId()

  const withSearch = searchable ?? options.length > 8
  const current = options.find(o => o.value === value)
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return options
    return options.filter(o => o.label.toLowerCase().includes(needle) || (o.hint ?? '').toLowerCase().includes(needle))
  }, [options, q])

  useEffect(() => { if (!open) setQ('') }, [open])

  const pick = (v: string) => { onChange(v); setOpen(false) }

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`fb-pill${current && !neutral ? ' is-set' : ''}${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
        onClick={() => setOpen(o => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title={current ? `${label}: ${current.label}` : label}
      >
        {icon && <AppIcon name={icon} size={13} />}
        <span className="fb-pill__label">{label}</span>
        <span className="fb-pill__value">{current ? current.label : allLabel}</span>
        <AppIcon name="chevron-down" size={12} />
      </button>

      <Popover anchor={btn} open={open} onClose={() => setOpen(false)} label={label} className="fb-menu">
        {withSearch && (
          <div className="fb-menu__search">
            <AppIcon name="search" size={13} />
            <input
              autoFocus
              type="search"
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder={t('Szukaj — {label}', { label: label.toLowerCase() })}
            />
          </div>
        )}
        <ul className="fb-menu__list" role="listbox" id={id} aria-label={label}>
          <li>
            <button type="button" role="option" aria-selected={!value}
              className={`fb-menu__item${!value ? ' is-on' : ''}`} onClick={() => pick('')}>
              <span className="fb-menu__text">{allLabel}</span>
              {!value && <AppIcon name="check" size={13} />}
            </button>
          </li>
          {shown.map(o => (
            <li key={o.value}>
              <button type="button" role="option" aria-selected={o.value === value}
                className={`fb-menu__item${o.value === value ? ' is-on' : ''}`} onClick={() => pick(o.value)}>
                {o.color && <i className="fb-menu__dot" style={{ background: o.color }} />}
                <span className="fb-menu__text">
                  {o.label}
                  {o.hint && <small>{o.hint}</small>}
                </span>
                {o.count != null && <span className="fb-menu__count">{o.count}</span>}
                {o.value === value && <AppIcon name="check" size={13} />}
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="fb-menu__empty">{t('Brak wyników')}</li>}
        </ul>
      </Popover>
    </>
  )
}

// ── Toggle: an on/off filter ──────────────────────────────────────────────────

export function FilterToggle({ label, active, onToggle, icon, count, title }: {
  label: string
  active: boolean
  onToggle: () => void
  icon?: AppIconName
  count?: number
  title?: string
}) {
  return (
    <button type="button" className={`fb-pill fb-pill--toggle${active ? ' is-set' : ''}`}
      aria-pressed={active} onClick={onToggle} title={title ?? label}>
      {icon && <AppIcon name={icon} size={13} />}
      <span className="fb-pill__value">{label}</span>
      {count != null && <span className="fb-pill__count">{count}</span>}
    </button>
  )
}

// ── Search field ──────────────────────────────────────────────────────────────

export function FilterSearch({ value, onChange, placeholder, wide }: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  wide?: boolean
}) {
  return (
    <label className={`fb-search${wide ? ' is-wide' : ''}`}>
      <AppIcon name="search" size={14} />
      <input type="search" value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} />
      {value && (
        <button type="button" aria-label={t('Wyczyść wyszukiwanie')} onClick={() => onChange('')}>
          <AppIcon name="close" size={11} />
        </button>
      )}
    </label>
  )
}

// ── The bar itself ────────────────────────────────────────────────────────────

export interface FilterBarProps {
  /** Pinned to the left, never collapsed (usually the search field). */
  lead?: ReactNode
  /** One entry per control; entries that do not fit move into "Więcej". */
  children?: ReactNode
  /** Pinned to the right, never collapsed (sort, view switches). */
  trail?: ReactNode
  /** Number of active filters — drives the reset button. */
  activeCount?: number
  onReset?: () => void
  /** Rendered full-width under the controls (result counts, range inputs). */
  footer?: ReactNode
  className?: string
}

export default function FilterBar({ lead, children, trail, activeCount = 0, onReset, footer, className }: FilterBarProps) {
  const items = useMemo(
    () => ((Array.isArray(children) ? children.flat(3) : children ? [children] : []) as ReactNode[])
      .filter(c => c !== null && c !== undefined && c !== false && c !== true && c !== ''),
    [children],
  )
  const rowRef = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const [visible, setVisible] = useState(items.length)
  const [moreOpen, setMoreOpen] = useState(false)

  // Measure once per layout: how many controls fit on the row? Everything past
  // that point renders inside the overflow popover instead of running off-screen.
  useLayoutEffect(() => {
    const row = rowRef.current
    if (!row) return
    const measure = () => {
      const kids = Array.from(row.children).filter(el => el.hasAttribute('data-fb-item')) as HTMLElement[]
      if (kids.length === 0) { setVisible(0); return }
      const style = getComputedStyle(row)
      const gap = parseFloat(style.columnGap || style.gap || '8') || 8
      const available = row.clientWidth
      let used = 0
      let fit = 0
      for (let i = 0; i < kids.length; i++) {
        const next = used + (fit ? gap : 0) + kids[i].offsetWidth
        // Keep room for the "Więcej" button whenever something will be hidden.
        const reserve = i + 1 < kids.length ? gap + 104 : 0
        if (next + reserve > available) break
        used = next
        fit++
      }
      // Nothing fits at all → every control lives in the overflow popover,
      // which is still better than a row running off the screen.
      setVisible(fit)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(row)
    return () => ro.disconnect()
  }, [items.length])

  const hidden = items.length - Math.min(visible, items.length)

  return (
    <div className={`fbar${className ? ` ${className}` : ''}`}>
      <div className="fbar__main">
        {lead && <div className="fbar__lead">{lead}</div>}
        <div className="fbar__row" ref={rowRef}>
          {items.map((child, i) => (
            <div
              key={i}
              data-fb-item=""
              className="fbar__item"
              style={i >= visible ? { visibility: 'hidden', position: 'absolute', pointerEvents: 'none' } : undefined}
              aria-hidden={i >= visible || undefined}
            >
              {child}
            </div>
          ))}
        </div>
        {hidden > 0 && (
          <>
            <button ref={moreRef} type="button" className={`fb-pill fb-pill--more${moreOpen ? ' is-open' : ''}`}
              onClick={() => setMoreOpen(o => !o)} aria-expanded={moreOpen}>
              <AppIcon name="filter" size={13} />
              <span className="fb-pill__value">{t('Więcej')}</span>
              <span className="fb-pill__count">{hidden}</span>
            </button>
            <Popover anchor={moreRef} open={moreOpen} onClose={() => setMoreOpen(false)} align="end"
              label={t('Pozostałe filtry')} className="fb-more" width={280}>
              <div className="fb-more__list">
                {items.slice(visible).map((child, i) => <div key={i} className="fb-more__item">{child}</div>)}
              </div>
            </Popover>
          </>
        )}
        {trail && <div className="fbar__trail">{trail}</div>}
        {activeCount > 0 && onReset && (
          <button type="button" className="fb-reset" onClick={onReset} title={t('Wyczyść filtry')}>
            <AppIcon name="close" size={12} />
            <span>{t('Wyczyść')}</span>
            <span className="fb-pill__count">{activeCount}</span>
          </button>
        )}
      </div>
      {footer && <div className="fbar__footer">{footer}</div>}
    </div>
  )
}
