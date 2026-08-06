import { useState, useMemo, useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { transportApi, travelsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import {
  Plane, Train, Bus, Car, Ship, Clock, Ruler,
  Calendar, CreditCard, Bike,
  Search, AlertCircle, Briefcase, Building2, Footprints, Route, RefreshCw, Trees, Calculator
} from 'lucide-react'
import { formatDate, transportDisplayPrice } from '../utils/formatters'
import EmptyState from '../components/ui/EmptyState'
import Pagination from '../components/ui/Pagination'
import { TRANSPORT_CONFIG } from '../config/constants'
import { TransportModal } from '../components/transport/TransportModal'
import { FlightCard } from '../components/transport/FlightCard'
import { useUIStore } from '../stores/uiStore'

const PL_TO_EN_TYPE: Record<string, string> = {
  'pociąg': 'train', 'autobus': 'bus', 'prom': 'ferry',
  'metro': 'metro', 'tramwaj': 'tram', 'taksówka': 'taxi',
  'pieszo': 'walk', 'inne': 'other', 'rower': 'bicycle',
}
const normalizeType = (t?: string) => t ? (PL_TO_EN_TYPE[t] ?? t) : 'other'

const TAB_CONFIG = [
  { key: 'all',     label: 'Wszystkie' },
  { key: 'flight',  label: 'Loty' },
  { key: 'train',   label: 'Pociągi' },
  { key: 'bus',     label: 'Autobusy' },
  { key: 'car',     label: 'Samochody' },
  { key: 'taxi',    label: 'Taksówki' },
  { key: 'ferry',   label: 'Promy' },
  { key: 'tuk-tuk', label: 'Tuk-tuki' },
  { key: 'scooter', label: 'Skutery' },
  { key: 'walk',    label: 'Pieszo' },
  { key: 'bicycle', label: 'Rower' },
]

const CO2_FACTORS: Record<string, number> = {
  flight: 0.09, car: 0.12, bus: 0.05, train: 0.04,
}

const PER_PAGE = 50

function fmtDurMin(minutes: number | string): string {
  if (typeof minutes === 'string') {
    const match = minutes.match(/(\d+)h\s*(\d*)/)
    if (match) {
      const h = parseInt(match[1])
      const m = parseInt(match[2] || '0')
      minutes = h * 60 + m
    } else {
      return minutes || '-'
    }
  }
  if (!minutes || Number(minutes) <= 0) return '-'
  const h = Math.floor(Number(minutes) / 60)
  const m = Number(minutes) % 60
  if (h === 0) return `${m}min`
  if (m === 0) return `${h}h`
  return `${h}h ${m}min`
}

function TransportIcon({ type, size = 16 }: { type: string; size?: number }) {
  const props = { size }
  switch (type) {
    case 'flight':  return <Plane {...props} />
    case 'train':   return <Train {...props} />
    case 'bus':     return <Bus {...props} />
    case 'car':     return <Car {...props} />
    case 'ferry':   return <Ship {...props} />
    case 'bicycle': return <Bike {...props} />
    case 'taxi':    return <Car {...props} />
    case 'walk':    return <Footprints {...props} />
    default:        return <Ruler {...props} />
  }
}

function getRoute(item: any): { main: string; detail: string } {
  if (item.from && item.to) {
    const fromCity = item.from?.city || item.from
    const toCity = item.to?.city || item.to
    const fromDetail = item.from?.airport || fromCity
    const toDetail = item.to?.airport || toCity
    return {
      main: `${fromCity} → ${toCity}`,
      detail: fromDetail !== fromCity || toDetail !== toCity
        ? `${fromDetail} → ${toDetail}`
        : '',
    }
  }
  return { main: '-', detail: '' }
}

function getDate(item: any): string {
  // car trips: departureTime is HH:MM only — use date field
  if (item.category === 'car') return item.date || ''
  return item.departureTime || item.startDate || item.date || ''
}

function fmt(d: Date): { date: string; time: string } {
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const yyyy = d.getFullYear()
  const hh = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return { date: `${dd}-${mm}-${yyyy}`, time: `${hh}:${min}` }
}

function formatTimeRange(item: any): string {
  let depDate = '', depTime = '', arrDate = '', arrTime = ''

  if (item.category === 'car') {
    depDate = item.date || ''
    depTime = item.departureTime || ''
    arrDate = item.arrivalDate || item.date || ''
    arrTime = item.arrivalTime || ''
  } else {
    if (item.departureTime) {
      const d = new Date(item.departureTime)
      if (!isNaN(d.getTime())) { const p = fmt(d); depDate = p.date; depTime = p.time }
    }
    if (!depDate && item.date) depDate = formatDate(item.date)
    if (item.arrivalTime) {
      const d = new Date(item.arrivalTime)
      if (!isNaN(d.getTime())) { const p = fmt(d); arrDate = p.date; arrTime = p.time }
    }
  }

  if (depDate) {
    const depDateFmt = item.category === 'car' ? formatDate(depDate) : depDate
    const arrDateFmt = item.category === 'car' ? formatDate(arrDate) : arrDate

    if (depTime && arrTime) {
      if (depDateFmt === arrDateFmt) {
        return `${depDateFmt} ${depTime} → ${arrTime}`
      }
      return `${depDateFmt} ${depTime} → ${arrDateFmt} ${arrTime}`
    }
    if (depTime) return `${depDateFmt} ${depTime}`
    return depDateFmt
  }
  return '—'
}

function getPrice(item: any): number {
  const raw = item.price ?? item.rentalCost ?? 0
  return typeof raw === 'string' ? parseFloat(raw) || 0 : (Number(raw) || 0)
}

function getCurrency(item: any): string {
  return item.currency || 'PLN'
}

// ── Transport Card (grid) ────────────────────────────────────────────────────

function TransportCard({ item, travelName, onClick }: {
  item: any
  travelName: string
  onClick: () => void
}) {
  const cfg = TRANSPORT_CONFIG[item.category] || { label: item.category, color: '#718096' }
  const route = getRoute(item)
  const timeRange = formatTimeRange(item)
  const displayPrice = transportDisplayPrice(getPrice(item), getCurrency(item), item.pricePln, item)

  let additionalInfo: React.ReactNode = null
  if (item.category === 'flight' && item.flightNumber) {
    additionalInfo = <span><Plane size={11} /> {`${item.airline || ''} ${item.flightNumber}`.trim()}</span>
  } else if (item.category === 'train' && item.trainNumber) {
    additionalInfo = <span><Train size={11} /> {`${item.operator || ''} ${item.trainNumber}`.trim()}</span>
  } else if (item.category === 'car' && item.carModel) {
    additionalInfo = <span><Car size={11} /> {item.carModel}</span>
  } else if (item.operator || item.company) {
    additionalInfo = <span><Building2 size={11} /> {item.operator || item.company}</span>
  }

  return (
    <div className="transport-card" onClick={onClick}>
      <div className="transport-card-header" style={{ background: `linear-gradient(135deg, ${cfg.color}, ${cfg.color}dd)` }}>
        <div className="transport-card-icon">
          <TransportIcon type={item.category} size={16} />
        </div>
        <span className="transport-card-travel-name">{route.main}</span>
      </div>
      <div className="transport-card-body">
        <div className="transport-card-meta">
          <span><Calendar size={11} /> {timeRange}</span>
          {item.distance ? <span><Ruler size={11} /> {item.distance.toLocaleString('pl-PL')} km</span> : null}
          {item.duration ? <span><Clock size={11} /> {fmtDurMin(item.duration)}</span> : null}
          {additionalInfo}
          {travelName && <span><Briefcase size={11} /> {travelName}</span>}
        </div>
        <div className="transport-card-footer">
          <div
            className="transport-card-amount"
            title={displayPrice.fromAttraction ? `Cena aktywności "${item.linkedAttractionName || ''}" — informacyjnie, nie liczona do kosztów transportu` : undefined}
            style={displayPrice.fromAttraction ? { fontStyle: 'italic', opacity: 0.75 } : undefined}
          >
            {displayPrice.text}
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Transport Table ──────────────────────────────────────────────────────────

function TransportTable({ items, getTravelName, onRowClick }: {
  items: any[]
  getTravelName: (id: any) => string
  onRowClick: (item: any) => void
}) {
  return (
    <div className="transport-table-wrapper">
      <table className="transport-table">
        <thead>
          <tr>
            <th>Typ</th>
            <th>Trasa</th>
            <th>Data</th>
            <th>Dystans</th>
            <th>Czas</th>
            <th>Cena</th>
            <th>Podróż</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => {
            const cfg = TRANSPORT_CONFIG[item.category] || { label: item.category, color: '#718096' }
            const route = getRoute(item)
            const displayPrice = transportDisplayPrice(getPrice(item), getCurrency(item), item.pricePln, item)
            return (
              <tr key={item.id ?? i} onClick={() => onRowClick(item)} style={{ cursor: 'pointer' }}>
                <td>
                  <span className="tp-type-badge" style={{ background: `${cfg.color}20`, color: cfg.color }}>
                    <TransportIcon type={item.category} size={12} />
                    {cfg.label}
                  </span>
                </td>
                <td><strong>{route.main}</strong></td>
                <td>{formatDate(getDate(item))}</td>
                <td>{item.distance ? `${item.distance.toLocaleString('pl-PL')} km` : '-'}</td>
                <td>{item.duration ? fmtDurMin(item.duration) : '-'}</td>
                <td
                  title={displayPrice.fromAttraction ? `Cena aktywności "${item.linkedAttractionName || ''}" — informacyjnie, nie liczona do kosztów transportu` : undefined}
                  style={displayPrice.fromAttraction ? { fontStyle: 'italic', opacity: 0.75 } : undefined}
                >
                  {displayPrice.text}
                </td>
                <td>{getTravelName(item.travelId)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function TransportPage() {
  const [tab, setTab] = useState('all')
  const { transportLayout: layout } = useUIStore()
  const [search, setSearch] = useState('')
  const [travelFilter, setTravelFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [minDistance, setMinDistance] = useState('')
  const [maxDistance, setMaxDistance] = useState('')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<any>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const openIdHandled = useRef(false)

  const { data: flightsData, isLoading: loadingFlights } = useQuery({
    queryKey: queryKeys.transport.flights({ per_page: 10000 }),
    queryFn: () => transportApi.flights({ per_page: 10000 }),
  })
  const { data: carData = [], isLoading: loadingCar } = useQuery({
    queryKey: queryKeys.transport.carTrips(),
    queryFn: () => transportApi.carTrips(),
  })
  const { data: otherData = [], isLoading: loadingOther } = useQuery({
    queryKey: queryKeys.transport.other(),
    queryFn: () => transportApi.other(),
  })
  const { data: travelsList = [] } = useQuery({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })

  const isLoading = loadingFlights || loadingCar || loadingOther

  const allTransport = useMemo(() => [
    ...((flightsData?.items ?? []) as any[]).map((f: any) => ({ ...f, category: 'flight' })),
    ...(carData as any[]).map((c: any) => ({ ...c, category: 'car' })),
    ...(otherData as any[]).map((t: any) => ({ ...t, category: normalizeType(t.type) })),
  ], [flightsData, carData, otherData])

  // Otwórz konkretny transport po wejściu z linku (np. z aktywności) — jednorazowo
  const openId = searchParams.get('openId')
  useEffect(() => {
    if (!openId || openIdHandled.current || isLoading) return
    openIdHandled.current = true
    const match = allTransport.find(t => String(t.id) === openId)
    if (match) setSelected(match)
    setSearchParams(prev => { prev.delete('openId'); return prev }, { replace: true })
  }, [openId, allTransport, isLoading, setSearchParams])

  const travelsMap = useMemo(() => {
    const m: Record<string, any> = {}
    for (const t of travelsList as any[]) m[String(t.id)] = t
    return m
  }, [travelsList])

  const stats = useMemo(() => {
    let totalDistance = 0, totalCost = 0, totalDuration = 0, totalCO2 = 0
    for (const t of allTransport) {
      totalDistance += t.distance || 0
      totalCost += getPrice(t)
      totalDuration += typeof t.duration === 'number' ? t.duration : 0
      totalCO2 += (t.distance || 0) * (CO2_FACTORS[t.category] || 0)
    }
    return {
      count: allTransport.length,
      totalDistance: Math.round(totalDistance),
      totalCost: Math.round(totalCost),
      avgCost: allTransport.length > 0 ? Math.round(totalCost / allTransport.length) : 0,
      totalDuration: Math.round(totalDuration),
      totalCO2: Math.round(totalCO2 / 1000),
    }
  }, [allTransport])

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const t of allTransport) {
      const k = t.category || 'other'
      counts[k] = (counts[k] || 0) + 1
    }
    return counts
  }, [allTransport])

  const filtered = useMemo(() => {
    let result = allTransport

    if (tab !== 'all') {
      result = result.filter(t => t.category === tab)
    }

    if (search) {
      const q = search.toLowerCase()
      result = result.filter(t => {
        const from = t.from?.city || t.from || ''
        const to = t.to?.city || t.to || ''
        const operator = t.airline || t.operator || t.company || ''
        const num = t.flightNumber || t.trainNumber || t.busNumber || ''
        return [from, to, operator, num].some(s => String(s).toLowerCase().includes(q))
      })
    }

    if (travelFilter) {
      result = result.filter(t => String(t.travelId) === travelFilter)
    }

    if (dateFrom) {
      result = result.filter(t => {
        const d = getDate(t)
        return d && d >= dateFrom
      })
    }
    if (dateTo) {
      result = result.filter(t => {
        const d = getDate(t)
        return d && d <= dateTo + 'T23:59:59'
      })
    }

    if (minDistance) result = result.filter(t => (t.distance || 0) >= Number(minDistance))
    if (maxDistance) result = result.filter(t => (t.distance || 0) <= Number(maxDistance))
    if (minPrice) result = result.filter(t => getPrice(t) >= Number(minPrice))
    if (maxPrice) result = result.filter(t => getPrice(t) <= Number(maxPrice))

    return result
  }, [allTransport, tab, search, travelFilter, dateFrom, dateTo, minDistance, maxDistance, minPrice, maxPrice])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE))
  const paginated = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE)

  const hasFilters = !!(search || travelFilter || dateFrom || dateTo || minDistance || maxDistance || minPrice || maxPrice)

  const resetFilters = () => {
    setSearch(''); setTravelFilter(''); setDateFrom(''); setDateTo('')
    setMinDistance(''); setMaxDistance(''); setMinPrice(''); setMaxPrice('')
    setPage(1)
  }

  const changeTab = (key: string) => { setTab(key); setPage(1) }

  const getTravelName = (travelId: any) => travelsMap[String(travelId)]?.name || ''

  const selectedTravel = selected ? travelsMap[String(selected.travelId)] : null

  return (
    <div className="page-container" style={{ maxWidth: 'none' }}>

      {/* Stats */}
      <div className="global-stats" style={{ marginBottom: '1.5rem' }}>
        <div className="stat-card gradient-primary">
          <div className="stat-emoji"><Route /></div>
          <div className="stat-content">
            <div className="stat-value">{stats.totalDistance.toLocaleString('pl-PL')}</div>
            <div className="stat-label">Kilometrów</div>
          </div>
        </div>
        <div className="stat-card gradient-secondary">
          <div className="stat-emoji"><RefreshCw /></div>
          <div className="stat-content">
            <div className="stat-value">{stats.count}</div>
            <div className="stat-label">Przejazdów</div>
          </div>
        </div>
        <div className="stat-card gradient-tertiary">
          <div className="stat-emoji"><CreditCard /></div>
          <div className="stat-content">
            <div className="stat-value">{stats.totalCost.toLocaleString('pl-PL')} PLN</div>
            <div className="stat-label">Koszt całkowity</div>
          </div>
        </div>
        <div className="stat-card gradient-quaternary">
          <div className="stat-emoji"><Clock /></div>
          <div className="stat-content">
            <div className="stat-value">{fmtDurMin(stats.totalDuration)}</div>
            <div className="stat-label">Czas podróży</div>
          </div>
        </div>
        <div className="stat-card gradient-quinary">
          <div className="stat-emoji"><Calculator /></div>
          <div className="stat-content">
            <div className="stat-value">{stats.avgCost.toLocaleString('pl-PL')} PLN</div>
            <div className="stat-label">Średnio na przejazd</div>
          </div>
        </div>
        <div className="stat-card gradient-senary">
          <div className="stat-emoji"><Trees /></div>
          <div className="stat-content">
            <div className="stat-value">{stats.totalCO2}</div>
            <div className="stat-label">kg CO₂</div>
          </div>
        </div>
      </div>

      {/* Filter panel */}
      <div className="filter-panel">
        <div className="filter-row">
          <div className="filter-group" style={{ flex: 2, minWidth: 160 }}>
            <label><Search size={11} /> Szukaj</label>
            <input
              type="text" className="filter-select"
              placeholder="Trasa, operator, numer lotu..."
              value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
            />
          </div>
          <div className="filter-group" style={{ flex: 2, minWidth: 140 }}>
            <label>Podróż</label>
            <select className="filter-select" value={travelFilter}
              onChange={e => { setTravelFilter(e.target.value); setPage(1) }}>
              <option value="">Wszystkie podróże</option>
              {(travelsList as any[]).map((t: any) => (
                <option key={t.id} value={String(t.id)}>{t.name}</option>
              ))}
            </select>
          </div>
          <div className="filter-group" style={{ minWidth: 130 }}>
            <label><Calendar size={11} /> Data od</label>
            <input type="date" className="filter-select" value={dateFrom}
              onChange={e => { setDateFrom(e.target.value); setPage(1) }} />
          </div>
          <div className="filter-group" style={{ minWidth: 130 }}>
            <label><Calendar size={11} /> Data do</label>
            <input type="date" className="filter-select" value={dateTo}
              onChange={e => { setDateTo(e.target.value); setPage(1) }} />
          </div>
          <div className="filter-group" style={{ minWidth: 100 }}>
            <label><Ruler size={11} /> Min km</label>
            <input type="number" className="filter-select" placeholder="0"
              value={minDistance} onChange={e => { setMinDistance(e.target.value); setPage(1) }} />
          </div>
          <div className="filter-group" style={{ minWidth: 100 }}>
            <label><Ruler size={11} /> Max km</label>
            <input type="number" className="filter-select" placeholder="∞"
              value={maxDistance} onChange={e => { setMaxDistance(e.target.value); setPage(1) }} />
          </div>
          <div className="filter-group" style={{ minWidth: 100 }}>
            <label><CreditCard size={11} /> Min PLN</label>
            <input type="number" className="filter-select" placeholder="0"
              value={minPrice} onChange={e => { setMinPrice(e.target.value); setPage(1) }} />
          </div>
          <div className="filter-group" style={{ minWidth: 100 }}>
            <label><CreditCard size={11} /> Max PLN</label>
            <input type="number" className="filter-select" placeholder="∞"
              value={maxPrice} onChange={e => { setMaxPrice(e.target.value); setPage(1) }} />
          </div>
        </div>

        {/* Tabs row */}
        <div className="transport-type-tabs" style={{ marginTop: '0.75rem', flexWrap: 'wrap' }}>
          {TAB_CONFIG.filter(tc => tc.key === 'all' || typeCounts[tc.key] > 0).map(tc => (
            <button
              key={tc.key}
              className={`transport-tab-btn${tab === tc.key ? ' active' : ''}`}
              onClick={() => changeTab(tc.key)}
            >
              <TransportIcon type={tc.key} size={13} />
              <span>{tc.label} ({tc.key === 'all' ? allTransport.length : typeCounts[tc.key] || 0})</span>
            </button>
          ))}

          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {filtered.length !== allTransport.length && (
              <span className="filter-badge">{filtered.length} wyników</span>
            )}
            {hasFilters && (
              <button className="filter-clear-btn" onClick={resetFilters}>Resetuj</button>
            )}
          </div>
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="transport-grid">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="transport-card" style={{ height: 160, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
      ) : paginated.length === 0 ? (
        <EmptyState icon={AlertCircle} title="Brak transportu" description="Zmień kryteria filtrowania" />
      ) : layout === 'grid' ? (
        <div className="transport-grid">
          {paginated.map((item: any, i: number) => (
            item.category === 'flight'
              ? <FlightCard
                  key={item.id ?? i}
                  item={item}
                  travelName={getTravelName(item.travelId)}
                  onClick={() => setSelected(item)}
                />
              : <TransportCard
                  key={item.id ?? i}
                  item={item}
                  travelName={getTravelName(item.travelId)}
                  onClick={() => setSelected(item)}
                />
          ))}
        </div>
      ) : (
        <TransportTable
          items={paginated}
          getTravelName={getTravelName}
          onRowClick={setSelected}
        />
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
      )}

      {/* Modal */}
      {selected && (
        <TransportModal
          item={selected}
          travelName={selectedTravel?.name || ''}
          travelId={selected.travelId}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
