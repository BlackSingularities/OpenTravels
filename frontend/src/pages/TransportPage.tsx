import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { transportApi, travelsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import {
  Plane, Train, Bus, Car, Ship, Clock, Ruler,
  LayoutGrid, List, X, Calendar, CreditCard, Bike,
  Search, AlertCircle, Briefcase, Building2
} from 'lucide-react'
import { formatDate, formatDuration, formatCurrency, formatPriceWithPln } from '../utils/formatters'
import EmptyState from '../components/ui/EmptyState'
import Pagination from '../components/ui/Pagination'
import { TRANSPORT_CONFIG } from '../config/constants'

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
]

const CO2_FACTORS: Record<string, number> = {
  flight: 0.09, car: 0.12, bus: 0.05, train: 0.04,
}

const PER_PAGE = 50

function fmtDurMin(minutes: number): string {
  if (!minutes || minutes <= 0) return '-'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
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
  return item.departureTime || item.startDate || item.date || ''
}

function getPrice(item: any): number {
  return item.price || item.rentalCost || 0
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
  const dateStr = formatDate(getDate(item))
  const price = getPrice(item)
  const currency = getCurrency(item)

  let timeStr = ''
  if (item.departureTime) {
    const d = new Date(item.departureTime)
    if (!isNaN(d.getTime())) {
      timeStr = d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
    }
  }

  let additionalInfo: React.ReactNode = null
  if (item.category === 'flight' && item.flightNumber) {
    additionalInfo = <span><Plane size={11} /> {`${item.airline || ''} ${item.flightNumber}`.trim()}</span>
  } else if (item.category === 'car' && item.carModel) {
    additionalInfo = <span><Car size={11} /> {item.carModel}</span>
  } else if (item.operator || item.company) {
    additionalInfo = <span><Building2 size={11} /> {item.operator || item.company}</span>
  }

  return (
    <div className="transport-card" onClick={onClick}>
      <div className="transport-card-header" style={{ background: `linear-gradient(135deg, ${cfg.color}, ${cfg.color}dd)` }}>
        <div className="transport-card-icon">
          <TransportIcon type={item.category} size={20} />
        </div>
        <div className="transport-card-type">
          <span className="type-label">{cfg.label}</span>
          {travelName && <span className="travel-name">{travelName}</span>}
        </div>
      </div>
      <div className="transport-card-body">
        <h4 className="transport-card-title">{route.main}</h4>
        <div className="transport-card-meta">
          <span><Calendar size={11} /> {dateStr}{timeStr ? ` ${timeStr}` : ''}</span>
          {item.distance ? <span><Ruler size={11} /> {item.distance.toLocaleString('pl-PL')} km</span> : null}
          {item.duration ? <span><Clock size={11} /> {fmtDurMin(item.duration)}</span> : null}
          {additionalInfo}
          {travelName && <span><Briefcase size={11} /> {travelName}</span>}
        </div>
        <div className="transport-card-footer">
          <div className="transport-card-amount">
            {price > 0 ? formatPriceWithPln(price, currency, item.pricePln) : '-'}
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
            const price = getPrice(item)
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
                <td>{price > 0 ? formatPriceWithPln(price, getCurrency(item), item.pricePln) : '-'}</td>
                <td>{getTravelName(item.travelId)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Transport Modal ──────────────────────────────────────────────────────────

function ModalField({ label, value }: { label: string; value?: string | number | null }) {
  if (value == null || value === '' || value === 0) return null
  return (
    <div className="detail-field">
      <div className="detail-field-label">{label}</div>
      <div className="detail-field-value">{value}</div>
    </div>
  )
}

function TransportModal({ item, travelName, travelId, onClose }: {
  item: any
  travelName: string
  travelId: any
  onClose: () => void
}) {
  const cfg = TRANSPORT_CONFIG[item.category] || { label: item.category, color: '#718096' }
  const route = getRoute(item)

  const price = getPrice(item)
  const currency = getCurrency(item)
  const priceStr = price > 0 ? formatPriceWithPln(price, currency, item.pricePln) : null

  const renderFields = () => {
    const t = item
    switch (t.category) {
      case 'flight': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'd MMM yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'd MMM yyyy HH:mm') : null
        return (
          <>
            <ModalField label="Wylot" value={dep} />
            <ModalField label="Przylot" value={arr} />
            <ModalField label="Czas lotu" value={t.duration ? fmtDurMin(t.duration) : (t.departureTime && t.arrivalTime ? formatDuration(Math.round((new Date(t.arrivalTime).getTime() - new Date(t.departureTime).getTime()) / 60000)) : null)} />
            <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
            <ModalField label="Linia lotnicza" value={t.airline} />
            <ModalField label="Nr lotu" value={t.flightNumber} />
            <ModalField label="Samolot" value={t.aircraft} />
            <ModalField label="Rejestracja" value={t.registration} />
            <ModalField label="Znak wywoławczy" value={t.callsign} />
            <ModalField label="Miejsce" value={t.seatNumber} />
            <ModalField label="Klasa" value={t.class} />
            <ModalField label="Cena" value={priceStr} />
          </>
        )
      }
      case 'train': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'd MMM yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'd MMM yyyy HH:mm') : null
        return (
          <>
            <ModalField label="Odjazd" value={dep} />
            <ModalField label="Przyjazd" value={arr} />
            <ModalField label="Czas" value={t.duration ? fmtDurMin(t.duration) : null} />
            <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
            <ModalField label="Klasa" value={t.class} />
            <ModalField label="Nr pociągu" value={t.trainNumber} />
            <ModalField label="Miejsce" value={t.seatNumber} />
            <ModalField label="Cena" value={priceStr} />
          </>
        )
      }
      case 'bus': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'd MMM yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'd MMM yyyy HH:mm') : null
        return (
          <>
            <ModalField label="Data" value={formatDate(t.date)} />
            <ModalField label="Odjazd" value={dep || t.departureTime} />
            <ModalField label="Przyjazd" value={arr || t.arrivalTime} />
            <ModalField label="Czas podróży" value={t.duration ? fmtDurMin(t.duration) : null} />
            <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
            <ModalField label="Przewoźnik" value={t.company || t.operator} />
            <ModalField label="Nr autobusu" value={t.busNumber} />
            <ModalField label="Miejsce" value={t.seatNumber} />
            <ModalField label="Cena" value={priceStr} />
          </>
        )
      }
      case 'car':
        return (
          <>
            <ModalField label="Data" value={formatDate(t.date)} />
            <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
            <ModalField label="Model samochodu" value={t.carModel} />
            <ModalField label="Koszt wynajmu" value={t.rentalCost ? formatCurrency(t.rentalCost, currency) : null} />
            <ModalField label="Koszt paliwa" value={t.fuelCost ? formatCurrency(t.fuelCost, currency) : null} />
            <ModalField label="Wypożyczalnia" value={t.rentalCompany} />
          </>
        )
      case 'taxi': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'd MMM yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'd MMM yyyy HH:mm') : null
        return (
          <>
            <ModalField label="Data" value={formatDate(t.date)} />
            <ModalField label="Odjazd" value={dep || t.departureTime} />
            <ModalField label="Przyjazd" value={arr || t.arrivalTime} />
            <ModalField label="Czas podróży" value={t.duration ? fmtDurMin(t.duration) : null} />
            <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
            <ModalField label="Operator" value={t.operator} />
            <ModalField label="Typ pojazdu" value={t.vehicleType} />
            <ModalField label="Cena" value={priceStr} />
          </>
        )
      }
      case 'ferry': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'd MMM yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'd MMM yyyy HH:mm') : null
        return (
          <>
            <ModalField label="Data" value={formatDate(t.date)} />
            <ModalField label="Wypłynięcie" value={dep || t.departureTime} />
            <ModalField label="Dopłynięcie" value={arr || t.arrivalTime} />
            <ModalField label="Czas podróży" value={t.duration ? fmtDurMin(t.duration) : null} />
            <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
            <ModalField label="Typ promu" value={t.ferryType} />
            <ModalField label="Pojemność" value={t.capacity ? `${t.capacity} osób` : null} />
            <ModalField label="Cena" value={priceStr} />
          </>
        )
      }
      case 'scooter': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'd MMM yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'd MMM yyyy HH:mm') : null
        return (
          <>
            <ModalField label="Data" value={formatDate(t.date)} />
            <ModalField label="Odjazd" value={dep || t.departureTime} />
            <ModalField label="Przyjazd" value={arr || t.arrivalTime} />
            <ModalField label="Czas podróży" value={t.duration ? fmtDurMin(t.duration) : null} />
            <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
            <ModalField label="Pojazd" value={t.vehicleType} />
            <ModalField label="Kierowca" value={t.driver} />
            <ModalField label="Dni wynajmu" value={t.rentalDays} />
            <ModalField label="Koszt/dzień" value={t.rentalCostPerDay ? formatCurrency(t.rentalCostPerDay, currency) : null} />
            <ModalField label="Koszt paliwa" value={t.fuelCost ? formatCurrency(t.fuelCost, currency) : null} />
            <ModalField label="Cena całkowita" value={priceStr} />
            <ModalField label="Kask" value={t.helmet != null ? (t.helmet ? 'Tak' : 'Nie') : null} />
          </>
        )
      }
      case 'tuk-tuk': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'd MMM yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'd MMM yyyy HH:mm') : null
        return (
          <>
            <ModalField label="Data" value={formatDate(t.date)} />
            <ModalField label="Odjazd" value={dep || t.departureTime} />
            <ModalField label="Przyjazd" value={arr || t.arrivalTime} />
            <ModalField label="Czas podróży" value={t.duration ? fmtDurMin(t.duration) : null} />
            <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
            <ModalField label="Kierowca" value={t.driver} />
            <ModalField label="Typ pojazdu" value={t.vehicleType} />
            <ModalField label="Cena" value={priceStr} />
          </>
        )
      }
      default:
        return (
          <>
            <ModalField label="Data" value={formatDate(t.date)} />
            <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
            <ModalField label="Typ transportu" value={t.type || t.category} />
            <ModalField label="Cena" value={priceStr} />
          </>
        )
    }
  }

  return (
    <div className="detail-modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="detail-modal">
        <div className="detail-modal-header" style={{ background: `linear-gradient(135deg, ${cfg.color}, ${cfg.color}cc)` }}>
          <div className="detail-modal-header-icon">
            <TransportIcon type={item.category} size={22} />
          </div>
          <div className="detail-modal-header-info">
            <div className="detail-modal-type">{cfg.label}</div>
            <div className="detail-modal-route">{route.main}</div>
            {route.detail && <div className="detail-modal-subtitle">{route.detail}</div>}
          </div>
          <button className="detail-modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="detail-modal-body">
          <div className="detail-fields-grid">
            {renderFields()}
          </div>

          {travelName && (
            <div className="detail-modal-section">
              <div className="detail-field">
                <div className="detail-field-label">Podróż</div>
                <div className="detail-field-value">
                  {travelId ? (
                    <Link to={`/travel/${travelId}`} className="acc-page-travel-link" onClick={onClose}>
                      {travelName}
                    </Link>
                  ) : travelName}
                </div>
              </div>
            </div>
          )}

          {item.notes && (
            <div className="detail-modal-section">
              <div className="detail-notes">{item.notes}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function TransportPage() {
  const [tab, setTab] = useState('all')
  const [layout, setLayout] = useState<'grid' | 'table'>(
    () => (localStorage.getItem('transport-layout') as 'grid' | 'table') || 'grid'
  )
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
    ...(otherData as any[]).map((t: any) => ({ ...t, category: t.type || 'other' })),
  ], [flightsData, carData, otherData])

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
  const changeLayout = (l: 'grid' | 'table') => {
    setLayout(l)
    localStorage.setItem('transport-layout', l)
  }

  const getTravelName = (travelId: any) => travelsMap[String(travelId)]?.name || ''

  const selectedTravel = selected ? travelsMap[String(selected.travelId)] : null

  return (
    <div className="page-container">

      {/* Stats */}
      <div className="global-stats" style={{ marginBottom: '1.5rem' }}>
        <div className="stat-card gradient-primary">
          <div className="stat-emoji">🛣️</div>
          <div className="stat-content">
            <div className="stat-value">{stats.totalDistance.toLocaleString('pl-PL')}</div>
            <div className="stat-label">Kilometrów</div>
          </div>
        </div>
        <div className="stat-card gradient-secondary">
          <div className="stat-emoji">🔄</div>
          <div className="stat-content">
            <div className="stat-value">{stats.count}</div>
            <div className="stat-label">Przejazdów</div>
          </div>
        </div>
        <div className="stat-card gradient-tertiary">
          <div className="stat-emoji">💸</div>
          <div className="stat-content">
            <div className="stat-value">{stats.totalCost.toLocaleString('pl-PL')} PLN</div>
            <div className="stat-label">Koszt całkowity</div>
          </div>
        </div>
        <div className="stat-card gradient-quaternary">
          <div className="stat-emoji">⏱️</div>
          <div className="stat-content">
            <div className="stat-value">{fmtDurMin(stats.totalDuration)}</div>
            <div className="stat-label">Czas podróży</div>
          </div>
        </div>
        <div className="stat-card gradient-quinary">
          <div className="stat-emoji">💰</div>
          <div className="stat-content">
            <div className="stat-value">{stats.avgCost.toLocaleString('pl-PL')} PLN</div>
            <div className="stat-label">Średnio na przejazd</div>
          </div>
        </div>
        <div className="stat-card gradient-senary">
          <div className="stat-emoji">🌱</div>
          <div className="stat-content">
            <div className="stat-value">{stats.totalCO2}</div>
            <div className="stat-label">kg CO₂</div>
          </div>
        </div>
      </div>

      {/* Filter panel */}
      <div className="filter-panel">
        <div className="filter-row">
          <div className="filter-group">
            <label><Search size={11} /> Szukaj</label>
            <input
              type="text" className="filter-select"
              placeholder="Trasa, operator, numer lotu..."
              value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
            />
          </div>
          <div className="filter-group">
            <label>Podróż</label>
            <select className="filter-select" value={travelFilter}
              onChange={e => { setTravelFilter(e.target.value); setPage(1) }}>
              <option value="">Wszystkie podróże</option>
              {(travelsList as any[]).map((t: any) => (
                <option key={t.id} value={String(t.id)}>{t.name}</option>
              ))}
            </select>
          </div>
          <div className="filter-group">
            <label><Calendar size={11} /> Data od</label>
            <input type="date" className="filter-select" value={dateFrom}
              onChange={e => { setDateFrom(e.target.value); setPage(1) }} />
          </div>
          <div className="filter-group">
            <label><Calendar size={11} /> Data do</label>
            <input type="date" className="filter-select" value={dateTo}
              onChange={e => { setDateTo(e.target.value); setPage(1) }} />
          </div>
        </div>
        <div className="filter-row">
          <div className="filter-group">
            <label><Ruler size={11} /> Min dystans (km)</label>
            <input type="number" className="filter-select" placeholder="0"
              value={minDistance} onChange={e => { setMinDistance(e.target.value); setPage(1) }} />
          </div>
          <div className="filter-group">
            <label><Ruler size={11} /> Max dystans (km)</label>
            <input type="number" className="filter-select" placeholder="∞"
              value={maxDistance} onChange={e => { setMaxDistance(e.target.value); setPage(1) }} />
          </div>
          <div className="filter-group">
            <label><CreditCard size={11} /> Min cena (PLN)</label>
            <input type="number" className="filter-select" placeholder="0"
              value={minPrice} onChange={e => { setMinPrice(e.target.value); setPage(1) }} />
          </div>
          <div className="filter-group">
            <label><CreditCard size={11} /> Max cena (PLN)</label>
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
              <button className="filter-clear-btn" onClick={resetFilters}>✕ Resetuj</button>
            )}
            <div className="layout-toggle-group">
              <button
                className={`layout-toggle-btn${layout === 'grid' ? ' active' : ''}`}
                onClick={() => changeLayout('grid')} title="Kafelki"
              >
                <LayoutGrid size={14} />
              </button>
              <button
                className={`layout-toggle-btn${layout === 'table' ? ' active' : ''}`}
                onClick={() => changeLayout('table')} title="Tabela"
              >
                <List size={14} />
              </button>
            </div>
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
            <TransportCard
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
