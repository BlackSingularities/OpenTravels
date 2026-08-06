import { useParams, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../api/travels'
import { queryKeys } from '../config/queryKeys'
import OverviewTab from './travel-detail/OverviewTab'
import TimelineTab from './travel-detail/TimelineTab'
import PhotosTab from './travel-detail/PhotosTab'
import TransportTab from './travel-detail/TransportTab'
import ExpensesTab from './travel-detail/ExpensesTab'
import MapTab from './travel-detail/MapTab'
import SummaryTab from './travel-detail/SummaryTab'

const TABS = [
  { id: 'overview', label: 'Przegląd' },
  { id: 'summary', label: 'Podsumowanie' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'photos', label: 'Zdjęcia' },
  { id: 'transport', label: 'Transport' },
  { id: 'expenses', label: 'Wydatki' },
  { id: 'map', label: 'Mapa' },
]

const VALID_TABS = new Set(TABS.map(t => t.id))

export default function TravelDetailPage() {
  const { travelId, tab } = useParams<{ travelId: string; tab?: string }>()
  const navigate = useNavigate()
  const activeTab = VALID_TABS.has(tab ?? '') ? tab! : 'overview'

  const setActiveTab = (id: string) => navigate(`/travel/${travelId}/${id}`, { replace: true })

  const { data: travel, isLoading } = useQuery({
    queryKey: queryKeys.travels.detail(travelId!),
    queryFn: () => travelsApi.get(travelId!),
    enabled: !!travelId,
  })

  if (isLoading) {
    return (
      <div className="travel-detail-view">
        <div className="travel-detail-tabs">
          <div style={{ height: 34, width: 520, maxWidth: '100%', background: 'var(--bg-tertiary)', borderRadius: 8, animation: 'pulse 2s infinite' }} />
        </div>
        <div className="tab-content-area">
          <div style={{ height: 32, width: 300, background: 'var(--bg-tertiary)', borderRadius: 8, animation: 'pulse 2s infinite' }} />
        </div>
      </div>
    )
  }

  if (!travel) return null

  return (
    <div className="travel-detail-view">
      <div className="travel-detail-tabs">
        <div className="travel-tabs">
          {TABS.map(tab => (
            <button
              key={tab.id}
              className={`tab-button${activeTab === tab.id ? ' active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
              type="button"
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="tab-content-area">
        {activeTab === 'overview' && <OverviewTab travel={travel} travelId={travelId!} onOpenPhotos={() => setActiveTab('photos')} />}
        {activeTab === 'summary' && <SummaryTab travel={travel} travelId={travelId!} />}
        {activeTab === 'timeline' && <TimelineTab travelId={travelId!} startDate={travel.startDate} endDate={travel.endDate} />}
        {activeTab === 'photos' && <PhotosTab travelId={travelId!} />}
        {activeTab === 'transport' && <TransportTab travelId={travelId!} />}
        {activeTab === 'expenses' && <ExpensesTab travelId={travelId!} />}
        {activeTab === 'map' && <MapTab travelId={travelId!} />}
      </div>
    </div>
  )
}
