import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Images } from 'lucide-react'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { useUIStore } from '../../stores/uiStore'
import EmptyState from '../../components/ui/EmptyState'
import PhotoMasonryGrid from '../../components/ui/PhotoMasonryGrid'
import { formatDate } from '../../utils/formatters'
import type { Photo } from '../../types'

interface Props { travelId: string }

export default function PhotosTab({ travelId }: Props) {
  const [activeDate, setActiveDate] = useState<string | null>(null)

  const { data: photos = [], isLoading } = useQuery<Photo[]>({
    queryKey: queryKeys.travels.photos(travelId),
    queryFn: () => travelsApi.photos(travelId),
  })
  const openLightbox = useUIStore((s) => s.openLightbox)

  if (isLoading) return (
    <div className="photo-masonry-grid photo-masonry-loading">
      {Array.from({ length: 24 }).map((_, i) => (
        <div key={i} className="gallery-photo-skeleton" />
      ))}
    </div>
  )

  if (!photos.length) {
    return <EmptyState icon={Images} title="Brak zdjęć" description="Ta podróż nie ma jeszcze zdjęć" />
  }

  const byDate: Record<string, Photo[]> = {}
  for (const photo of photos) {
    const date = photo.date ?? ''
    if (!byDate[date]) byDate[date] = []
    byDate[date].push(photo)
  }

  const sortedDates = Object.keys(byDate)
    .filter(d => d)
    .sort((a, b) => a.localeCompare(b))

  const filtered = activeDate ? (byDate[activeDate] ?? []) : photos

  return (
    <div className="travel-photos-view">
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

      <PhotoMasonryGrid
        photos={filtered}
        initialCount={48}
        compact
        onOpenPhoto={openLightbox}
      />
    </div>
  )
}
