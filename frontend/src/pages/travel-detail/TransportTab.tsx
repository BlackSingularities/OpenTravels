import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { Plane, Clock, Ruler, ArrowRight, Car, Train, Bus, Ship, Bike, FileText, MapPin, Users, ChevronDown, ChevronUp } from 'lucide-react'
import { formatDate, formatDuration, formatDistance, formatPriceWithPln, formatCurrency } from '../../utils/formatters'
import { TRANSPORT_CONFIG } from '../../config/constants'
import EmptyState from '../../components/ui/EmptyState'
import { mediaUrl } from '../../config/env'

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

function TransportIcon({ type, size = 18 }: { type: string; size?: number }) {
  if (type === 'flight')  return <Plane size={size} />
  if (type === 'train' || type === 'metro') return <Train size={size} />
  if (type === 'bus')     return <Bus size={size} />
  if (type === 'ferry')   return <Ship size={size} />
  if (type === 'bicycle') return <Bike size={size} />
  return <Car size={size} />
}

function FlightCard({ f }: { f: any }) {
  return (
    <div className="flight-card">
      <div className="flight-route">
        <div className="flight-airport" style={{ textAlign: 'right' }}>
          <div className="flight-airport-code">{f.from?.airport ?? f.from}</div>
          <div className="flight-airport-city">{f.from?.city}</div>
        </div>
        <div className="flight-arrow">
          <ArrowRight size={18} />
          {f.airline && (
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 2 }}>
              {f.airline}
            </span>
          )}
        </div>
        <div className="flight-airport">
          <div className="flight-airport-code">{f.to?.airport ?? f.to}</div>
          <div className="flight-airport-city">{f.to?.city}</div>
        </div>
        {f.price != null && f.price > 0 && (
          <div className="flight-price">{formatPriceWithPln(f.price, f.currency, f.pricePln)}</div>
        )}
      </div>
      <div className="flight-meta">
        {f.flightNumber && <span className="flight-meta-item"><Plane size={11} /> {f.flightNumber}</span>}
        {f.duration    && <span className="flight-meta-item"><Clock size={11} /> {formatDuration(f.duration)}</span>}
        {f.distance    && <span className="flight-meta-item"><Ruler size={11} /> {formatDistance(f.distance)}</span>}
        {f.departureTime && <span className="flight-meta-item">{formatDate(f.departureTime)}</span>}
      </div>
    </div>
  )
}

