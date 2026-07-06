import { Plane, Calendar, Ruler, Clock, Briefcase } from 'lucide-react'
import { formatDate, transportDisplayPrice } from '../../utils/formatters'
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

  const fromCity = item.from?.city || item.from || ''
  const toCity   = item.to?.city   || item.to   || ''
  const depTime  = fmtTime(item.departureTime)
  const arrTime  = fmtTime(item.arrivalTime)
  const date     = formatDate((item.departureTime || '').substring(0, 10))
  const price    = typeof item.price === 'string' ? parseFloat(item.price) || 0 : (item.price || 0)
  const displayPrice = transportDisplayPrice(price, item.currency, item.pricePln, item)

  return (
    <div className="transport-card" onClick={onClick} style={{ cursor: 'pointer' }}>
      <div className="transport-card-header" style={{ background: `linear-gradient(135deg, ${cfg.color}, ${cfg.color}dd)` }}>
        <div className="transport-card-icon">
          <Plane size={16} />
        </div>
        <span className="transport-card-travel-name">{fromCity} → {toCity}</span>
      </div>

      <div className="transport-card-body">
        <div className="transport-card-meta">
          <span><Calendar size={11} /> {date}{depTime ? ` ${depTime}` : ''}{arrTime ? ` → ${arrTime}` : ''}</span>
          {item.distance ? <span><Ruler size={11} /> {item.distance.toLocaleString('pl-PL')} km</span> : null}
          {item.duration ? <span><Clock size={11} /> {fmtMin(item.duration)}</span> : null}
          {(item.airline || item.flightNumber)
            ? <span><Plane size={11} /> {[item.airline, item.flightNumber].filter(Boolean).join(' ')}</span>
            : null}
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
