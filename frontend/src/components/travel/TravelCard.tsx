import { lazy, Suspense } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { TravelSummary } from '../../types'
import { formatDateRange } from '../../utils/formatters'
import { getFlagEmoji } from '../../utils/countryFlags'
import { useAuthStore } from '../../stores/authStore'
import { TRANSPORT_CONFIG } from '../../config/constants'
import AppIcon, { type AppIconName } from '../icons/AppIcon'

const TravelMiniMap = lazy(() => import('./TravelMiniMap'))

const TRANSPORT_ICONS: Record<string, AppIconName> = {
  flight: 'plane', car: 'car', train: 'train', bus: 'bus', ferry: 'ferry',
  metro: 'metro', tram: 'tram', taxi: 'taxi', bicycle: 'bicycle', walk: 'walk',
  scooter: 'scooter', cable_car: 'cable-car', 'tuk-tuk': 'tuk-tuk', mixed: 'mixed',
  motorcycle: 'motorcycle', helicopter: 'helicopter', other: 'compass',
}

interface TravelCardProps {
  travel: TravelSummary
  expensePln?: number
}

function formatMoney(value?: number) {
  if (value == null || value <= 0) return '0 PLN'
  return `${Math.round(value).toLocaleString('pl-PL')} PLN`
}

function formatDistance(km?: number) {
  if (!km || km <= 0) return '—'
  return `${Math.round(km).toLocaleString('pl-PL')} km`
}

function formatTravelTime(minutes?: number) {
  if (!minutes || minutes <= 0) return '—'
  const hours = Math.floor(minutes / 60)
  const rest = Math.round(minutes % 60)
  if (hours >= 24) {
    const days = Math.floor(hours / 24)
    return `${days} d ${hours % 24} h`
  }
  return hours > 0 ? `${hours} h ${rest} min` : `${rest} min`
}

export default function TravelCard({ travel, expensePln }: TravelCardProps) {
  const navigate = useNavigate()
  const { isDemo } = useAuthStore()
  const dateRange = formatDateRange(travel.startDate, travel.endDate)
  const days = travel.durationDays ?? 0
  const arcs = travel.mapArcs ?? []
  const routes = arcs.map(arc => ({
    ...arc,
    gpsPoints: arc.gpsPoints && arc.gpsPoints.length > 1 ? arc.gpsPoints : undefined,
    color: TRANSPORT_CONFIG[arc.type ?? 'other']?.color ?? TRANSPORT_CONFIG.other.color,
  }))
  const hasMap = arcs.length > 0
  const transportIcon = TRANSPORT_ICONS[travel.mainTransportMode ?? 'other'] ?? 'route'
  const tags = (travel.tags ?? []).slice(0, 3)

  return (
    <Link to={`/travel/${travel.id}`} className="travel-card travel-card-v2">
      <div className="travel-card-map">
        {hasMap ? (
          <Suspense fallback={<div className="travel-card-map-fallback" />}>
            <TravelMiniMap routes={routes} />
          </Suspense>
        ) : (
          <div className="travel-card-map-fallback">
            <span className="travel-card-map-orbit" />
            <AppIcon name="map" size={46} />
          </div>
        )}

        {!isDemo && (
          <button
            className="travel-card-edit-btn"
            title="Edytuj podróż"
            aria-label={`Edytuj podróż ${travel.name}`}
            onClick={event => {
              event.preventDefault()
              event.stopPropagation()
              navigate(`/travel/${travel.id}/edit`)
            }}
          >
            <AppIcon name="edit" size={15} />
          </button>
        )}
      </div>

      <div className="travel-card-content">
        <div className="travel-card-heading">
          <div>
            <h3 className="travel-card-title">
              <span className="travel-card-transport-icon" title={travel.mainTransportMode ?? 'Trasa'}>
                <AppIcon name={transportIcon} size={17} />
              </span>
              {travel.name}
            </h3>
            <div className="travel-card-dates">
              <AppIcon name="calendar" size={14} />
              <span>{dateRange || 'Termin do ustalenia'}</span>
              <span className="travel-card-meta-dot" />
              <strong>{days} {days === 1 ? 'dzień' : 'dni'}</strong>
            </div>
          </div>
        </div>

        {tags.length > 0 && (
          <div className="travel-card-tags">
            {tags.map((tag, index) => <span key={tag} data-tone={index % 3}>{tag}</span>)}
          </div>
        )}

        <div className="travel-card-metrics">
          <div className="travel-card-metric">
            <AppIcon name="wallet" size={19} />
            <span><small>Łączne wydatki</small><strong>{formatMoney(expensePln)}</strong></span>
          </div>
          <div className="travel-card-metric">
            <AppIcon name="route" size={19} />
            <span><small>Pokonany dystans</small><strong>{formatDistance(travel.totalDistanceKm)}</strong></span>
          </div>
          <div className="travel-card-metric">
            <AppIcon name="bed" size={19} />
            <span><small>Noclegi</small><strong>{travel.accommodationCount ?? 0}</strong></span>
          </div>
          <div className="travel-card-metric">
            <AppIcon name={transportIcon} size={19} />
            <span><small>Środki transportu</small><strong>{travel.transportCount ?? 0}</strong></span>
          </div>
          <div className="travel-card-metric">
            <AppIcon name="clock" size={19} />
            <span><small>Czas w drodze</small><strong>{formatTravelTime(travel.travelTimeMinutes)}</strong></span>
          </div>
          <div className="travel-card-metric">
            <AppIcon name="map" size={19} />
            <span><small>Miasta na trasie</small><strong>{travel.citiesCount ?? 0}</strong></span>
          </div>
        </div>

        <div className="travel-card-footer">
          {travel.countries.length > 0 && (
            <div className="travel-card-flags" aria-label={`Kraje: ${travel.countries.join(', ')}`}>
              {travel.countries.slice(0, 5).map(country => {
                const flagClass = getFlagEmoji(country)
                return (
                  <span key={country} className="travel-card-flag-slot" title={country}>
                    {flagClass
                      ? <span className={`travel-card-flag-emoji ${flagClass}`} />
                      : <span className="travel-card-flag-badge">{country.slice(0, 2).toUpperCase()}</span>}
                  </span>
                )
              })}
              {travel.countries.length > 5 && <span className="travel-card-flag-more">+{travel.countries.length - 5}</span>}
            </div>
          )}
        </div>
      </div>
    </Link>
  )
}
