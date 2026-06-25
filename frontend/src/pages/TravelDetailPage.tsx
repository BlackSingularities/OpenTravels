import { useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../api/travels'
import { queryKeys } from '../config/queryKeys'
import {
  ArrowLeft, ChevronLeft, ChevronRight, ChevronDown, ChevronUp,
  Calendar, Clock, MapPin, Globe, Hotel, Plane, Camera,
  TrendingUp, Gift, Building2, Share2
} from 'lucide-react'
import ImageWithFallback from '../components/ui/ImageWithFallback'
import { imgUrl } from '../utils/imageUrl'
import { formatDateRange, pluralize, formatCurrency, formatDistance } from '../utils/formatters'
import OverviewTab from './travel-detail/OverviewTab'
import TimelineTab from './travel-detail/TimelineTab'
import PhotosTab from './travel-detail/PhotosTab'
import TransportTab from './travel-detail/TransportTab'
import ExpensesTab from './travel-detail/ExpensesTab'
import SouvenirsTab from './travel-detail/SouvenirsTab'
import MapTab from './travel-detail/MapTab'
import ShareModal from '../components/travel/ShareModal'

const TABS = [
  { id: 'overview',   label: 'Przegląd' },
  { id: 'timeline',   label: 'Timeline' },
  { id: 'photos',     label: 'Zdjęcia' },
  { id: 'transport',  label: 'Transport' },
  { id: 'expenses',   label: 'Wydatki' },
  { id: 'souvenirs',  label: 'Pamiątki' },
  { id: 'map',        label: 'Mapa' },
]

export default function TravelDetailPage() {
  const { travelId } = useParams<{ travelId: string }>()
  const [activeTab, setActiveTab] = useState('overview')
  const [heroCollapsed, setHeroCollapsed] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)

  const { data: travel, isLoading } = useQuery({
    queryKey: queryKeys.travels.detail(travelId!),
    queryFn: () => travelsApi.get(travelId!),
    enabled: !!travelId,
  })

  const { data: allTravels = [] } = useQuery({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })

  // Pre-fetch for hero stat badges (cached and reused by child tabs)
  const { data: heroPhotos = [] } = useQuery({
    queryKey: queryKeys.travels.photos(travelId!),
    queryFn: () => travelsApi.photos(travelId!),
    enabled: !!travelId,
  })
  const { data: heroExpenses = [] } = useQuery({
    queryKey: queryKeys.travels.expenses(travelId!),
    queryFn: () => travelsApi.expenses(travelId!),
    enabled: !!travelId,
  })
  const { data: heroTransport } = useQuery({
    queryKey: queryKeys.travels.transport(travelId!),
    queryFn: () => travelsApi.transport(travelId!),
    enabled: !!travelId,
  })
  const { data: heroSouvenirs = [] } = useQuery({
    queryKey: queryKeys.travels.souvenirs(travelId!),
    queryFn: () => travelsApi.souvenirs(travelId!),
    enabled: !!travelId,
  })
  const { data: heroTimeline = [] } = useQuery({
    queryKey: queryKeys.travels.timeline(travelId!),
    queryFn: () => travelsApi.timeline(travelId!),
    enabled: !!travelId,
  })

  const currentIndex = allTravels.findIndex((t: any) => t.id === travelId)
  const prevTravel = currentIndex < allTravels.length - 1 ? allTravels[currentIndex + 1] : null
  const nextTravel = currentIndex > 0 ? allTravels[currentIndex - 1] : null

  const durationDays = (travel?.endDate && travel?.startDate)
    ? Math.max(0, Math.floor((new Date(travel.endDate).getTime() - new Date(travel.startDate).getTime()) / 86400000) + 1)
    : 0

  // Hero stat data
  const flightsCount   = heroTransport?.flights?.length ?? 0
  const carTripsCount  = heroTransport?.carTrips?.length ?? 0
  const activitiesCount = (heroTimeline as any[]).filter((e: any) => e.type === 'activity').length
  const totalExpPln    = (heroExpenses as any[]).reduce((s: number, e: any) => s + (e.amountPln ?? 0), 0)
  const totalTransportKm  = [
    ...(heroTransport?.flights ?? []),
    ...(heroTransport?.carTrips ?? []),
    ...(heroTransport?.other ?? []),
  ].reduce((s: number, item: any) => s + (item.distance ?? 0), 0)
  const otherTransportCounts = (heroTransport?.other ?? []).reduce((acc: Record<string, number>, item: any) => {
    const type = item.type || 'inne'
    acc[type] = (acc[type] ?? 0) + 1
    return acc
  }, {})
  const transportIcon = (type: string) => ({
    pociąg: '🚆',
    autobus: '🚌',
    prom: '⛴️',
    metro: '🚇',
    tramwaj: '🚊',
    taksówka: '🚕',
    inne: '🧭',
  }[type] ?? '🧭')

  if (isLoading) {
    return (
      <div className="travel-detail-view">
        <div style={{ height: '55vh', background: 'var(--bg-tertiary)', animation: 'pulse 2s infinite' }} />
        <div style={{ padding: '1.5rem' }}>
          <div style={{ height: 32, width: 300, background: 'var(--bg-tertiary)', borderRadius: 8, animation: 'pulse 2s infinite' }} />
        </div>
      </div>
    )
  }

  if (!travel) return null

  return (
    <div className="travel-detail-view">
      {/* ── HERO ── */}
      <div className={`travel-hero${heroCollapsed ? ' hero-collapsed' : ''}`}>
        <ImageWithFallback
          src={imgUrl(travel.coverImage)}
          alt={travel.name}
          className="travel-hero-image"
        />

        {/* Nav buttons top */}
        <div className="travel-nav-buttons">
          <div className="travel-nav-left">
            <Link to="/" className="travel-back-button" title="Wszystkie podróże">
              <ArrowLeft size={20} />
            </Link>
          </div>
          <div className="travel-nav-right">
            <button
              className="hero-collapse-btn"
              onClick={() => setShareOpen(true)}
              title="Udostępnij podróż"
            >
              <Share2 size={16} />
            </button>
            <button
              className="hero-collapse-btn"
              onClick={() => setHeroCollapsed(c => !c)}
              title={heroCollapsed ? 'Rozwiń zdjęcie' : 'Zwiń zdjęcie'}
            >
              {heroCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
            </button>
            {nextTravel && (
              <Link
                to={`/travel/${nextTravel.id}`}
                onClick={() => setActiveTab('overview')}
                className="travel-next-button"
              >
                <ChevronLeft size={15} />
                <span className="travel-nav-label">Nowsza</span>
              </Link>
            )}
            {prevTravel && (
              <Link
                to={`/travel/${prevTravel.id}`}
                onClick={() => setActiveTab('overview')}
                className="travel-prev-button"
              >
                <span className="travel-nav-label">Starsza</span>
                <ChevronRight size={15} />
              </Link>
            )}
          </div>
        </div>

        {/* Overlay: meta + stat badges + tabs */}
        <div className="travel-hero-overlay">
          <div className="travel-hero-meta">
            <span className="travel-hero-meta-item">
              <Calendar size={14} />
              {formatDateRange(travel.startDate, travel.endDate)}
            </span>
            {durationDays > 0 && (
              <span className="travel-hero-meta-item">
                <Clock size={14} />
                {pluralize(durationDays, 'dzień', 'dni', 'dni')}
              </span>
            )}
            {travel.countries?.length > 0 && (
              <span className="travel-hero-meta-item">
                <MapPin size={14} />
                {travel.countries.join(' · ')}
              </span>
            )}
            {travel.participants?.length > 0 && (
              <span className="travel-hero-meta-item">
                👥 {travel.participants.join(', ')}
              </span>
            )}
          </div>

          {/* ── Compact stat badges ── */}
          <div className="hero-stats-compact">
            {durationDays > 0 && (
              <span className="hero-stat-compact" title={`${durationDays} dni`}>
                <Calendar size={12} />
                {pluralize(durationDays, 'dzień', 'dni', 'dni')}
              </span>
            )}
            {travel.countries?.length > 0 && (
              <span className="hero-stat-compact" title={travel.countries.join(', ')}>
                <Globe size={12} />
                {travel.countries.length}
              </span>
            )}
            {travel.odwiedzone_miasta?.length > 0 && (
              <span className="hero-stat-compact" title="Odwiedzone miasta">
                <Building2 size={12} />
                {travel.odwiedzone_miasta.length}
              </span>
            )}
            {flightsCount > 0 && (
              <span className="hero-stat-compact" title={`${flightsCount} lotów`}>
                <Plane size={12} />
                {flightsCount}
              </span>
            )}
            {carTripsCount > 0 && (
              <span className="hero-stat-compact" title={`${carTripsCount} przejazdów samochodem`}>
                <span className="hero-stat-emoji">🚗</span>
                {carTripsCount}
              </span>
            )}
            {Object.entries(otherTransportCounts).map(([type, count]) => (
              <span key={type} className="hero-stat-compact" title={`${type}: ${Number(count)}`}>
                <span className="hero-stat-emoji">{transportIcon(type)}</span>
                {Number(count)}
              </span>
            ))}
            {totalTransportKm > 0 && (
              <span className="hero-stat-compact" title="Łączny dystans transportu">
                <MapPin size={12} />
                {formatDistance(totalTransportKm)}
              </span>
            )}
            {travel.accommodation?.length > 0 && (
              <span className="hero-stat-compact" title="Noclegi">
                <Hotel size={12} />
                {travel.accommodation.length}
              </span>
            )}
            {(heroPhotos as any[]).length > 0 && (
              <span className="hero-stat-compact" title="Zdjęcia">
                <Camera size={12} />
                {(heroPhotos as any[]).length}
              </span>
            )}
            {activitiesCount > 0 && (
              <span className="hero-stat-compact" title="Aktywności">
                <MapPin size={12} />
                {activitiesCount}
              </span>
            )}
            {(heroSouvenirs as any[]).length > 0 && (
              <span className="hero-stat-compact" title="Pamiątki">
                <Gift size={12} />
                {(heroSouvenirs as any[]).length}
              </span>
            )}
            {totalExpPln > 0 && (
              <span className="hero-stat-compact" title="Wydatki">
                <TrendingUp size={12} />
                {formatCurrency(totalExpPln)}
              </span>
            )}
          </div>

          {/* Tabs */}
          <div className="travel-tabs">
            {TABS.map(tab => (
              <button
                key={tab.id}
                className={`tab-button${activeTab === tab.id ? ' active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── TAB CONTENT ── */}
      <div className="tab-content-area">
        {activeTab === 'overview'   && <OverviewTab travel={travel} travelId={travelId!} onOpenPhotos={() => setActiveTab('photos')} />}
        {activeTab === 'timeline'   && <TimelineTab travelId={travelId!} />}
        {activeTab === 'photos'     && <PhotosTab travelId={travelId!} />}
        {activeTab === 'transport'  && <TransportTab travelId={travelId!} />}
        {activeTab === 'expenses'   && <ExpensesTab travelId={travelId!} />}
        {activeTab === 'souvenirs'  && <SouvenirsTab travelId={travelId!} />}
        {activeTab === 'map'        && <MapTab travelId={travelId!} />}
      </div>

      {shareOpen && (
        <ShareModal
          travelId={travelId!}
          travelName={travel.name}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  )
}
