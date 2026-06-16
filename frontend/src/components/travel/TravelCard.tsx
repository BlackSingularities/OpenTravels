import { lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import type { TravelSummary } from '../../types'
import { formatDateRange } from '../../utils/formatters'
import { getFlagUrl } from '../../utils/countryFlags'

const TravelMiniMap = lazy(() => import('./TravelMiniMap'))

interface TravelCardProps {
  travel: TravelSummary
  expensePln?: number
}

export default function TravelCard({ travel, expensePln }: TravelCardProps) {
  const dateRange = formatDateRange(travel.startDate, travel.endDate)
  const days = travel.durationDays ?? 0
  const arcs = travel.mapArcs ?? []
  const flightCount = travel.flightCount ?? 0
  const photoCount = travel.photoCount ?? 0
  const hasMap = arcs.length > 0

  return (
    <Link to={`/travel/${travel.id}`} className="travel-card">
      <div className="travel-card-image">

        {/* Background: cover photo OR mini map OR gradient */}
        {travel.coverThumbnail || travel.coverImage ? (
          <img
            src={travel.coverThumbnail || travel.coverImage}
            alt={travel.name}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : hasMap ? (
          <div style={{ position: 'absolute', inset: 0 }}>
            <Suspense fallback={<div style={{ width: '100%', height: '100%', background: '#c8d8e8' }} />}>
              <TravelMiniMap arcs={arcs} />
            </Suspense>
          </div>
        ) : (
          <div style={{ width: '100%', height: '100%', background: 'linear-gradient(135deg, #667eea, #764ba2)' }} />
        )}

        {/* Country flags — top right, max 4 w jednej linii */}
        {travel.countries.length > 0 && (
          <div className="travel-card-flags">
            {travel.countries.slice(0, 4).map(c => {
              const url = getFlagUrl(c, 'h20')
              return url ? (
                <img
                  key={c}
                  src={url}
                  alt={c}
                  title={c}
                  className="travel-card-flag-img"
                />
              ) : (
                <span key={c} className="travel-card-flag-badge" title={c}>{c.slice(0, 2).toUpperCase()}</span>
              )
            })}
            {travel.countries.length > 4 && (
              <span className="travel-card-flag-badge" title={travel.countries.slice(4).join(', ')}>
                +{travel.countries.length - 4}
              </span>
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
