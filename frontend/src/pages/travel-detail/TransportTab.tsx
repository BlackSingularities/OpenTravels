import { useState } from 'react'
import { useUIStore } from '../../stores/uiStore'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { Plane, Clock, Ruler, Car, Train, Bus, Ship, Bike, Footprints, Calendar, Building2, Route, CreditCard } from 'lucide-react'
import { formatDate, formatDuration, formatDistance, transportDisplayPrice, formatCurrency } from '../../utils/formatters'
import { TRANSPORT_CONFIG } from '../../config/constants'
import EmptyState from '../../components/ui/EmptyState'
import { TransportModal } from '../../components/transport/TransportModal'
import { FlightCard } from '../../components/transport/FlightCard'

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
  { id: 'walk',    label: 'Pieszo' },
  { id: 'pieszo',  label: 'Pieszo' },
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
  if (type === 'walk' || type === 'pieszo') return <Footprints size={size} />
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


// ── Transport Card ─────────────────────────────────────────────────────────────

function TransportCard({ t, onClick }: { t: any; onClick: () => void }) {
  const cfg = TRANSPORT_CONFIG[t.type] || { label: t.type || 'Inne', color: '#718096' }
  const route = getRoute(t)
  const dateStr = formatDate(getDate(t))
  const priceRaw = t.price ?? t.tripCost ?? t.rentalCost ?? 0
  const price = typeof priceRaw === 'string' ? parseFloat(priceRaw) || 0 : (Number(priceRaw) || 0)
  const currency = t.currency || t.tripCurrency || 'PLN'
  const displayPrice = t.type === 'car' && t.pricePln != null
    ? { text: formatCurrency(Number(t.pricePln), 'PLN'), fromAttraction: false }
    : transportDisplayPrice(price, currency, t.pricePln, t)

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
  } else if (t.type === 'train' && t.trainNumber) {
    additionalInfo = <span><Train size={11} /> {`${t.operator || ''} ${t.trainNumber}`.trim()}</span>
  } else if (t.operator || t.company) {
    additionalInfo = <span><Building2 size={11} /> {t.operator || t.company}</span>
  }

  return (
    <div className="transport-card" onClick={onClick}>
      <div className="transport-card-header" style={{ background: `linear-gradient(135deg, ${cfg.color}, ${cfg.color}dd)` }}>
        <div className="transport-card-icon">
          <TransportIcon type={t.type} size={16} />
        </div>
        <span className="transport-card-travel-name">{route}</span>
      </div>
      <div className="transport-card-body">
        <div className="transport-card-meta">
          <span><Calendar size={11} /> {dateStr}{timeStr ? ` ${timeStr}` : ''}</span>
          {t.distance ? <span><Ruler size={11} /> {t.distance.toLocaleString('pl-PL')} km</span> : null}
          {t.duration ? <span><Clock size={11} /> {fmtDurMin(t.duration)}</span> : null}
          {additionalInfo}
        </div>
        {t.type !== 'walk' && t.type !== 'pieszo' && (
          <div className="transport-card-footer">
            <div
              className="transport-card-amount"
              title={displayPrice.fromAttraction ? `Cena aktywności "${t.linkedAttractionName || ''}" — informacyjnie, nie liczona do kosztów transportu` : undefined}
              style={displayPrice.fromAttraction ? { fontStyle: 'italic', opacity: 0.75 } : undefined}
            >
              {displayPrice.text}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Main Tab ──────────────────────────────────────────────────────────────────

export default function TransportTab({ travelId }: Props) {
  const [activeType, setActiveType] = useState('all')
  const [selected, setSelected] = useState<any>(null)
  const { transportLayout } = useUIStore()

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
  // walk i pieszo traktujemy jako jeden typ
  const visibleTabs = TRANSPORT_TABS.filter(tab => {
    if (tab.id === 'all') return true
    if (tab.id === 'walk') return existingTypes.has('walk') || existingTypes.has('pieszo')
    if (tab.id === 'pieszo') return false  // ukryj duplikat — walk go zastępuje
    return existingTypes.has(tab.id)
  })

  const filtered = activeType === 'all'
    ? allTransport
    : activeType === 'walk'
      ? allTransport.filter(t => t.type === 'walk' || t.type === 'pieszo')
      : allTransport.filter(t => t.type === activeType)

  const totalTrips      = allTransport.length
  const totalDistance   = allTransport.reduce((s, t) => s + (t.distance ?? 0), 0)
  const totalFlightMins = flights.reduce((s: number, f: any) => s + (typeof f.duration === 'number' ? f.duration : 0), 0)
  const totalCost = allTransport.reduce((s, t) => {
    const raw = t.pricePln ?? t.price ?? t.rentalCost ?? 0
    return s + (typeof raw === 'string' ? parseFloat(raw) || 0 : (Number(raw) || 0))
  }, 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

      {/* ── Statistics ── */}
      <div className="global-stats">
        <div className="stat-card gradient-secondary">
          <div className="stat-emoji"><Route /></div>
          <div className="stat-content">
            <div className="stat-value">{totalTrips}</div>
            <div className="stat-label">Przejazdów</div>
          </div>
        </div>
        {totalDistance > 0 && (
          <div className="stat-card gradient-primary">
            <div className="stat-emoji"><Ruler /></div>
            <div className="stat-content">
              <div className="stat-value">{formatDistance(totalDistance)}</div>
              <div className="stat-label">Łączny dystans</div>
            </div>
          </div>
        )}
        {totalFlightMins > 0 && (
          <div className="stat-card gradient-quaternary">
            <div className="stat-emoji"><Clock /></div>
            <div className="stat-content">
              <div className="stat-value">{formatDuration(totalFlightMins)}</div>
              <div className="stat-label">Czas lotów</div>
            </div>
          </div>
        )}
        {totalCost > 0 && (
          <div className="stat-card gradient-tertiary">
            <div className="stat-emoji"><CreditCard /></div>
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
                  {tab.id === 'walk'
                    ? allTransport.filter(t => t.type === 'walk' || t.type === 'pieszo').length
                    : allTransport.filter(t => t.type === tab.id).length}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* ── Transport grid / table ── */}
      {transportLayout === 'table' ? (
        <div className="tab-table-container">
          <table className="tab-table">
            <thead>
              <tr>
                <th>Data</th>
                <th>Typ</th>
                <th>Trasa</th>
                <th>Dystans</th>
                <th>Czas</th>
                <th style={{ textAlign: 'right' }}>Koszt</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t: any, i: number) => {
                const cfg = TRANSPORT_CONFIG[t.type] || { label: t.type || 'Inne', color: '#718096' }
                const route = getRoute(t)
                const dateStr = formatDate(getDate(t))
                const priceRaw = t.price ?? t.tripCost ?? t.rentalCost ?? 0
                const price = typeof priceRaw === 'string' ? parseFloat(priceRaw) || 0 : (Number(priceRaw) || 0)
                const displayPrice = t.type === 'car' && t.pricePln != null
                  ? { text: formatCurrency(Number(t.pricePln), 'PLN'), fromAttraction: false }
                  : transportDisplayPrice(price, t.currency || t.tripCurrency, t.pricePln, t)
                return (
                  <tr key={t.id ?? i} onClick={() => setSelected(t)} style={{ cursor: 'pointer' }}>
                    <td style={{ whiteSpace: 'nowrap' }}>{dateStr || '—'}</td>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.78rem', padding: '2px 8px', borderRadius: 99, background: `${cfg.color}22`, color: cfg.color }}>
                        <TransportIcon type={t.type} size={12} />
                        {cfg.label}
                      </span>
                    </td>
                    <td>{route}</td>
                    <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t.distance ? `${t.distance} km` : '—'}</td>
                    <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t.duration ? fmtDurMin(t.duration) : '—'}</td>
                    <td
                      style={{ textAlign: 'right', whiteSpace: 'nowrap', ...(displayPrice.fromAttraction ? { fontStyle: 'italic', opacity: 0.75 } : {}) }}
                      title={displayPrice.fromAttraction ? `Cena aktywności "${t.linkedAttractionName || ''}" — informacyjnie, nie liczona do kosztów transportu` : undefined}
                    >
                      {displayPrice.text}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="transport-grid">
          {filtered.map((t: any, i: number) => (
            t.type === 'flight'
              ? <FlightCard key={t.id ?? i} item={t} onClick={() => setSelected(t)} />
              : <TransportCard key={t.id ?? i} t={t} onClick={() => setSelected(t)} />
          ))}
        </div>
      )}

      {/* ── Modal ── */}
      {selected && (
        <TransportModal item={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  )
}
