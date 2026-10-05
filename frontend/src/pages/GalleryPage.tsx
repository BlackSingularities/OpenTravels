import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { useTopBarSlot } from '../hooks/useTopBarSlot'
import { Images, Camera, MapPin, Calendar, Play } from 'lucide-react'
import { photosApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { useUIStore } from '../stores/uiStore'
import { imgUrl } from '../utils/imageUrl'
import EmptyState from '../components/ui/EmptyState'
import PhotoMasonryGrid from '../components/ui/PhotoMasonryGrid'
import type { PaginatedResponse, Photo } from '../types'

export default function GalleryPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { openLightbox, galleryLayout: layout } = useUIStore()
  const slot = useTopBarSlot()

  const travelId = searchParams.get('travel') ?? undefined
  const tag = searchParams.get('tag') ?? undefined
  const camera = searchParams.get('camera') ?? undefined
  const year = searchParams.get('year') ? Number(searchParams.get('year')) : undefined
  const search = searchParams.get('search') ?? undefined
  const mediaType = searchParams.get('type') ?? undefined
  const perPage = layout === 'list' ? 50 : 72

  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useInfiniteQuery<PaginatedResponse<Photo>>({
      queryKey: queryKeys.photos.all({ travelId, tag, camera, year, search, mediaType, perPage }),
      queryFn: ({ pageParam }) => photosApi.list({
        page: pageParam, per_page: perPage,
        travel_id: travelId, tag, camera, year, search, type: mediaType,
      }),
      initialPageParam: 1,
      getNextPageParam: (lastPage) =>
        lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
    })

  const { data: meta } = useQuery({
    queryKey: queryKeys.photos.meta(),
    queryFn: photosApi.meta,
  })

  const setFilter = (key: string, value: string) => {
    setSearchParams(prev => {
      if (!value) prev.delete(key)
      else prev.set(key, value)
      return prev
    })
  }

  const photos = data?.pages.flatMap(page => page.items) ?? []

  const filters = (
      <div className="dashboard-filters gallery-filter-bar">
        <input
          type="text"
          value={search ?? ''}
          onChange={e => setFilter('search', e.target.value)}
          placeholder="Szukaj zdjęć..."
          className="filter-select gallery-search"
        />
        <select value={camera ?? ''} onChange={e => setFilter('camera', e.target.value)} className="filter-select">
          <option value="">Wszystkie aparaty</option>
          {meta?.cameras?.map((c: string) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={year?.toString() ?? ''} onChange={e => setFilter('year', e.target.value)} className="filter-select">
          <option value="">Wszystkie lata</option>
          {meta?.years?.map((y: string) => <option key={y} value={y}>{y}</option>)}
        </select>
        {meta?.tags?.length > 0 && (
          <select value={tag ?? ''} onChange={e => setFilter('tag', e.target.value)} className="filter-select">
            <option value="">Wszystkie tagi</option>
            {meta.tags.map((t: string) => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <select value={mediaType ?? ''} onChange={e => setFilter('type', e.target.value)} className="filter-select">
          <option value="">Zdjęcia i wideo</option>
          <option value="photo">Tylko zdjęcia</option>
          <option value="video">Tylko wideo</option>
        </select>
        {(search || camera || year || tag || mediaType) && (
          <button className="filter-clear-btn" onClick={() => {
            setFilter('search', ''); setFilter('camera', '')
            setFilter('year', ''); setFilter('tag', ''); setFilter('type', '')
          }} type="button">Wyczyść</button>
        )}
      </div>
  )

  return (
    <div className="page-container gallery-page-container">
      {/* wide screens: filters sit in the app top bar */}
      {slot ? createPortal(filters, slot) : filters}

      {isLoading ? (
        <div className="photo-masonry-grid photo-masonry-loading">
          {Array.from({ length: 24 }).map((_, i) => (
            <div key={i} className="gallery-photo-skeleton" />
          ))}
        </div>
      ) : photos.length === 0 ? (
        <EmptyState icon={Images} title="Brak zdjęć" description="Zmień kryteria filtrowania" />
      ) : layout === 'list' ? (
        <PhotoListView
          photos={photos}
          hasMore={!!hasNextPage}
          isFetchingMore={isFetchingNextPage}
          onLoadMore={() => fetchNextPage()}
          onOpen={openLightbox}
        />
      ) : (
        <PhotoMasonryGrid
          photos={photos}
          compact={true}
          hasMore={hasNextPage}
          isFetchingMore={isFetchingNextPage}
          onLoadMore={() => fetchNextPage()}
          onOpenPhoto={openLightbox}
        />
      )}
    </div>
  )
}

function PhotoListView({ photos, hasMore, isFetchingMore, onLoadMore, onOpen }: {
  photos: Photo[]
  hasMore: boolean
  isFetchingMore: boolean
  onLoadMore: () => void
  onOpen: (id: string, ids: string[]) => void
}) {
  const ids = photos.map(p => p.id)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {photos.map((photo) => (
        <button
          key={photo.id}
          onClick={() => onOpen(photo.id, ids)}
          style={{
            display: 'flex', alignItems: 'center', gap: '0.75rem',
            padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-lg)',
            border: 'none', background: 'transparent', cursor: 'pointer',
            textAlign: 'left', width: '100%', transition: 'background 0.12s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = 'var(--glass-bg-light)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <div style={{ position: 'relative', flexShrink: 0 }}>
            {photo.mediaType === 'video' ? (
              <video
                src={imgUrl(photo.thumbnailPath || photo.imagePath)}
                muted playsInline preload="metadata"
                style={{
                  width: 56, height: 56, objectFit: 'cover',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-secondary)',
                }}
              />
            ) : (
              <img
                src={imgUrl(photo.thumbnailPath || photo.imagePath)}
                alt={photo.filename}
                style={{
                  width: 56, height: 56, objectFit: 'cover',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-secondary)',
                }}
                loading="lazy"
              />
            )}
            {photo.mediaType === 'video' && (
              <span style={{
                position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'white', textShadow: '0 1px 6px rgba(0,0,0,0.6)', pointerEvents: 'none',
              }}>
                <Play size={16} fill="white" />
              </span>
            )}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{
              fontSize: '0.875rem', fontWeight: 500, color: 'var(--text-primary)',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {photo.description || photo.filename}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: 3 }}>
              {photo.date && (
                <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                  <Calendar size={11} /> {(photo.date as string).slice(0, 10).split('-').reverse().join('-')}
                </span>
              )}
              {photo.location && (
                <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                  <MapPin size={11} /> {photo.location}
                </span>
              )}
              {photo.camera && (
                <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                  <Camera size={11} /> {photo.camera}
                </span>
              )}
            </div>
          </div>
          {photo.tags && photo.tags.length > 0 && (
            <div style={{ display: 'flex', gap: 4, flexShrink: 0, flexWrap: 'wrap', maxWidth: 160, justifyContent: 'flex-end' }}>
              {photo.tags.slice(0, 3).map(tag => (
                <span key={tag} style={{
                  fontSize: '0.65rem', padding: '2px 6px', borderRadius: 99,
                  background: 'var(--glass-bg-light)', color: 'var(--text-secondary)',
                }}>
                  {tag}
                </span>
              ))}
            </div>
          )}
        </button>
      ))}

      {hasMore && (
        <div style={{ textAlign: 'center', padding: '1rem' }}>
          <button
            onClick={onLoadMore}
            disabled={isFetchingMore}
            className="btn"
            style={{ minWidth: 160 }}
          >
            {isFetchingMore ? 'Ładowanie…' : 'Załaduj więcej'}
          </button>
        </div>
      )}
    </div>
  )
}
