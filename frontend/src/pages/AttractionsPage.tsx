import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Link } from 'react-router-dom'
import { Star, MapPin, CreditCard, X, Calendar } from 'lucide-react'
import { placesApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { formatCurrency, formatDate } from '../utils/formatters'
import { ATTRACTION_SUBCATEGORY_LABELS } from '../config/constants'
import EmptyState from '../components/ui/EmptyState'
import Pagination from '../components/ui/Pagination'

const CATEGORY_ICONS: Record<string, string> = {
  atrakcje: '🏛️',
  jedzenie: '🍽️',
  zakupy: '🛍️',
  natura: '🌿',
  nocleg: '🏨',
  rozrywka: '🎭',
  sport: '⚽',
  inne: '📍',
}

function AttractionModal({ place, onClose }: { place: any; onClose: () => void }) {
  const icon = CATEGORY_ICONS[place.category] ?? '📍'
  const categoryLabel = place.category ? place.category.charAt(0).toUpperCase() + place.category.slice(1) : ''
  const subcategoryLabel = place.subcategory ? (ATTRACTION_SUBCATEGORY_LABELS[place.subcategory] ?? place.subcategory) : ''

  return (
    <div className="detail-modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="detail-modal">
        <div className="detail-modal-header" style={{ background: 'linear-gradient(135deg, #f59e0b, #d97706)' }}>
          <div className="detail-modal-header-icon" style={{ fontSize: '1.5rem', lineHeight: 1 }}>
            {icon}
          </div>
          <div className="detail-modal-header-info">
            <div className="detail-modal-type">{categoryLabel}{subcategoryLabel ? ` · ${subcategoryLabel}` : ''}</div>
            <div className="detail-modal-route">{place.name}</div>
            {place.location && <div className="detail-modal-subtitle"><MapPin size={10} style={{ display:'inline' }} /> {place.location}</div>}
          </div>
          <button className="detail-modal-close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="detail-modal-body">
          {place.description && place.description !== place.name && place.description !== 'jedzenie' && (
            <div className="detail-notes" style={{ marginBottom: '1rem' }}>{place.description}</div>
          )}
          <div className="detail-fields-grid">
            {place.date && (
              <div className="detail-field">
                <div className="detail-field-label"><Calendar size={10} /> Data</div>
                <div className="detail-field-value">{formatDate(place.date)}</div>
              </div>
            )}
            {place.address && (
              <div className="detail-field">
                <div className="detail-field-label"><MapPin size={10} /> Adres</div>
                <div className="detail-field-value">{place.address}</div>
              </div>
            )}
            {place.price > 0 && (
              <div className="detail-field">
                <div className="detail-field-label"><CreditCard size={10} /> Cena</div>
                <div className="detail-field-value">{formatCurrency(place.price, place.currency)}</div>
              </div>
            )}
            {place.rating > 0 && (
              <div className="detail-field">
                <div className="detail-field-label">Ocena</div>
                <div className="detail-field-value">{'★'.repeat(Math.round(place.rating))} {place.rating}/5</div>
              </div>
            )}
            {place.country && (
              <div className="detail-field">
                <div className="detail-field-label">Kraj</div>
                <div className="detail-field-value">{place.country}</div>
              </div>
            )}
          </div>
          {place.notes && <div className="detail-notes">{place.notes}</div>}
          {place.travelName && (
            <div className="detail-modal-section">
              <div className="detail-field">
                <div className="detail-field-label">Podróż</div>
                <div className="detail-field-value">
                  {place.travelId
                    ? <Link to={`/travel/${place.travelId}`} className="acc-page-travel-link" onClick={onClose}>{place.travelName}</Link>
                    : place.travelName}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function AttractionsPage() {
  const [selected, setSelected] = useState<any>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const page       = Number(searchParams.get('page') ?? 1)
  const category   = searchParams.get('category') ?? undefined
  const subcategory = searchParams.get('subcategory') ?? undefined
  const search     = searchParams.get('search') ?? undefined

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.places.all({ page, category, subcategory, search }),
    queryFn: () => placesApi.list({ page, per_page: 60, category, subcategory, search }),
  })

  const { data: meta } = useQuery({
    queryKey: queryKeys.places.meta(),
    queryFn: placesApi.meta,
  })

  const setFilter = (key: string, value: string) => {
    setSearchParams(prev => {
      if (!value) prev.delete(key)
      else prev.set(key, value)
      prev.set('page', '1')
      return prev
    })
  }

  const places = data?.items ?? []
  const total = data?.total ?? 0

  return (
    <div className="page-container">

      {/* ── Toolbar ── */}
      <div className="view-header" style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Star size={18} style={{ color: 'var(--accent-primary)' }} />
          <span style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text-primary)' }}>
            Atrakcje i miejsca
          </span>
          {!isLoading && total > 0 && (
            <span className="filter-badge">{total} miejsc</span>
          )}
        </div>
      </div>

      {/* ── Filters ── */}
      <div className="dashboard-filters" style={{ marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <input
          type="text"
          value={search ?? ''}
          onChange={e => setFilter('search', e.target.value)}
          placeholder="Szukaj atrakcji..."
          className="filter-select"
        />
        <select value={category ?? ''} onChange={e => setFilter('category', e.target.value)} className="filter-select">
          <option value="">Wszystkie kategorie</option>
          {meta?.categories?.map((c: string) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select value={subcategory ?? ''} onChange={e => setFilter('subcategory', e.target.value)} className="filter-select">
          <option value="">Wszystkie typy</option>
          {meta?.subcategories?.map((s: string) => (
            <option key={s} value={s}>{ATTRACTION_SUBCATEGORY_LABELS[s] ?? s}</option>
          ))}
        </select>
        {(search || category || subcategory) && (
          <button className="filter-clear-btn" onClick={() => {
            setFilter('search', ''); setFilter('category', ''); setFilter('subcategory', '')
          }}>✕ Wyczyść</button>
        )}
      </div>

      {/* ── List ── */}
      {isLoading ? (
        <div className="attractions-grid">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="attraction-card" style={{ height: 80, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
      ) : places.length === 0 ? (
        <EmptyState icon={Star} title="Brak atrakcji" description="Zmień kryteria filtrowania" />
      ) : (
        <div className="attractions-grid">
          {places.map((place: any, i: number) => (
            <div key={place.id ?? i} className="attraction-card" onClick={() => setSelected(place)} style={{ cursor: 'pointer' }}>
              <div className="attraction-icon">
                {CATEGORY_ICONS[place.category] ?? '📍'}
              </div>
              <div className="attraction-content">
                <div className="attraction-name">{place.name}</div>
                {place.location && (
                  <div className="attraction-location">
                    <MapPin size={10} /> {place.location}
                  </div>
                )}
                <div className="attraction-tags">
                  {place.subcategory && (
                    <span className="attraction-tag">
                      {ATTRACTION_SUBCATEGORY_LABELS[place.subcategory] ?? place.subcategory}
                    </span>
                  )}
                  {place.travelName && (
                    <span className="attraction-tag travel">
                      {place.travelId
                        ? <Link to={`/travel/${place.travelId}`}>{place.travelName}</Link>
                        : place.travelName
                      }
                    </span>
                  )}
                </div>
              </div>
              {place.price > 0 && (
                <div className="attraction-price">
                  <CreditCard size={11} />
                  {formatCurrency(place.price, place.currency)}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {data && (
        <Pagination page={page} totalPages={data.totalPages} onPageChange={p => setFilter('page', String(p))} />
      )}

      {selected && <AttractionModal place={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}
