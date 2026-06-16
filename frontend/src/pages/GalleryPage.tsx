import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Images, ZoomIn, LayoutGrid, AlignJustify } from 'lucide-react'
import { photosApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { useUIStore } from '../stores/uiStore'
import ImageWithFallback from '../components/ui/ImageWithFallback'
import Pagination from '../components/ui/Pagination'
import EmptyState from '../components/ui/EmptyState'
import { imgUrl } from '../utils/imageUrl'
import { formatDate } from '../utils/formatters'

type Layout = 'grid' | 'compact' | 'list'

export default function GalleryPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [layout, setLayout] = useState<Layout>(() =>
    (localStorage.getItem('gallery-layout') as Layout) ?? 'grid'
  )
  const openLightbox = useUIStore((s) => s.openLightbox)

  const page   = Number(searchParams.get('page') ?? 1)
  const travelId = searchParams.get('travel') ?? undefined
  const tag    = searchParams.get('tag') ?? undefined
  const camera = searchParams.get('camera') ?? undefined
  const year   = searchParams.get('year') ? Number(searchParams.get('year')) : undefined
  const search = searchParams.get('search') ?? undefined

  const perPage = layout === 'list' ? 40 : layout === 'compact' ? 80 : 60

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.photos.all({ page, travelId, tag, camera, year, search, perPage }),
    queryFn: () => photosApi.list({ page, per_page: perPage, travel_id: travelId, tag, camera, year, search }),
  })

  const { data: meta } = useQuery({
    queryKey: queryKeys.photos.meta(),
    queryFn: photosApi.meta,
  })

  const setFilter = (key: string, value: string) => {
    setSearchParams(prev => {
      if (!value) prev.delete(key)
      else prev.set(key, value)
      prev.set('page', '1')
      return prev
    })
  }

  const setLayoutMode = (l: Layout) => {
    setLayout(l)
    localStorage.setItem('gallery-layout', l)
  }

  const photos = data?.items ?? []
  const total = data?.total ?? 0
  const totalPages = data?.totalPages ?? 1

  return (
    <div className="page-container">

      {/* ── Toolbar ── */}
      <div className="view-header" style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Images size={18} style={{ color: 'var(--accent-primary)' }} />
          <span style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text-primary)' }}>
            Galeria
          </span>
          {!isLoading && total > 0 && (
            <span className="filter-badge">{total} zdjęć</span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {/* Layout toggle */}
          <div className="layout-toggle-group">
            <button
              className={`layout-toggle-btn${layout === 'grid' ? ' active' : ''}`}
              onClick={() => setLayoutMode('grid')}
              title="Siatka"
            >
              <LayoutGrid size={15} />
            </button>
            <button
              className={`layout-toggle-btn${layout === 'compact' ? ' active' : ''}`}
              onClick={() => setLayoutMode('compact')}
              title="Kompaktowa"
            >
              <Images size={15} />
            </button>
            <button
              className={`layout-toggle-btn${layout === 'list' ? ' active' : ''}`}
              onClick={() => setLayoutMode('list')}
              title="Lista"
            >
              <AlignJustify size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* ── Filters ── */}
      <div className="dashboard-filters" style={{ marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <input
          type="text"
          value={search ?? ''}
          onChange={e => setFilter('search', e.target.value)}
          placeholder="Szukaj zdjęć..."
          className="filter-select"
        />
        <select value={camera ?? ''} onChange={e => setFilter('camera', e.target.value)} className="filter-select">
          <option value="">Wszystkie aparaty</option>
          {meta?.cameras?.map((c: string) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={year?.toString() ?? ''} onChange={e => setFilter('year', e.target.value)} className="filter-select">
          <option value="">Wszystkie lata</option>
          {meta?.years?.map((y: string) => <option key={y} value={y}>{y}</option>)}
        </select>
        {(search || camera || year) && (
          <button className="filter-clear-btn" onClick={() => {
            setFilter('search', ''); setFilter('camera', ''); setFilter('year', '')
          }}>✕ Wyczyść</button>
        )}
      </div>

      {/* ── Photo grid ── */}
      {isLoading ? (
        <div className={`gallery-grid-${layout}`}>
          {Array.from({ length: perPage }).map((_, i) => (
            <div key={i} className="gallery-photo-skeleton" />
          ))}
        </div>
      ) : photos.length === 0 ? (
        <EmptyState icon={Images} title="Brak zdjęć" description="Zmień kryteria filtrowania" />
      ) : layout === 'list' ? (
        <div className="gallery-list">
          {photos.map((photo: any) => (
            <button
              key={photo.id}
              className="gallery-list-item"
              onClick={() => openLightbox(photo.id)}
            >
              <div className="gallery-list-thumb">
                <ImageWithFallback src={imgUrl(photo.thumbnailPath)} alt={photo.description || photo.filename} />
              </div>
              <div className="gallery-list-info">
                <div className="gallery-list-name">{photo.description || photo.filename}</div>
                <div className="gallery-list-meta">
                  {photo.date && <span>{formatDate(photo.date)}</span>}
                  {photo.location && <span>{photo.location}</span>}
                  {photo.camera && <span>{photo.camera}</span>}
                </div>
              </div>
              <ZoomIn size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            </button>
          ))}
        </div>
      ) : (
        <div className={`gallery-grid-${layout}`}>
          {photos.map((photo: any) => (
            <button
              key={photo.id}
              className="gallery-photo-item"
              onClick={() => openLightbox(photo.id)}
            >
              <ImageWithFallback
                src={imgUrl(photo.thumbnailPath)}
                alt={photo.description || photo.filename}
              />
              {photo.location && (
                <div className="gallery-photo-overlay">
                  <span>{photo.location}</span>
                </div>
              )}
              <div className="gallery-photo-zoom">
                <ZoomIn size={18} />
              </div>
            </button>
          ))}
        </div>
      )}

      <Pagination
        page={page}
        totalPages={totalPages}
        onPageChange={p => setFilter('page', String(p))}
      />
    </div>
  )
}
