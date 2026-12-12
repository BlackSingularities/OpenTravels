import { useQuery } from '@tanstack/react-query'
import { Images } from '../../components/icons/symbols'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { useUIStore } from '../../stores/uiStore'
import EmptyState from '../../components/ui/EmptyState'
import PhotoMasonryGrid from '../../components/ui/PhotoMasonryGrid'
import type { Photo } from '../../types'
import { byTakenTime } from '../../utils/photoOrder'
import { t } from '../../i18n'

interface Props { travelId: string; day?: string | null }

/** The day windows above pick the day, so the tab has no date chips of its own. */
export default function PhotosTab({ travelId, day = null }: Props) {
  const activeDate = day

  const { data: unsorted = [], isLoading } = useQuery<Photo[]>({
    queryKey: queryKeys.travels.photos(travelId),
    queryFn: () => travelsApi.photos(travelId),
  })
  const openLightbox = useUIStore((s) => s.openLightbox)
  // chronologically by the real moment of the shot (camera = Polish time, phone = local)
  const photos = [...unsorted].sort(byTakenTime)

  if (isLoading) return (
    <div className="photo-masonry-grid photo-masonry-loading">
      {Array.from({ length: 24 }).map((_, i) => (
        <div key={i} className="gallery-photo-skeleton" />
      ))}
    </div>
  )

  if (!photos.length) {
    return <EmptyState icon={Images} title={t('Brak zdjęć')} description={t('Ta podróż nie ma jeszcze zdjęć')} />
  }

  const byDate: Record<string, Photo[]> = {}
  for (const photo of photos) {
    // NAS frames carry their time inside `date` — group by the day only
    const date = (photo.date ?? '').slice(0, 10)
    if (!byDate[date]) byDate[date] = []
    byDate[date].push(photo)
  }

  const filtered = activeDate ? (byDate[activeDate] ?? []) : photos

  return (
    <div className="travel-photos-view">
      <PhotoMasonryGrid
        photos={filtered}
        initialCount={activeDate ? undefined : 48}
        compact
        onOpenPhoto={openLightbox}
      />
    </div>
  )
}
