import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTopBarSlot } from '../../hooks/useTopBarSlot'
import { t } from '../../i18n'
import AppIcon from '../icons/AppIcon'
import BarStats, { type BarStat } from './BarStats'
import { FilterBarFit, type FilterFit } from './FilterBar'
import Popover from './Popover'

/** Space between figures, widest first; below the last one they move under the button. */
const STAT_GAPS = [36, 26, 18]
/** Search field next to the figures: wide, or narrow once the figures had to close up. */
const LEAD = 220
const LEAD_NARROW = 160
const GROUP_GAP = 32

const sum = (els: Iterable<Element>, gap: number) => {
  const widths = Array.from(els, el => (el as HTMLElement).offsetWidth).filter(Boolean)
  return widths.reduce((s, w) => s + w, 0) + gap * Math.max(0, widths.length - 1)
}

/** Room the bar can take: the app top bar minus its own controls, or the content width. */
function roomIn(bar: HTMLElement | null, root: HTMLElement, keepTitle: boolean) {
  if (!bar) return root.clientWidth
  const style = getComputedStyle(bar)
  const gap = parseFloat(style.columnGap) || 0
  const toggle = bar.querySelector<HTMLElement>('.sidebar-toggle-btn')?.offsetWidth ?? 0
  const title = keepTitle ? bar.querySelector('.top-bar-title')?.scrollWidth ?? 0 : 0
  const right = bar.querySelector('.top-bar-right')
  return bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 2 * gap
    - toggle - title - (toggle && title ? 12 : 0) - (right ? sum(right.children, 8) : 0)
}

/** What the filters need with every control on show. */
function toolsWidth(root: HTMLElement, lead: number) {
  const main = root.querySelector('.fbar__main')
  if (!main) return 0
  const items = sum(main.querySelectorAll('[data-fb-item]'), 8)
  const rest = sum(main.querySelectorAll(':scope > .fbar__trail, :scope > .fb-reset'), 8)
  return [main.querySelector('.fbar__lead') ? lead : 0, items, rest].filter(Boolean).reduce((s, w) => s + w + 8, -8)
}

/**
 * The one bar of every page: headline figures and filters, centred in the app
 * top bar (above the content on phones, or where the top bar is taken). When
 * both do not fit, the filters stay and the figures go under a single button.
 */
export default function PageBar({ stats = [], label = '', tools, inline = false, keepTitle = false }: {
  stats?: BarStat[]
  label?: string
  /** A FilterBar. */
  tools?: ReactNode
  /** Stay in the content even on wide screens. */
  inline?: boolean
  /** The page title stays in the top bar next to the figures. */
  keepTitle?: boolean
}) {
  const topSlot = useTopBarSlot(641)
  const slot = inline ? null : topSlot
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  // index into STAT_GAPS; -1 = the figures are under the button
  const [density, setDensity] = useState(0)
  const full = density >= 0

  const measure = useCallback(() => {
    const el = root.current
    if (!el || !el.offsetParent) return
    const room = roomIn(slot ? el.closest<HTMLElement>('.top-bar') : null, el, keepTitle)
    const cells = el.querySelectorAll('.page-bar__line .bar-stat')
    const figures = sum(cells, 0)
    setDensity(STAT_GAPS.findIndex((gap, i) => {
      const tools = toolsWidth(el, i ? LEAD_NARROW : LEAD)
      return figures + gap * Math.max(0, cells.length - 1) + (tools && cells.length ? GROUP_GAP : 0) + tools <= room
    }))
  }, [slot, keepTitle])

  // filters and figures change with every render of the page
  useLayoutEffect(measure)
  useEffect(() => {
    const el = root.current
    if (!el) return
    const ro = new ResizeObserver(measure)
    const bar = slot ? el.closest('.top-bar') : null
    for (const node of [el, bar, bar?.querySelector('.top-bar-right'), bar?.querySelector('.top-bar-title'), el.querySelector('.bar-stats')]) if (node) ro.observe(node)
    return () => ro.disconnect()
  }, [measure, slot])
  useEffect(() => { if (full) setOpen(false) }, [full])

  const hasStats = stats.length > 0
  const toggle = useMemo(() => (!full && hasStats ? (
    <button ref={button} type="button" className={`fb-pill page-bar__toggle${open ? ' is-open' : ''}`}
      aria-haspopup="dialog" aria-expanded={open} title={label} onClick={() => setOpen(o => !o)}>
      <AppIcon name="statistics" size={13} />
      <span className="fb-pill__value">{t('Podsumowanie')}</span>
      <AppIcon name="chevron-down" size={12} />
    </button>
  ) : null), [full, hasStats, open, label])
  const fit = useMemo<FilterFit>(() => ({ all: full, before: toggle }), [full, toggle])

  const bar = (
    <div ref={root} className={`page-bar ${full ? 'is-full' : 'is-tight'}${slot ? '' : ' is-inline'}${keepTitle ? ' keeps-title' : ''}${tools ? ' has-tools' : ''}`}
      style={{ '--lead': `${density > 0 ? LEAD_NARROW : LEAD}px` } as React.CSSProperties}>
      {hasStats && (
        // measured even while hidden, so the figures can come back when there is room
        <div className="page-bar__line" aria-hidden={!full || undefined}
          style={{ '--stat-gap': `${STAT_GAPS[Math.max(0, density)]}px` } as React.CSSProperties}>
          <BarStats stats={stats} label={label} />
        </div>
      )}
      {tools ? <FilterBarFit.Provider value={fit}>{tools}</FilterBarFit.Provider> : toggle}
      <Popover anchor={button} open={open && !full} onClose={() => setOpen(false)} label={label} className="page-bar__panel">
        <BarStats stats={stats} label={label} className="is-grid" />
      </Popover>
    </div>
  )
  return slot ? createPortal(bar, slot) : bar
}