function OtherCard({ t }: { t: any }) {
  const [expanded, setExpanded] = useState(false)
  const cfg   = TRANSPORT_CONFIG[t.type]
  const color = cfg?.color ?? '#a0aec0'
  const label = cfg?.label ?? t.type

  const tickets: string[] = Array.isArray(t.ticketFile) ? t.ticketFile : t.ticketFile ? [t.ticketFile] : []
  const hasExtra = !!(t.tourName || t.operator || t.bookingReference || t.keyStops?.length || t.includes?.length || tickets.length)

  return (
    <div className="transport-other-card" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
        <div className="transport-card-icon" style={{ backgroundColor: `${color}22`, color, flexShrink: 0 }}>
          <TransportIcon type={t.type} size={18} />
        </div>
        <div className="transport-card-content" style={{ flex: 1, minWidth: 0 }}>
          {t.tourName && (
            <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)', marginBottom: '0.25rem', lineHeight: 1.3 }}>
              {t.tourName}
            </div>
          )}
          <div className="transport-card-route">
            <span>{t.from}</span>
            <ArrowRight size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            <span>{t.to}</span>
          </div>
          <div className="transport-card-meta">
            <span className="transport-type-badge" style={{ backgroundColor: `${color}22`, color }}>{label}</span>
            {t.operator && <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>🚌 {t.operator}</span>}
            {(t.departureTime || t.date) && <span>{formatDate(t.departureTime ?? t.date)}</span>}
            {t.duration && <span><Clock size={11} /> {t.duration}</span>}
            {t.distance != null && t.distance > 0 && <span><Ruler size={11} /> {formatDistance(t.distance)}</span>}
            {t.participants && <span><Users size={11} /> {t.participants} os.</span>}
            {(t.price ?? t.rentalCost ?? 0) > 0 && (
              <span>{formatPriceWithPln(t.price ?? t.rentalCost, t.currency, t.pricePln)}</span>
            )}
          </div>
        </div>
        {hasExtra && (
          <button
            onClick={() => setExpanded(e => !e)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '4px', flexShrink: 0 }}
            title={expanded ? 'Zwiń' : 'Rozwiń szczegóły'}
          >
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        )}
      </div>

      {hasExtra && expanded && (
        <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {t.bookingReference && (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              <span style={{ color: 'var(--text-muted)' }}>Rezerwacja:</span> <strong>{t.bookingReference}</strong>
              {t.platform && <span style={{ marginLeft: 8, color: 'var(--text-muted)' }}>({t.platform})</span>}
              {t.pin && <span style={{ marginLeft: 8 }}>PIN: <strong>{t.pin}</strong></span>}
            </div>
          )}
          {t.keyStops?.length > 0 && (
            <div style={{ fontSize: '0.8rem' }}>
              <div style={{ color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                <MapPin size={11} style={{ display: 'inline', marginRight: 4 }} />Przystanki:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                {t.keyStops.map((s: string, i: number) => (
                  <span key={i} style={{ background: 'var(--bg-tertiary)', padding: '2px 8px', borderRadius: '20px', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    {i + 1}. {s}
                  </span>
                ))}
              </div>
            </div>
          )}
          {t.includes?.length > 0 && (
            <div style={{ fontSize: '0.78rem' }}>
              <div style={{ color: 'var(--text-muted)', marginBottom: '0.2rem' }}>W cenie:</div>
              {t.includes.map((inc: string, i: number) => (
                <div key={i} style={{ color: 'var(--color-success)' }}>✓ {inc}</div>
              ))}
            </div>
          )}
          {t.notIncludes?.length > 0 && (
            <div style={{ fontSize: '0.78rem' }}>
              <div style={{ color: 'var(--text-muted)', marginBottom: '0.2rem' }}>Nie w cenie:</div>
              {t.notIncludes.map((exc: string, i: number) => (
                <div key={i} style={{ color: 'var(--color-danger, #ef4444)' }}>✗ {exc}</div>
              ))}
            </div>
          )}
          {t.whatToBring?.length > 0 && (
            <div style={{ fontSize: '0.78rem' }}>
              <div style={{ color: 'var(--text-muted)', marginBottom: '0.2rem' }}>Zabrać:</div>
              <div style={{ color: 'var(--text-secondary)' }}>{t.whatToBring.join(', ')}</div>
            </div>
          )}
          {t.notes && (
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
              {t.notes}
            </div>
          )}
          {tickets.length > 0 && (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
              {tickets.map((url, i) => (
                <a
                  key={i}
                  href={mediaUrl(url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    padding: '5px 12px', borderRadius: 8,
                    background: 'var(--accent-primary)', color: 'white',
                    fontSize: '0.8rem', fontWeight: 600, textDecoration: 'none',
                  }}
                >
                  <FileText size={13} />
                  Bilet PDF {tickets.length > 1 ? i + 1 : ''}
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function TransportTab({ travelId }: Props) {
  const [activeType, setActiveType] = useState('all')

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.travels.transport(travelId),
    queryFn: () => travelsApi.transport(travelId),
  })

  if (isLoading) return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flight-card" style={{ height: 100, animation: 'pulse 2s infinite' }} />
      ))}
    </div>
  )

  const flights  = data?.flights  ?? []
  const carTrips = data?.carTrips ?? []
  const other    = data?.other    ?? []

  if (!flights.length && !carTrips.length && !other.length)
    return <EmptyState icon={Plane} title="Brak transportu" description="Brak zarejestrowanych przejazdów" />

  // Unified transport list with _kind tag
  const allTransport: any[] = [
    ...flights.map((f: any)  => ({ ...f, _kind: 'flight', type: 'flight' })),
    ...carTrips.map((c: any) => ({ ...c, _kind: 'car',    type: 'car'    })),
    ...other.map((o: any)    => ({ ...o, _kind: 'other',  type: o.type   })),
  ]

  // Only show tabs for types that exist in data
  const existingTypes = new Set(allTransport.map(t => t.type))
  const visibleTabs = TRANSPORT_TABS.filter(tab => tab.id === 'all' || existingTypes.has(tab.id))

  // Active type filter
  const filtered = activeType === 'all'
    ? allTransport
    : allTransport.filter(t => t.type === activeType)

  // Statistics
  const totalTrips        = allTransport.length
  const totalDistance     = allTransport.reduce((s, t) => s + (t.distance ?? 0), 0)
  const totalFlightMins   = flights.reduce((s: number, f: any) => s + (f.duration ?? 0), 0)
  const totalCost         = allTransport.reduce((s, t) => s + (t.pricePln ?? t.price ?? t.rentalCost ?? 0), 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

      {/* ── Statistics ── */}
      <div className="transport-stats-grid">
        <div className="transport-stat-card">
          <div className="transport-stat-value">{totalTrips}</div>
          <div className="transport-stat-label">Przejazdów</div>
        </div>
        {totalDistance > 0 && (
          <div className="transport-stat-card">
            <div className="transport-stat-value">{formatDistance(totalDistance)}</div>
            <div className="transport-stat-label">Łączny dystans</div>
          </div>
        )}
        {totalFlightMins > 0 && (
          <div className="transport-stat-card">
            <div className="transport-stat-value">{formatDuration(totalFlightMins)}</div>
            <div className="transport-stat-label">Czas lotów</div>
          </div>
        )}
        {totalCost > 0 && (
          <div className="transport-stat-card">
            <div className="transport-stat-value">{formatCurrency(totalCost)}</div>
            <div className="transport-stat-label">Łączny koszt</div>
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

      {/* ── Transport list ── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {filtered.map((t: any, i: number) =>
          t._kind === 'flight'
            ? <FlightCard key={t.id ?? i} f={t} />
            : <OtherCard  key={t.id ?? i} t={t} />
        )}
      </div>
    </div>
  )
}
