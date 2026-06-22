import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, MapPin, ZoomIn } from 'lucide-react'
import { clsx } from 'clsx'
import type { Photo } from '../../types'
import { imgUrl } from '../../utils/imageUrl'

interface Props {
  photos: Photo[]
  className?: string
  compact?: boolean
  initialCount?: number
  hasMore?: boolean
  isFetchingMore?: boolean
  onLoadMore?: () => void
  onOpenPhoto: (photoId: string, photoIds: string[]) => void
}

export default function PhotoMasonryGrid({
  photos,
  className,
  compact = false,
  initialCount,
  hasMore = false,
  isFetchingMore = false,
  onLoadMore,
  onOpenPhoto,
}: Props) {
  const [visibleCount, setVisibleCount] = useState(initialCount ?? photos.length)
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const photoIds = useMemo(() => photos.map(photo => photo.id), [photos])
  const visiblePhotos = photos.slice(0, Math.min(visibleCount, photos.length))
  const canRevealLocal = visibleCount < photos.length

  useEffect(() => {
    setVisibleCount(initialCount ?? photos.length)
  }, [initialCount, photos.length])

  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel) return

    const observer = new IntersectionObserver(entries => {
      if (!entries[0]?.isIntersecting) return
      if (canRevealLocal) {
        setVisibleCount(count => Math.min(count + 36, photos.length))
      } else if (hasMore && !isFetchingMore) {
        onLoadMore?.()
      }
    }, { rootMargin: '800px 0px' })

    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [canRevealLocal, hasMore, isFetchingMore, onLoadMore, photos.length])

  return (
    <>
      <div className={clsx('photo-masonry-grid', compact && 'photo-masonry-grid-compact', className)}>
        {visiblePhotos.map(photo => (
          <button
            key={photo.id}
            className="photo-masonry-item"
            type="button"
            onClick={() => onOpenPhoto(photo.id, photoIds)}
          >
            <img
              src={imgUrl(photo.thumbnailPath ?? photo.imagePath)}
              alt={photo.description || photo.filename}
              loading="lazy"
            />
            <span className="photo-masonry-shade" />
            <span className="photo-masonry-zoom"><ZoomIn size={18} /></span>
            {(photo.location || photo.description) && (
              <span className="photo-masonry-caption">
                {photo.location && <MapPin size={11} />}
                {photo.location || photo.description}
              </span>
            )}
          </button>
        ))}
      </div>

      {(canRevealLocal || hasMore || isFetchingMore) && (
        <div ref={sentinelRef} className="photo-masonry-sentinel">
          {isFetchingMore ? (
            <>
              <Camera size={16} />
              Ładowanie zdjęć...
            </>
          ) : null}
        </div>
      )}
    </>
  )
}
