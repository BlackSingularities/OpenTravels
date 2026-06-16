import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { useUIStore } from '../../stores/uiStore'
import ImageWithFallback from '../../components/ui/ImageWithFallback'
import EmptyState from '../../components/ui/EmptyState'
import { imgUrl } from '../../utils/imageUrl'
import { formatDate } from '../../utils/formatters'
import { Images, ZoomIn } from 'lucide-react'

interface Props { travelId: string }

export default function PhotosTab({ travelId }: Props) {
  const [activeDate, setActiveDate] = useState<string | null>(null)

  const { data: photos = [], isLoading } = useQuery({
    queryKey: queryKeys.travels.photos(travelId),
    queryFn: () => travelsApi.photos(travelId),
  })
  const openLightbox = useUIStore((s) => s.openLightbox)

  if (isLoading) return (
    <div className="travel-photos-grid">
      {Array.from({ length: 20 }).map((_, i) => (
        <div key={i} className="travel-photo-item" style={{ animation: 'pulse 2s infinite' }} />
      ))}
    </div>
  )

  if (!photos.length) return <EmptyState icon={Images} title="Brak zdjęć" description="Ta podróż nie ma jeszcze zdjęć" />

  // Group by date
  const byDate: Record<string, any[]> = {}
  for (const photo of photos) {
    const date = photo.date ?? ''
    if (!byDate[date]) byDate[date] = []
    byDate[date].push(photo)
  }

  const sortedDates = Object.keys(byDate)
    .filter(d => d)
    .sort((a, b) => a.localeCompare(b))

  const filtered: any[] = activeDate ? (byDate[activeDate] ?? []) : photos

  return (
    <div>
      {/* ── Date filter bar ── */}
      {sortedDates.length > 1 && (
        <div className="photos-date-filter">
          <button
            className={`date-filter-btn${activeDate === null ? ' active' : ''}`}
            onClick={() => setActiveDate(null)}
          >
            Wszystkie zdjęcia
            <span className="photo-count-badge">{photos.length}</span>
          </button>
          {sortedDates.map(date => (
            <button
              key={date}
              className={`date-filter-btn${activeDate === date ? ' active' : ''}`}
              onClick={() => setActiveDate(date)}
            >
              {formatDate(date, 'd MMM')}
              <span className="photo-count-badge">{byDate[date].length}</span>
            </button>
          ))}
        </div>
      )}

      {/* ── Photo grid ── */}
      <div className="travel-photos-grid">
        {filtered.map((photo: any) => (
          <button
            key={photo.id}
            className="travel-photo-item"
            onClick={() => openLightbox(photo.id)}
            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
          >
            <ImageWithFallback
              src={imgUrl(photo.thumbnailPath)}
              alt={photo.description || photo.filename}
            />
            <div className="travel-photo-hover">
              <ZoomIn size={22} />
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
