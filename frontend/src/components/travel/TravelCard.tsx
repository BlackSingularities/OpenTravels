import { lazy, Suspense } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { TravelSummary } from '../../types'
import { formatDateRange } from '../../utils/formatters'
import { getFlagEmoji } from '../../utils/countryFlags'
import { useAuthStore } from '../../stores/authStore'

const TravelMiniMap = lazy(() => import('./TravelMiniMap'))

const TRANSPORT_ICONS: Record<string, string> = {
  flight:   '✈️',
  car:      '🚗',
  train:    '🚂',
  bus:      '🚌',
  ferry:    '⛴️',
  metro:    '🚇',
  tram:     '🚋',
  bicycle:  '🚲',
  other:    '🚀',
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
  const transportIcon = travel.mainTransportMode ? TRANSPORT_ICONS[travel.mainTransportMode] : null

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
        {transportIcon && (
          <div className="travel-card-transport-icon" title={travel.mainTransportMode}>
            <span style={{ fontSize: '1.05rem', filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.55))' }}>
              {transportIcon}
            </span>
          </div>
        )}

        {/* Edit button — visible on hover, positioned below transport icon */}
        {!isDemo && (
          <button
            className="travel-card-edit-btn"
            title="Edytuj podróż"
            style={transportIcon ? { top: 'calc(var(--spacing-sm) + 34px)' } : undefined}
            onClick={e => { e.preventDefault(); navigate(`/travel/${travel.id}/edit`) }}
          >
            ✏️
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
                <span className="travel-card-dates-icon">📅</span>
                {dateRange}
              </div>
            )}
            <div className="travel-card-stats">
              <div className="card-stat" title={`${days} ${days === 1 ? 'dzień' : 'dni'}`}>
                <span className="card-stat-icon">📆</span>
                <span className="card-stat-value">{days}</span>
              </div>
              {travel.accommodationCount > 0 && (
                <div className="card-stat" title={`${travel.accommodationCount} noclegi`}>
                  <span className="card-stat-icon">🏨</span>
                  <span className="card-stat-value">{travel.accommodationCount}</span>
                </div>
              )}
              {travel.citiesCount > 0 && (
                <div className="card-stat" title={`${travel.citiesCount} miast`}>
                  <span className="card-stat-icon">🏙️</span>
                  <span className="card-stat-value">{travel.citiesCount}</span>
                </div>
              )}
              {flightCount > 0 && (
                <div className="card-stat" title={`${flightCount} lotów`}>
                  <span className="card-stat-icon">✈️</span>
                  <span className="card-stat-value">{flightCount}</span>
                </div>
              )}
              {photoCount > 0 && (
                <div className="card-stat" title={`${photoCount} zdjęć`}>
                  <span className="card-stat-icon">📷</span>
                  <span className="card-stat-value">{photoCount}</span>
                </div>
              )}
              {expensePln != null && expensePln > 0 && (
                <div className="travel-card-expense" title="Łączne wydatki">
                  💰 {Math.round(expensePln).toLocaleString('pl-PL')} PLN
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Link>
  )
}
