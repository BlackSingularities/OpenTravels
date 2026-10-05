import { lazy, Suspense } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { TravelSummary } from '../../types'
import { formatDate } from '../../utils/formatters'
import { useAuthStore } from '../../stores/authStore'
import { TRANSPORT_CONFIG } from '../../config/constants'
import CountryFlag from '../ui/CountryFlag'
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
  /** Chronological number of the travel (oldest = 1). */
  plate?: number
}

const nf = new Intl.NumberFormat('pl-PL')

function formatTravelTime(minutes?: number) {
  if (!minutes || minutes <= 0) return '—'
  const hours = Math.floor(minutes / 60)
  const rest = Math.round(minutes % 60)
  if (hours >= 24) return `${Math.floor(hours / 24)} d ${hours % 24} h`
  return hours > 0 ? `${hours} h ${rest} min` : `${rest} min`
}

export default function TravelCard({ travel, expensePln, plate }: TravelCardProps) {
  const navigate = useNavigate()
  const { isDemo } = useAuthStore()
  const days = travel.durationDays ?? 0
  const arcs = travel.mapArcs ?? []
  const routes = arcs.map(arc => ({
    ...arc,
    gpsPoints: arc.gpsPoints && arc.gpsPoints.length > 1 ? arc.gpsPoints : undefined,
    color: TRANSPORT_CONFIG[arc.type ?? 'other']?.color ?? TRANSPORT_CONFIG.other.color,
  }))
  const mode = travel.mainTransportMode ?? 'other'
  const transportIcon = TRANSPORT_ICONS[mode] ?? 'route'
  const tags = (travel.tags ?? []).slice(0, 3)
  const perDay = expensePln && days ? expensePln / days : undefined

  const action = (to: string) => (event: React.MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    navigate(to)
  }

  return (
    <Link to={`/travel/${travel.id}`} className="travel-card travel-card-v2">
      <div className="travel-card-map">
        {arcs.length > 0 ? (
          <Suspense fallback={<div className="travel-card-map-fallback" />}>
            <TravelMiniMap routes={routes} />
          </Suspense>
        ) : (
          <div className="travel-card-map-fallback">
            <AppIcon name="map" size={34} />
            <span>Brak trasy na mapie</span>
          </div>
        )}

        <div className="travel-card-map-top">
          {plate != null && <span className="travel-card-plate num">Nr {plate}</span>}
          {travel.countries.length > 0 && (
            <span className="travel-card-flags" aria-label={`Kraje: ${travel.countries.join(', ')}`}>
              {travel.countries.slice(0, 4).map(country => <CountryFlag key={country} country={country} />)}
              {travel.countries.length > 4 && <span className="travel-card-flag-more">+{travel.countries.length - 4}</span>}
            </span>
          )}
        </div>

        <div className="travel-card-actions">
          <button type="button" className="travel-card-action" title="Dzień po dniu" aria-label={`Oś dzień po dniu: ${travel.name}`} onClick={action(`/journey/${travel.id}`)}>
            <AppIcon name="route" size={15} />
          </button>
          {!isDemo && (
            <button type="button" className="travel-card-action" title="Edytuj podróż" aria-label={`Edytuj podróż ${travel.name}`} onClick={action(`/travel/${travel.id}/edit`)}>
              <AppIcon name="edit" size={15} />
            </button>
          )}
        </div>
      </div>

      <div className="travel-card-content">
        <div className="travel-card-heading">
          <h3 className="travel-card-title">{travel.name}</h3>
          <p className="travel-card-dates">
            <span className="num">{formatDate(travel.startDate, 'd MMM')} – {formatDate(travel.endDate, 'd MMM yyyy')}</span>
            <span className="travel-card-days num">{days} {days === 1 ? 'dzień' : 'dni'}</span>
          </p>
        </div>

        <dl className="travel-card-metrics">
          <div className="travel-card-metric is-wide">
            <dt>Wydatki</dt>
            <dd className="num">{expensePln ? `${nf.format(Math.round(expensePln))} zł` : '—'}</dd>
            {perDay && <span className="travel-card-sub num">{nf.format(Math.round(perDay))} zł / dzień</span>}
          </div>
          <div className="travel-card-metric is-wide">
            <dt>Dystans</dt>
            <dd className="num">{travel.totalDistanceKm ? `${nf.format(Math.round(travel.totalDistanceKm))} km` : '—'}</dd>
            <span className="travel-card-sub"><AppIcon name={transportIcon} size={13} /> {TRANSPORT_CONFIG[mode]?.label ?? 'Trasa'}</span>
          </div>
          <div className="travel-card-metric">
            <dt>Miasta</dt>
            <dd className="num">{travel.citiesCount ?? 0}</dd>
          </div>
          <div className="travel-card-metric">
            <dt>Noclegi</dt>
            <dd className="num">{travel.accommodationCount ?? 0}</dd>
          </div>
          <div className="travel-card-metric">
            <dt>Przejazdy</dt>
            <dd className="num">{travel.transportCount ?? 0}</dd>
          </div>
          <div className="travel-card-metric">
            <dt>W drodze</dt>
            <dd className="num">{formatTravelTime(travel.travelTimeMinutes)}</dd>
          </div>
        </dl>

        {tags.length > 0 && (
          <div className="travel-card-tags">
            {tags.map(tag => <span key={tag}>{tag}</span>)}
          </div>
        )}
      </div>
    </Link>
  )
}
