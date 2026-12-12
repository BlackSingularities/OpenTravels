import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, HardDrive, MapPin, Play, ZoomIn } from '../icons/symbols'
import { clsx } from 'clsx'
import type { Photo } from '../../types'
import { imgUrl } from '../../utils/imageUrl'
import QueuedImage from './QueuedImage'
import { knownAspect, masonryColumns } from '../../utils/photoAspect'
import { t } from '../../i18n'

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
  const [columnCount, setColumnCount] = useState(4)
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const photoIds = useMemo(() => photos.map(photo => photo.id), [photos])
  const visiblePhotos = photos.slice(0, Math.min(visibleCount, photos.length))
  const canRevealLocal = visibleCount < photos.length
  // shortest-column fill by real proportions, so the uneven grid stays level
  const columns = useMemo(() => masonryColumns(visiblePhotos, columnCount), [columnCount, visiblePhotos])

  useEffect(() => {
    setVisibleCount(initialCount ?? photos.length)
  }, [initialCount, photos.length])

  useEffect(() => {
    const updateColumnCount = () => {
      const width = window.innerWidth
      if (width <= 460) setColumnCount(1)
      else if (width <= 760) setColumnCount(2)
      else if (width <= 1100) setColumnCount(compact ? 4 : 3)
      else if (width <= 1600) setColumnCount(compact ? 5 : 4)
      else setColumnCount(compact ? 7 : 6)
    }

    updateColumnCount()
    window.addEventListener('resize', updateColumnCount)
    return () => window.removeEventListener('resize', updateColumnCount)
  }, [compact])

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
        {columns.map((column, columnIndex) => (
          <div key={columnIndex} className="photo-masonry-column">
            {column.map(photo => (
              <button
                key={photo.id}
                id={`rec-${photo.id}`}
                className="photo-masonry-item"
                type="button"
                // the tile has its final height before the image arrives, so
                // lazy loading only fetches what is actually on screen
                style={knownAspect(photo) ? { aspectRatio: String(knownAspect(photo)) } : undefined}
                onClick={() => onOpenPhoto(photo.id, photoIds)}
              >
                {photo.mediaType === 'video' ? (
                  <video src={imgUrl(photo.thumbnailPath ?? photo.imagePath)} muted playsInline
                    preload={photo.source === 'library' ? 'none' : 'metadata'} />
                ) : (
                  <QueuedImage
                    src={imgUrl(photo.thumbnailPath ?? photo.imagePath)}
                    alt={photo.description || photo.filename}
                    decoding="async"
                  />
                )}
                <span className="photo-masonry-shade" />
                <span className="photo-masonry-zoom">{photo.mediaType === 'video' ? <Play size={18} /> : <ZoomIn size={18} />}</span>
                {photo.mediaType === 'video' && <span className="photo-masonry-video-badge"><Play size={11} /></span>}
                {photo.source === 'library' && (
                  /* a frame that lives on the NAS — the app only links to it */
                  <span className="photo-masonry-source" title={t('Z biblioteki na NAS-ie')}><HardDrive size={11} /></span>
                )}
                {(photo.location || photo.description) && (
                  <span className="photo-masonry-caption">
                    {photo.location && <MapPin size={11} />}
                    {photo.location || photo.description}
                  </span>
                )}
              </button>
            ))}
          </div>
        ))}
      </div>

      {(canRevealLocal || hasMore || isFetchingMore) && (
        <div ref={sentinelRef} className="photo-masonry-sentinel">
          {isFetchingMore ? (
            <>
              <Camera size={16} />
              {t('Ładowanie zdjęć...')}
            </>
          ) : null}
        </div>
      )}
    </>
  )
}
