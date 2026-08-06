import { lazy, Suspense } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { TravelSummary } from '../../types'
import { formatDateRange } from '../../utils/formatters'
import { getFlagEmoji } from '../../utils/countryFlags'
import { useAuthStore } from '../../stores/authStore'
import {
  Bed, Bike, Building2, CalendarDays, Camera, Car, Clock3, CreditCard,
  Pencil, Plane, Ship, Train, Bus, type LucideIcon,
} from 'lucide-react'

const TravelMiniMap = lazy(() => import('./TravelMiniMap'))

const TRANSPORT_ICONS: Record<string, LucideIcon> = {
  flight: Plane,
  car: Car,
  train: Train,
  bus: Bus,
  ferry: Ship,
  metro: Train,
  tram: Train,
  bicycle: Bike,
  other: Train,
}

interface TravelCardProps {
  travel: TravelSummary
  expensePln?: number
}

export default function TravelCard({ travel, expensePln }: TravelCardProps) {
  const navigate = useNavigate()
  const { isDemo } = useAuthStore()
  const dateRange = formatDateRange(travel.startDate, travel.endDate)
  const days = travel.durationDays ?? 0
  const arcs = travel.mapArcs ?? []
  const routes = arcs.map(arc => ({ ...arc, gpsPoints: arc.gpsPoints && arc.gpsPoints.length > 1 ? arc.gpsPoints : undefined }))
  const flightCount = travel.flightCount ?? 0
  const photoCount = travel.photoCount ?? 0
  const hasMap = arcs.length > 0
  const TransportIcon = travel.mainTransportMode ? TRANSPORT_ICONS[travel.mainTransportMode] : null

  return (
    <Link to={`/travel/${travel.id}`} className="travel-card">
      <div className="travel-card-image">

        {/* Background: zawsze mapa lub gradient */}
        {hasMap ? (
          <div style={{ position: 'absolute', inset: 0 }}>
            <Suspense fallback={<div style={{ width: '100%', height: '100%', background: '#c8d8e8' }} />}>
              <TravelMiniMap routes={routes} />
            </Suspense>
          </div>
        ) : (
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg, #667eea, #764ba2)' }} />
        )}

        {/* Dominant transport icon — top left, always visible */}
        {TransportIcon && (
          <div className="travel-card-transport-icon" title={travel.mainTransportMode}>
            <TransportIcon size={22} />
          </div>
        )}

        {/* Edit button — visible on hover, positioned below transport icon */}
        {!isDemo && (
          <button
            className="travel-card-edit-btn"
            title="Edytuj podróż"
            style={TransportIcon ? { top: 'calc(var(--spacing-sm) + 34px)' } : undefined}
            onClick={e => { e.preventDefault(); navigate(`/travel/${travel.id}/edit`) }}
          >
            <Pencil size={14} />
          </button>
        )}

        {/* Country flags — top right, max 4 w jednej linii */}
        {travel.countries.length > 0 && (
          <div className="travel-card-flags">
            {travel.countries.slice(0, 5).map(c => {
              const emoji = getFlagEmoji(c)
              return (
                <div key={c} className="travel-card-flag-slot" title={c}>
                  {emoji
                    ? <span className={`travel-card-flag-emoji ${emoji}`}></span>
                    : <span className="travel-card-flag-badge">{c.slice(0, 2).toUpperCase()}</span>}
                </div>
              )
            })}
            {travel.countries.length > 5 && (
              <div className="travel-card-flag-badge" title={travel.countries.slice(5).join(', ')}>
                +{travel.countries.length - 5}
              </div>
            )}
          </div>
        )}

        {/* Overlay: title + stats + expenses */}
        <div className="travel-card-overlay">
          <div className="travel-card-overlay-content">
            <h3 className="travel-card-title">{travel.name}</h3>
            {dateRange && (
              <div className="travel-card-dates">
                <span className="travel-card-dates-icon"><CalendarDays size={13} /></span>
                {dateRange}
              </div>
            )}
            <div className="travel-card-stats">
              <div className="card-stat" title={`${days} ${days === 1 ? 'dzień' : 'dni'}`}>
                <span className="card-stat-icon"><Clock3 size={12} /></span>
                <span className="card-stat-value">{days}</span>
              </div>
              {travel.accommodationCount > 0 && (
                <div className="card-stat" title={`${travel.accommodationCount} noclegi`}>
                  <span className="card-stat-icon"><Bed size={12} /></span>
                  <span className="card-stat-value">{travel.accommodationCount}</span>
                </div>
              )}
              {travel.citiesCount > 0 && (
                <div className="card-stat" title={`${travel.citiesCount} miast`}>
                  <span className="card-stat-icon"><Building2 size={12} /></span>
                  <span className="card-stat-value">{travel.citiesCount}</span>
                </div>
              )}
              {flightCount > 0 && (
                <div className="card-stat" title={`${flightCount} lotów`}>
                  <span className="card-stat-icon"><Plane size={12} /></span>
                  <span className="card-stat-value">{flightCount}</span>
                </div>
              )}
              {photoCount > 0 && (
                <div className="card-stat" title={`${photoCount} zdjęć`}>
                  <span className="card-stat-icon"><Camera size={12} /></span>
                  <span className="card-stat-value">{photoCount}</span>
                </div>
              )}
              {expensePln != null && expensePln > 0 && (
                <div className="travel-card-expense" title="Łączne wydatki">
                  <CreditCard size={12} /> {Math.round(expensePln).toLocaleString('pl-PL')} PLN
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Link>
  )
}
