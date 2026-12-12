import { useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { formatDate } from '../../utils/formatters'
import AppIcon, { type AppIconName } from '../icons/AppIcon'
import BarStats, { type BarStat } from '../ui/BarStats'
import EmptyState from '../ui/EmptyState'
import FilterBar, { FilterPill, FilterSearch, FilterToggle } from '../ui/FilterBar'
import { t } from '../../i18n'

/**
 * The registry list shared by Transport, Noclegi, Aktywności i zakupy and
 * Wydatki: a figures line (top bar or above the list), category chips, search,
 * selects, sort, a date/number range, then month groups of tiles or a table.
 * Pages only describe their records; tiles and table cells are theirs.
 */

export interface RegistryChip<T> { key: string; label: string; color?: string; icon?: ReactNode; match: (item: T) => boolean }
export interface RegistrySelect<T> { key: string; /** Short name shown on the pill, e.g. "Kraj". Falls back to `all`. */ label?: string; all: string; options: Array<{ value: string; label: string }>; value: (item: T) => string | undefined }
export interface RegistrySort<T> { value: string; label: string; compare: (a: T, b: T) => number; /** groups by month while active */ byDate?: boolean }
export interface RegistryRange<T> { key: string; label: string; kind: 'date' | 'number'; value: (item: T) => string | number | null | undefined }
export interface RegistryColumn<T> { label: string; cell: (item: T) => ReactNode; num?: boolean }

export interface RegistryListProps<T> {
  items: T[]
  isLoading?: boolean
  itemKey: (item: T) => string
  /** DOM id of an item's tile/row, so a page can scroll to it */
  domId?: (item: T) => string | undefined
  /** YYYY-MM-DD used for month groups. */
  dateOf: (item: T) => string
  searchText: (item: T) => string
  searchPlaceholder: string
  stats: (items: T[]) => BarStat[]
  statsLabel: string
  statsSlot?: HTMLElement | null
  groupSummary?: (items: T[]) => string
  /** Optional block between the toolbar and the list, fed the filtered items. */
  overview?: (items: T[]) => ReactNode
  chips?: RegistryChip<T>[]
  selects?: RegistrySelect<T>[]
  sorts: RegistrySort<T>[]
  ranges?: RegistryRange<T>[]
  layout: 'grid' | 'table'
  tile: (item: T) => ReactNode
  columns: RegistryColumn<T>[]
  onOpen: (item: T) => void
  /** Minimum tile width, px. */
  tileMin?: number
  empty: { icon: AppIconName; title: string }
}

// month groups are opt-in; the choice is remembered per browser
const GROUP_KEY = 'registry:groupByMonth'
const readGrouped = () => { try { return localStorage.getItem(GROUP_KEY) === '1' } catch { return false } }
const writeGrouped = (v: boolean) => { try { localStorage.setItem(GROUP_KEY, v ? '1' : '0') } catch { /* private mode */ } }

const monthOf = (date: string) => (/^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : '')

export default function RegistryList<T>(p: RegistryListProps<T>) {
  const [chip, setChip] = useState('all')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [sort, setSort] = useState(p.sorts[0].value)
  const [moreOpen, setMoreOpen] = useState(false)
  const [range, setRange] = useState<Record<string, string>>({})
  const [grouped, setGrouped] = useState(readGrouped)
  const toggleGrouped = () => setGrouped(g => { writeGrouped(!g); return !g })

  const chips = useMemo(
    () => (p.chips ?? []).map(c => ({ ...c, n: p.items.filter(c.match).length })).filter(c => c.n > 0),
    [p.chips, p.items],
  )
  const rangeCount = Object.values(range).filter(Boolean).length
  const sortDef = p.sorts.find(s => s.value === sort) ?? p.sorts[0]

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const active = chips.find(c => c.key === chip)
    const out = p.items.filter(item => {
      if (active && !active.match(item)) return false
      if (q && !p.searchText(item).toLowerCase().includes(q)) return false
      for (const s of p.selects ?? []) if (selected[s.key] && s.value(item) !== selected[s.key]) return false
      for (const r of p.ranges ?? []) {
        const from = range[`${r.key}:from`], to = range[`${r.key}:to`]
        if (!from && !to) continue
        const v = r.value(item)
        if (v == null || v === '') return false
        if (r.kind === 'date') {
          const d = String(v).slice(0, 10)
          if ((from && d < from) || (to && d > to)) return false
        } else if ((from && Number(v) < Number(from)) || (to && Number(v) > Number(to))) return false
      }
      return true
    })
    return out.sort(sortDef.compare)
  }, [p.items, p.selects, p.ranges, p.searchText, chips, chip, search, selected, range, sortDef])

  const groups = useMemo(() => {
    if (!grouped || !sortDef.byDate) return [{ key: 'all', items: filtered }]
    const map = new Map<string, T[]>()
    for (const item of filtered) {
      const k = monthOf(p.dateOf(item)) || 'none'
      map.set(k, [...(map.get(k) ?? []), item])
    }
    return [...map.entries()].map(([key, items]) => ({ key, items }))
  }, [filtered, sortDef, grouped, p])

  const statsLine = <BarStats className="reg-stats" label={p.statsLabel} stats={p.stats(filtered)} />
  const filtersActive = chip !== 'all' || !!search || Object.values(selected).some(Boolean) || rangeCount > 0
  const reset = () => { setChip('all'); setSearch(''); setSelected({}); setRange({}) }

  const activeCount =
    (chip !== 'all' ? 1 : 0) + (search ? 1 : 0) +
    Object.values(selected).filter(Boolean).length + rangeCount

  const tools = (
    <FilterBar
      className="reg-filters"
      lead={<FilterSearch value={search} onChange={setSearch} placeholder={p.searchPlaceholder} />}
      trail={
        <FilterPill label={t('Sortowanie')} icon="statistics" value={sort} allLabel={t('Domyślne')}
          options={p.sorts.map(s => ({ value: s.value, label: s.label }))}
          onChange={v => setSort(v || p.sorts[0].value)} />
      }
      activeCount={activeCount}
      onReset={reset}
    >
      {(p.selects ?? []).filter(s => s.options.length > 1).map(s => (
        <FilterPill
          key={s.key}
          label={s.label ?? s.all}
          value={selected[s.key] || undefined}
          allLabel={s.all}
          options={s.options}
          onChange={v => setSelected(prev => ({ ...prev, [s.key]: v }))}
        />
      ))}
      {sortDef.byDate && p.layout === 'grid' && (
        <FilterToggle label={t('Miesiące')} icon="calendar" active={grouped} onToggle={toggleGrouped}
          title={t('Grupuj kafelki po miesiącach')} />
      )}
      {(p.ranges?.length ?? 0) > 0 && (
        <FilterToggle label={t('Zakres')} icon="filter" active={moreOpen || rangeCount > 0}
          count={rangeCount || undefined} onToggle={() => setMoreOpen(o => !o)}
          title={t('Zakres dat i kwot')} />
      )}
    </FilterBar>
  )

  return (
    <div className="reg-view">
      {/* wide screens: figures and tools take the top bar (no page title); chips stay below */}
      {p.statsSlot
        ? createPortal(<div className="reg-bar">{statsLine}{tools}</div>, p.statsSlot)
        : statsLine}

      <div className="reg-toolbar">
        <div className="reg-chips" role="tablist" aria-label={t('Kategorie')}>
          {chips.length > 0 && (
            <button type="button" role="tab" aria-selected={chip === 'all'} className="reg-chip" onClick={() => setChip('all')}>
              {t('Wszystkie')} <span className="num">{p.items.length}</span>
            </button>
          )}
          {chips.map(c => (
            <button key={c.key} type="button" role="tab" aria-selected={chip === c.key} className="reg-chip"
              style={c.color ? { '--tone': c.color } as React.CSSProperties : undefined} onClick={() => setChip(c.key)}>
              {c.icon}{c.label} <span className="num">{c.n}</span>
            </button>
          ))}
        </div>
        {!p.statsSlot && tools}
        {moreOpen && (
          <div className="reg-range">
            {p.ranges!.flatMap(r => (['from', 'to'] as const).map(end => (
              <label key={`${r.key}:${end}`}>
                <span>{r.label} {end === 'from' ? t('od') : t('do')}</span>
                <input type={r.kind} min={r.kind === 'number' ? 0 : undefined} value={range[`${r.key}:${end}`] ?? ''}
                  placeholder={r.kind === 'number' ? (end === 'from' ? '0' : '∞') : undefined}
                  onChange={e => setRange(v => ({ ...v, [`${r.key}:${end}`]: e.target.value }))} />
              </label>
            )))}
          </div>
        )}
        {filtersActive && (
          <p className="reg-result">{t('Pasuje')} <strong>{filtered.length}</strong> z {p.items.length}</p>
        )}
      </div>

      {p.overview && !p.isLoading && filtered.length > 0 && p.overview(filtered)}

      {p.isLoading ? (
        <div className="reg-grid" style={{ '--tile-min': `${p.tileMin ?? 320}px` } as React.CSSProperties}>
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="reg-skeleton" />)}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={() => <AppIcon name={p.empty.icon} size={28} />} title={p.empty.title}
          description={p.items.length ? t('Zmień kryteria filtrowania') : t('Nic tu jeszcze nie zapisano')} />
      ) : p.layout === 'table' ? (
        <div className="reg-table-wrap">
          <table className="reg-table">
            <thead><tr>{p.columns.map(c => <th key={c.label} className={c.num ? 'is-num' : undefined}>{c.label}</th>)}</tr></thead>
            <tbody>
              {filtered.map(item => (
                <tr key={p.itemKey(item)} id={p.domId?.(item)} onClick={() => p.onOpen(item)}>
                  {p.columns.map(c => <td key={c.label} className={c.num ? 'num is-num' : undefined}>{c.cell(item)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        groups.map(g => (
          <section key={g.key} className="reg-group">
            {g.key !== 'all' && (
              <header className="reg-group-head">
                <h3>{g.key === 'none' ? t('Bez daty') : formatDate(`${g.key}-01`, 'LLLL yyyy')}</h3>
                <span className="num">{p.groupSummary ? p.groupSummary(g.items) : g.items.length}</span>
              </header>
            )}
            <div className="reg-grid" style={{ '--tile-min': `${p.tileMin ?? 320}px` } as React.CSSProperties}>
              {g.items.map(item => <div key={p.itemKey(item)} id={p.domId?.(item)} className="reg-cell">{p.tile(item)}</div>)}
            </div>
          </section>
        ))
      )}
    </div>
  )
}

/** Sort helpers shared by the registries. */
export const byDateDesc = <T,>(dateOf: (i: T) => string) => (a: T, b: T) => dateOf(b).localeCompare(dateOf(a))
export const byDateAsc = <T,>(dateOf: (i: T) => string) => (a: T, b: T) => dateOf(a).localeCompare(dateOf(b))
export const byNumberDesc = <T,>(n: (i: T) => number | null | undefined) => (a: T, b: T) => (n(b) ?? 0) - (n(a) ?? 0)
