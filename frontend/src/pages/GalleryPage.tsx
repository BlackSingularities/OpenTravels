import { useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Images, LayoutGrid, Rows3 } from 'lucide-react'
import { photosApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { useUIStore } from '../stores/uiStore'
import EmptyState from '../components/ui/EmptyState'
import PhotoMasonryGrid from '../components/ui/PhotoMasonryGrid'
import type { PaginatedResponse, Photo } from '../types'

type Layout = 'grid' | 'compact'

export default function GalleryPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [layout, setLayout] = useState<Layout>(() => {
    const saved = localStorage.getItem('gallery-layout')
    return saved === 'compact' ? 'compact' : 'grid'
  })
  const openLightbox = useUIStore((s) => s.openLightbox)

  const travelId = searchParams.get('travel') ?? undefined
  const tag = searchParams.get('tag') ?? undefined
  const camera = searchParams.get('camera') ?? undefined
  const year = searchParams.get('year') ? Number(searchParams.get('year')) : undefined
  const search = searchParams.get('search') ?? undefined
  const perPage = layout === 'compact' ? 72 : 48

  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<PaginatedResponse<Photo>>({
    queryKey: queryKeys.photos.all({ travelId, tag, camera, year, search, perPage }),
    queryFn: ({ pageParam }) => photosApi.list({
      page: pageParam,
      per_page: perPage,
      travel_id: travelId,
      tag,
      camera,
      year,
      search,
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

  const setLayoutMode = (nextLayout: Layout) => {
    setLayout(nextLayout)
    localStorage.setItem('gallery-layout', nextLayout)
  }

  const photos = data?.pages.flatMap(page => page.items) ?? []
  const total = data?.pages[0]?.total ?? 0

  return (
    <div className="page-container gallery-page-container">
      <div className="view-header gallery-view-header">
        <div className="gallery-title">
          <Images size={18} />
          <span>Galeria</span>
          {!isLoading && total > 0 && <span className="filter-badge">{total} zdjęć</span>}
        </div>
        <div className="layout-toggle-group">
          <button
            className={`layout-toggle-btn${layout === 'grid' ? ' active' : ''}`}
            onClick={() => setLayoutMode('grid')}
            title="Większe miniatury"
            type="button"
          >
            <LayoutGrid size={15} />
          </button>
          <button
            className={`layout-toggle-btn${layout === 'compact' ? ' active' : ''}`}
            onClick={() => setLayoutMode('compact')}
            title="Gęstsza siatka"
            type="button"
          >
            <Rows3 size={15} />
          </button>
        </div>
      </div>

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
        {(search || camera || year || tag) && (
          <button className="filter-clear-btn" onClick={() => {
            setFilter('search', '')
            setFilter('camera', '')
            setFilter('year', '')
            setFilter('tag', '')
          }} type="button">Wyczyść</button>
        )}
      </div>

      {isLoading ? (
        <div className="photo-masonry-grid photo-masonry-loading">
          {Array.from({ length: perPage }).map((_, i) => (
            <div key={i} className="gallery-photo-skeleton" />
          ))}
        </div>
      ) : photos.length === 0 ? (
        <EmptyState icon={Images} title="Brak zdjęć" description="Zmień kryteria filtrowania" />
      ) : (
        <PhotoMasonryGrid
          photos={photos}
          compact={layout === 'compact'}
          hasMore={hasNextPage}
          isFetchingMore={isFetchingNextPage}
          onLoadMore={() => fetchNextPage()}
          onOpenPhoto={openLightbox}
        />
      )}
    </div>
  )
}
