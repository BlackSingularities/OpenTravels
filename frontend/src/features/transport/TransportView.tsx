import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatCurrency, formatDate, formatPriceWithPln } from '../../utils/formatters'
import { getTransportIcon } from '../../utils/transportIcons'
import { useEntityModal } from '../../stores/entityModalStore'
import { useUIStore } from '../../stores/uiStore'
import AppIcon from '../../components/icons/AppIcon'
import BarStats, { type BarStat } from '../../components/ui/BarStats'
import EmptyState from '../../components/ui/EmptyState'
import { legStats, type TransportLeg } from './transportItems'

/**
 * The transport list — the same view in the Transport registry and in a
 * travel's Transport tab. Each leg opens the shared transport detail modal.
 */

type Sort = 'date-desc' | 'date-asc' | 'price' | 'distance'

const SORTS: Array<{ value: Sort; label: string }> = [
  { value: 'date-desc', label: 'Najnowsze' },
  { value: 'date-asc', label: 'Najstarsze' },
  { value: 'price', label: 'Najdroższe' },
  { value: 'distance', label: 'Najdłuższe' },
]

const kmFmt = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 })
const km = (v: number | null) => (v ? `${kmFmt.format(v)} km` : null)
export function duration(min: number | null): string | null {
  if (!min) return null
  const h = Math.floor(min / 60), m = min % 60
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`
}
const priceText = (l: TransportLeg) =>
  l.price > 0 ? formatPriceWithPln(l.price, l.currency, l.pricePln ?? undefined)
    : l.sharedPrice ? formatPriceWithPln(l.record.linkedAttractionPrice, l.record.linkedAttractionCurrency || 'PLN')
      : null
const monthKey = (date: string) => date.slice(0, 7) || 'brak'

// ── tile ────────────────────────────────────────────────────────────────────

function LegTile({ leg, travelName, onOpen }: { leg: TransportLeg; travelName?: string; onOpen: () => void }) {
  const Icon = getTransportIcon(leg.mode)
  const price = priceText(leg)
  const timed = !!(leg.depTime || leg.arrTime)
  return (
    <button type="button" className={`tp-tile${timed ? '' : ' is-untimed'}`} style={{ '--tone': leg.color } as React.CSSProperties} onClick={onOpen}>
      <span className="tp-tile-head">
        <span className="tp-mode"><Icon size={14} />{leg.label}</span>
        {(leg.carrier || leg.number) && <span className="tp-carrier">{[leg.carrier, leg.number].filter(Boolean).join(' ')}</span>}
        {leg.date && <time className="tp-date" dateTime={leg.date}>{formatDate(leg.date, 'd MMM yyyy')}</time>}
      </span>

      <span className="tp-route">
        <span className="tp-end">
          {timed && <b className="tp-time num">{leg.depTime ?? '—'}</b>}
          <span className="tp-place">{leg.from}</span>
          {leg.fromSub && <span className="tp-sub">{leg.fromSub}</span>}
        </span>
        <span className="tp-line" aria-hidden="true">
          <i className="tp-line-track" />
          <span className="tp-line-badge"><Icon size={13} /></span>
          {duration(leg.minutes) && <span className="tp-line-dur num">{duration(leg.minutes)}</span>}
        </span>
        <span className="tp-end is-dest">
          {timed && (
            <b className="tp-time num">
              {leg.arrTime ?? '—'}
              {leg.overnight > 0 && <sup>+{leg.overnight}</sup>}
            </b>
          )}
          <span className="tp-place">{leg.to}</span>
          {leg.toSub && <span className="tp-sub">{leg.toSub}</span>}
        </span>
      </span>

      <span className="tp-tile-foot">
        {km(leg.km) && <span className="tp-fact"><AppIcon name="distance" size={12} />{km(leg.km)}</span>}
        {travelName && <span className="tp-fact tp-trip"><AppIcon name="trips" size={12} />{travelName}</span>}
        <span className={`tp-price num${price ? '' : ' is-empty'}${leg.sharedPrice ? ' is-shared' : ''}`}
          title={leg.sharedPrice ? `Cena aktywności „${leg.record.linkedAttractionName ?? ''}” — informacyjnie, nie liczona do kosztów transportu` : undefined}>
          {price ?? ''}
        </span>
      </span>
    </button>
  )
}

// ── table ───────────────────────────────────────────────────────────────────

function LegTable({ legs, travelName, onOpen }: { legs: TransportLeg[]; travelName: (l: TransportLeg) => string | undefined; onOpen: (l: TransportLeg) => void }) {
  return (
    <div className="tp-table-wrap">
      <table className="tp-table">
        <thead>
          <tr><th>Środek</th><th>Trasa</th><th>Data</th><th>Godziny</th><th>Czas</th><th>Dystans</th><th>Przewoźnik</th><th className="is-num">Cena</th></tr>
        </thead>
        <tbody>
          {legs.map(l => {
            const Icon = getTransportIcon(l.mode)
            return (
              <tr key={l.id} onClick={() => onOpen(l)}>
                <td><span className="tp-mode" style={{ '--tone': l.color } as React.CSSProperties}><Icon size={13} />{l.label}</span></td>
                <td><strong>{l.from} → {l.to}</strong>{travelName(l) && <span className="tp-table-trip">{travelName(l)}</span>}</td>
                <td className="num">{l.date ? formatDate(l.date, 'd MMM yyyy') : '—'}</td>
                <td className="num">{l.depTime || l.arrTime ? `${l.depTime ?? '—'} – ${l.arrTime ?? '—'}${l.overnight ? ` +${l.overnight}` : ''}` : '—'}</td>
                <td className="num">{duration(l.minutes) ?? '—'}</td>
                <td className="num">{km(l.km) ?? '—'}</td>
                <td>{[l.carrier, l.number].filter(Boolean).join(' ') || '—'}</td>
                <td className="num is-num">{priceText(l) ?? '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── view ────────────────────────────────────────────────────────────────────

export default function TransportView({ legs, isLoading, travels, statsSlot, defaultSort = 'date-desc' }: {
  legs: TransportLeg[]
  isLoading?: boolean
  /** Registry only: travel names for the tiles and the travel filter. */
  travels?: Array<{ id: string | number; name: string }>
  /** Where the figures go — the top bar slot, or inline when null. */
  statsSlot?: HTMLElement | null
  defaultSort?: Sort
}) {
  const layout = useUIStore(s => s.transportLayout)
  const openEntity = useEntityModal(s => s.openEntity)
  const [mode, setMode] = useState('all')
  const [search, setSearch] = useState('')
  const [travel, setTravel] = useState('')
  const [sort, setSort] = useState<Sort>(defaultSort)
  const [moreOpen, setMoreOpen] = useState(false)
  const [range, setRange] = useState({ dateFrom: '', dateTo: '', kmMin: '', kmMax: '', plnMin: '', plnMax: '' })

  const travelNames = useMemo(() => new Map((travels ?? []).map(t => [String(t.id), t.name])), [travels])
  const travelName = (l: TransportLeg) => (travels && l.travelId ? travelNames.get(l.travelId) : undefined)

  const modes = useMemo(() => {
    const m = new Map<string, { label: string; color: string; n: number }>()
    for (const l of legs) {
      const e = m.get(l.mode) ?? { label: l.label, color: l.color, n: 0 }
      e.n++
      m.set(l.mode, e)
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n)
  }, [legs])

  const rangeCount = Object.values(range).filter(Boolean).length
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const n = (v: string) => (v ? Number(v) : null)
    const [kmMin, kmMax, plnMin, plnMax] = [n(range.kmMin), n(range.kmMax), n(range.plnMin), n(range.plnMax)]
    const out = legs.filter(l =>
      (mode === 'all' || l.mode === mode)
      && (!travel || l.travelId === travel)
      && (!q || [l.from, l.to, l.fromSub, l.toSub, l.carrier, l.number, travelName(l) ?? ''].some(s => s.toLowerCase().includes(q)))
      && (!range.dateFrom || l.date >= range.dateFrom)
      && (!range.dateTo || (l.date && l.date <= range.dateTo))
      && (kmMin == null || (l.km ?? 0) >= kmMin) && (kmMax == null || (l.km ?? 0) <= kmMax)
      && (plnMin == null || (l.pricePln ?? 0) >= plnMin) && (plnMax == null || (l.pricePln ?? 0) <= plnMax))
    const by: Record<Sort, (a: TransportLeg, b: TransportLeg) => number> = {
      'date-desc': (a, b) => `${b.date}${b.depTime ?? ''}`.localeCompare(`${a.date}${a.depTime ?? ''}`),
      'date-asc': (a, b) => `${a.date}${a.depTime ?? ''}`.localeCompare(`${b.date}${b.depTime ?? ''}`),
      price: (a, b) => (b.pricePln ?? 0) - (a.pricePln ?? 0),
      distance: (a, b) => (b.km ?? 0) - (a.km ?? 0),
    }
    return out.sort(by[sort])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legs, mode, travel, search, range, sort, travelNames])

  // months only make sense when the list runs by date
  const groups = useMemo(() => {
    if (sort !== 'date-desc' && sort !== 'date-asc') return [{ key: 'all', legs: filtered }]
    const map = new Map<string, TransportLeg[]>()
    for (const l of filtered) {
      const k = monthKey(l.date)
      map.set(k, [...(map.get(k) ?? []), l])
    }
    return [...map.entries()].map(([key, legs]) => ({ key, legs }))
  }, [filtered, sort])

  const s = legStats(filtered)
  const stats: BarStat[] = [
    { icon: 'route', label: 'Przejazdów', value: s.count },
    { icon: 'distance', label: 'Kilometrów', value: kmFmt.format(s.km) },
    { icon: 'clock', label: 'W drodze', value: duration(s.minutes) ?? '—' },
    { icon: 'wallet', label: 'Koszt', value: formatCurrency(s.pln) },
    { icon: 'expense', label: 'Średnio za przejazd', value: s.avg ? formatCurrency(s.avg) : '—' },
    { icon: 'tree', label: 'CO₂ (szac.)', value: `${kmFmt.format(s.co2)} kg` },
  ]
  const statsLine = <BarStats className="tp-stats" label="Podsumowanie transportu" stats={stats} />
  const open = (l: TransportLeg) => openEntity({ kind: 'transport', record: l.record, travelId: l.travelId, travelName: travelName(l) })
  const filtersActive = mode !== 'all' || !!search || !!travel || rangeCount > 0
  const reset = () => { setMode('all'); setSearch(''); setTravel(''); setRange({ dateFrom: '', dateTo: '', kmMin: '', kmMax: '', plnMin: '', plnMax: '' }) }
  const setR = (k: keyof typeof range) => (e: React.ChangeEvent<HTMLInputElement>) => setRange(r => ({ ...r, [k]: e.target.value }))

  return (
    <div className="tp-view">
      {statsSlot ? createPortal(statsLine, statsSlot) : statsLine}

      <div className="tp-toolbar">
        <div className="tp-modes" role="tablist" aria-label="Środek transportu">
          <button type="button" role="tab" aria-selected={mode === 'all'} className="tp-chip" onClick={() => setMode('all')}>
            Wszystkie <span className="num">{legs.length}</span>
          </button>
          {modes.map(([key, m]) => {
            const Icon = getTransportIcon(key)
            return (
              <button key={key} type="button" role="tab" aria-selected={mode === key} className="tp-chip" style={{ '--tone': m.color } as React.CSSProperties} onClick={() => setMode(key)}>
                <Icon size={13} />{m.label} <span className="num">{m.n}</span>
              </button>
            )
          })}
        </div>
        <div className="tp-tools">
          <label className="tp-search">
            <AppIcon name="search" size={14} />
            <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Miasto, przewoźnik, numer…" />
          </label>
          {travels && (
            <select className="filter-select" value={travel} onChange={e => setTravel(e.target.value)} aria-label="Podróż">
              <option value="">Wszystkie podróże</option>
              {travels.map(t => <option key={t.id} value={String(t.id)}>{t.name}</option>)}
            </select>
          )}
          <select className="filter-select" value={sort} onChange={e => setSort(e.target.value as Sort)} aria-label="Sortowanie">
            {SORTS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <button type="button" className={`tp-more${moreOpen || rangeCount ? ' is-on' : ''}`} onClick={() => setMoreOpen(o => !o)} aria-expanded={moreOpen}>
            <AppIcon name="filter" size={13} />Zakres{rangeCount > 0 && <span className="num">{rangeCount}</span>}
          </button>
        </div>
        {moreOpen && (
          <div className="tp-range">
            <label><span>Od</span><input type="date" value={range.dateFrom} onChange={setR('dateFrom')} /></label>
            <label><span>Do</span><input type="date" value={range.dateTo} onChange={setR('dateTo')} /></label>
            <label><span>km od</span><input type="number" min={0} value={range.kmMin} onChange={setR('kmMin')} placeholder="0" /></label>
            <label><span>km do</span><input type="number" min={0} value={range.kmMax} onChange={setR('kmMax')} placeholder="∞" /></label>
            <label><span>zł od</span><input type="number" min={0} value={range.plnMin} onChange={setR('plnMin')} placeholder="0" /></label>
            <label><span>zł do</span><input type="number" min={0} value={range.plnMax} onChange={setR('plnMax')} placeholder="∞" /></label>
          </div>
        )}
        {filtersActive && (
          <p className="tp-result">
            {filtered.length} z {legs.length}
            <button type="button" onClick={reset}>Wyczyść filtry</button>
          </p>
        )}
      </div>

      {isLoading ? (
        <div className="tp-grid">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="tp-tile is-skeleton" />)}</div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={() => <AppIcon name="route" size={28} />} title="Brak przejazdów" description={legs.length ? 'Zmień kryteria filtrowania' : 'Nie zapisano jeszcze żadnego przejazdu'} />
      ) : layout === 'table' ? (
        <LegTable legs={filtered} travelName={travelName} onOpen={open} />
      ) : (
        groups.map(g => {
          const gs = legStats(g.legs)
          return (
            <section key={g.key} className="tp-group">
              {g.key !== 'all' && (
                <header className="tp-group-head">
                  <h3>{g.key === 'brak' ? 'Bez daty' : formatDate(`${g.key}-01`, 'LLLL yyyy')}</h3>
                  <span className="num">{g.legs.length} · {kmFmt.format(gs.km)} km{gs.pln ? ` · ${formatCurrency(gs.pln)}` : ''}</span>
                </header>
              )}
              <div className="tp-grid">
                {g.legs.map(l => <LegTile key={l.id} leg={l} travelName={travelName(l)} onOpen={() => open(l)} />)}
              </div>
            </section>
          )
        })
      )}
    </div>
  )
}
