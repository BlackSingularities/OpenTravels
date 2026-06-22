import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { Plane, Clock, Ruler, Car, Train, Bus, Ship, Bike, X, Calendar, Building2 } from 'lucide-react'
import { formatDate, formatDuration, formatDistance, formatPriceWithPln, formatCurrency } from '../../utils/formatters'
import { TRANSPORT_CONFIG } from '../../config/constants'
import EmptyState from '../../components/ui/EmptyState'

interface Props { travelId: string }

const TRANSPORT_TABS = [
  { id: 'all',     label: 'Wszystkie' },
  { id: 'flight',  label: 'Loty' },
  { id: 'train',   label: 'Pociągi' },
  { id: 'bus',     label: 'Autobusy' },
  { id: 'car',     label: 'Samochód' },
  { id: 'taxi',    label: 'Taxi' },
  { id: 'ferry',   label: 'Prom' },
  { id: 'tuk-tuk', label: 'Tuk-tuk' },
  { id: 'scooter', label: 'Skuter' },
]

function fmtDurMin(minutes: number | string): string {
  if (typeof minutes === 'string') {
    const match = minutes.match(/(\d+)h\s*(\d*)m?i?n?/)
    if (match) {
      const h = parseInt(match[1])
      const m = parseInt(match[2] || '0')
      minutes = h * 60 + m
    } else {
      return String(minutes)
    }
  }
  if (!minutes || minutes <= 0) return '-'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m}min`
  if (m === 0) return `${h}h`
  return `${h}h ${m}min`
}

function TransportIcon({ type, size = 18 }: { type: string; size?: number }) {
  if (type === 'flight')  return <Plane size={size} />
  if (type === 'train' || type === 'metro') return <Train size={size} />
  if (type === 'bus')     return <Bus size={size} />
  if (type === 'ferry')   return <Ship size={size} />
  if (type === 'bicycle') return <Bike size={size} />
  return <Car size={size} />
}

function getRoute(t: any): string {
  if (t.from && t.to) {
    const fromCity = t.from?.city || t.from
    const toCity = t.to?.city || t.to
    return `${fromCity} → ${toCity}`
  }
  return '-'
}

function getDate(t: any): string {
  return t.departureTime || t.startDate || t.date || ''
}

// ── Modal ─────────────────────────────────────────────────────────────────────

function ModalField({ label, value }: { label: string; value?: string | number | null }) {
  if (value == null || value === '' || value === 0) return null
  return (
    <div className="detail-field">
      <div className="detail-field-label">{label}</div>
      <div className="detail-field-value">{String(value)}</div>
    </div>
  )
}

function TransportDetailModal({ item, onClose }: { item: any; onClose: () => void }) {
  const cfg = TRANSPORT_CONFIG[item.type] || { label: item.type || '-', color: '#718096' }
  const route = getRoute(item)
  const price = item.price ?? item.rentalCost ?? 0
  const currency = item.currency || 'PLN'
  const priceStr = price > 0 ? formatPriceWithPln(price, currency, item.pricePln) : null

  const renderFields = () => {
    const t = item
    switch (t.type) {
      case 'flight': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'd MMM yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'd MMM yyyy HH:mm') : null
        return (
          <>
            <ModalField label="Wylot" value={dep} />
            <ModalField label="Przylot" value={arr} />
            <ModalField label="Czas lotu" value={t.duration ? fmtDurMin(t.duration) : null} />
            <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
            <ModalField label="Linia lotnicza" value={t.airline} />
            <ModalField label="Nr lotu" value={t.flightNumber} />
            <ModalField label="Samolot" value={t.aircraft} />
            <ModalField label="Rejestracja" value={t.registration} />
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
            <ModalField label="Operator" value={t.operator || t.company} />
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
            <TransportIcon type={item.type} size={22} />
          </div>
          <div className="detail-modal-header-info">
            <div className="detail-modal-type">{cfg.label}</div>
            <div className="detail-modal-route">{route}</div>
          </div>
          <button className="detail-modal-close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="detail-modal-body">
          <div className="detail-fields-grid">{renderFields()}</div>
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

// ── Transport Card ─────────────────────────────────────────────────────────────

function TransportCard({ t, onClick }: { t: any; onClick: () => void }) {
  const cfg = TRANSPORT_CONFIG[t.type] || { label: t.type || 'Inne', color: '#718096' }
  const route = getRoute(t)
  const dateStr = formatDate(getDate(t))
  const price = t.price ?? t.rentalCost ?? 0
  const currency = t.currency || 'PLN'

  let timeStr = ''
  if (t.departureTime) {
    const d = new Date(t.departureTime)
    if (!isNaN(d.getTime())) {
      timeStr = d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
    }
  }

  let additionalInfo: React.ReactNode = null
  if (t.type === 'flight' && t.flightNumber) {
    additionalInfo = <span><Plane size={11} /> {`${t.airline || ''} ${t.flightNumber}`.trim()}</span>
  } else if (t.operator || t.company) {
    additionalInfo = <span><Building2 size={11} /> {t.operator || t.company}</span>
  }

  return (
    <div className="transport-card" onClick={onClick}>
      <div className="transport-card-header" style={{ background: `linear-gradient(135deg, ${cfg.color}, ${cfg.color}dd)` }}>
        <div className="transport-card-icon">
          <TransportIcon type={t.type} size={20} />
        </div>
        <div className="transport-card-type">
          <span className="type-label">{cfg.label}</span>
        </div>
      </div>
      <div className="transport-card-body">
        <h4 className="transport-card-title">{route}</h4>
        <div className="transport-card-meta">
          <span><Calendar size={11} /> {dateStr}{timeStr ? ` ${timeStr}` : ''}</span>
          {t.distance ? <span><Ruler size={11} /> {t.distance.toLocaleString('pl-PL')} km</span> : null}
          {t.duration ? <span><Clock size={11} /> {fmtDurMin(t.duration)}</span> : null}
          {additionalInfo}
        </div>
        <div className="transport-card-footer">
          <div className="transport-card-amount">
            {price > 0 ? formatPriceWithPln(price, currency, t.pricePln) : '-'}
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Main Tab ──────────────────────────────────────────────────────────────────

export default function TransportTab({ travelId }: Props) {
  const [activeType, setActiveType] = useState('all')
  const [selected, setSelected] = useState<any>(null)

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.travels.transport(travelId),
    queryFn: () => travelsApi.transport(travelId),
  })

  if (isLoading) return (
    <div className="transport-grid">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="transport-card" style={{ height: 160, animation: 'pulse 2s infinite' }} />
      ))}
    </div>
  )

  const flights  = data?.flights  ?? []
  const carTrips = data?.carTrips ?? []
  const other    = data?.other    ?? []

  if (!flights.length && !carTrips.length && !other.length)
    return <EmptyState icon={Plane} title="Brak transportu" description="Brak zarejestrowanych przejazdów" />

  const allTransport: any[] = [
    ...flights.map((f: any)  => ({ ...f, type: 'flight' })),
    ...carTrips.map((c: any) => ({ ...c, type: 'car'    })),
    ...other.map((o: any)    => ({ ...o })),
  ].sort((a, b) => {
    const da = new Date(a.departureTime || a.date || '').getTime()
    const db = new Date(b.departureTime || b.date || '').getTime()
    if (isNaN(da) && isNaN(db)) return 0
    if (isNaN(da)) return 1
    if (isNaN(db)) return -1
    return da - db
  })

  const existingTypes = new Set(allTransport.map(t => t.type))
  const visibleTabs = TRANSPORT_TABS.filter(tab => tab.id === 'all' || existingTypes.has(tab.id))

  const filtered = activeType === 'all'
    ? allTransport
    : allTransport.filter(t => t.type === activeType)

  const totalTrips      = allTransport.length
  const totalDistance   = allTransport.reduce((s, t) => s + (t.distance ?? 0), 0)
  const totalFlightMins = flights.reduce((s: number, f: any) => s + (typeof f.duration === 'number' ? f.duration : 0), 0)
  const totalCost       = allTransport.reduce((s, t) => s + (t.pricePln ?? t.price ?? t.rentalCost ?? 0), 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

      {/* ── Statistics ── */}
      <div className="global-stats">
        <div className="stat-card gradient-secondary">
          <div className="stat-emoji">🔄</div>
          <div className="stat-content">
            <div className="stat-value">{totalTrips}</div>
            <div className="stat-label">Przejazdów</div>
          </div>
        </div>
        {totalDistance > 0 && (
          <div className="stat-card gradient-primary">
            <div className="stat-emoji">🛣️</div>
            <div className="stat-content">
              <div className="stat-value">{formatDistance(totalDistance)}</div>
              <div className="stat-label">Łączny dystans</div>
            </div>
          </div>
        )}
        {totalFlightMins > 0 && (
          <div className="stat-card gradient-quaternary">
            <div className="stat-emoji">⏱️</div>
            <div className="stat-content">
              <div className="stat-value">{formatDuration(totalFlightMins)}</div>
              <div className="stat-label">Czas lotów</div>
            </div>
          </div>
        )}
        {totalCost > 0 && (
          <div className="stat-card gradient-tertiary">
            <div className="stat-emoji">💸</div>
            <div className="stat-content">
              <div className="stat-value">{formatCurrency(totalCost)}</div>
              <div className="stat-label">Łączny koszt</div>
            </div>
          </div>
        )}
      </div>

      {/* ── Type tabs (only when >1 type) ── */}
      {visibleTabs.length > 2 && (
        <div className="transport-type-tabs">
          {visibleTabs.map(tab => (
            <button
              key={tab.id}
              className={`transport-tab-btn${activeType === tab.id ? ' active' : ''}`}
              onClick={() => setActiveType(tab.id)}
            >
              {tab.label}
              {tab.id !== 'all' && (
                <span className="transport-tab-count">
                  {allTransport.filter(t => t.type === tab.id).length}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* ── Transport grid ── */}
      <div className="transport-grid">
        {filtered.map((t: any, i: number) => (
          <TransportCard key={t.id ?? i} t={t} onClick={() => setSelected(t)} />
        ))}
      </div>

      {/* ── Modal ── */}
      {selected && (
        <TransportDetailModal item={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  )
}
