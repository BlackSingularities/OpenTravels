import { Plane, Calendar, Ruler, Briefcase } from 'lucide-react'
import { formatDate, formatPriceWithPln } from '../../utils/formatters'
import { TRANSPORT_CONFIG } from '../../config/constants'

function fmtMin(minutes: number | string): string {
  if (typeof minutes === 'string') {
    const m = minutes.match(/(\d+)h\s*(\d*)/)
    if (m) minutes = parseInt(m[1]) * 60 + parseInt(m[2] || '0')
    else return minutes || '-'
  }
  const n = Number(minutes)
  if (!n || n <= 0) return '-'
  const h = Math.floor(n / 60), m = n % 60
  if (h === 0) return `${m}min`
  if (m === 0) return `${h}h`
  return `${h}h ${m}min`
}

function fmtTime(iso: string | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
}

export function FlightCard({ item, travelName, onClick }: {
  item: any
  travelName?: string
  onClick: () => void
}) {
  const cfg = TRANSPORT_CONFIG['flight'] || { label: 'Lot', color: '#e53e3e' }

  const fromCity    = item.from?.city || item.from || ''
  const toCity      = item.to?.city   || item.to   || ''
  const fromIATA    = item.from?.airport || ''
  const toIATA      = item.to?.airport   || ''
  const fromAirport = item.from?.location?.split(',')[0] || fromCity
  const toAirport   = item.to?.location?.split(',')[0]   || toCity

  const depTime  = fmtTime(item.departureTime)
  const arrTime  = fmtTime(item.arrivalTime)
  const duration = item.duration ? fmtMin(item.duration) : ''
  const date     = formatDate((item.departureTime || '').substring(0, 10))
  const price    = item.pricePln ?? item.price ?? 0

  return (
    <div className="transport-card flight-card" onClick={onClick} style={{ cursor: 'pointer' }}>
      <div className="transport-card-header" style={{ background: `linear-gradient(135deg, ${cfg.color}, ${cfg.color}dd)` }}>
        <div className="transport-card-icon">
          <Plane size={16} />
        </div>
        <span className="transport-card-travel-name">{fromCity} → {toCity}</span>
      </div>

      <div className="transport-card-body">
        <div className="flight-card-route">
          <div className="flight-card-endpoint">
            <div className="flight-card-iata">{fromIATA}</div>
            <div className="flight-card-airport">{fromAirport}</div>
            {depTime && <div className="flight-card-time">{depTime}</div>}
          </div>

          <div className="flight-card-mid">
            {duration && <span className="flight-card-dur">{duration}</span>}
            <div className="flight-card-arrow">
              <Plane size={10} style={{ margin: '0 2px' }} />
            </div>
          </div>

          <div className="flight-card-endpoint">
            <div className="flight-card-iata">{toIATA}</div>
            <div className="flight-card-airport">{toAirport}</div>
            {arrTime && <div className="flight-card-time">{arrTime}</div>}
          </div>
        </div>

        <div className="transport-card-meta" style={{ marginTop: '0.5rem', gridTemplateColumns: 'repeat(4, 1fr)' }}>
          <span><Calendar size={11} /> {date}</span>
          {item.distance ? <span><Ruler size={11} /> {item.distance.toLocaleString('pl-PL')} km</span> : null}
          {item.airline && item.flightNumber
            ? <span><Plane size={11} /> {item.airline} {item.flightNumber}</span>
            : item.airline ? <span><Plane size={11} /> {item.airline}</span> : null}
          {item.aircraft ? <span>✈ {item.aircraft}</span> : null}
          {item.class    ? <span>🪑 {item.class}</span> : null}
          {item.seatNumber ? <span>💺 {item.seatNumber}</span> : null}
          {travelName && <span><Briefcase size={11} /> {travelName}</span>}
        </div>

        <div className="transport-card-footer">
          <div className="transport-card-amount">
            {price > 0 ? formatPriceWithPln(price, item.currency || 'PLN', item.pricePln) : '-'}
          </div>
        </div>
      </div>
    </div>
  )
}
