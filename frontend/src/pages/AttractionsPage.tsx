import { useState, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Link } from 'react-router-dom'
import {
  Star, MapPin, CreditCard, X, Calendar,
  Landmark, Utensils, ShoppingBag, Trees, Building2, Music2, Dumbbell, Pin,
  Briefcase, Trash2, Link2, Search, Tag, FileText,
} from 'lucide-react'
import { placesApi } from '../api/index'
import { editorApi } from '../api/editor'
import { confirm } from '../components/ui/confirm'
import { queryKeys } from '../config/queryKeys'
import { formatDate, formatPriceWithPln } from '../utils/formatters'
import { ATTRACTION_SUBCATEGORY_LABELS } from '../config/constants'
import { imgUrl } from '../utils/imageUrl'
import EmptyState from '../components/ui/EmptyState'
import Pagination from '../components/ui/Pagination'
import MarkdownText from '../components/ui/MarkdownText'
import { useUIStore } from '../stores/uiStore'
import { getLinkedTransports } from '../utils/linkedTransports'

const ATTRACTION_COLORS: Record<string, string> = {
  atrakcje:   '#d69e2e',
  jedzenie:   '#38a169',
  zakupy:     '#9f7aea',
  natura:     '#2f855a',
  nocleg:     '#3182ce',
  rozrywka:   '#e53e3e',
  sport:      '#ed8936',
  inne:       '#718096',
}

function isPdfFile(name: string): boolean {
  return name.toLowerCase().split('?')[0].endsWith('.pdf')
}

function AttractionIcon({ category, size = 16 }: { category?: string; size?: number }) {
  const p = { size }
  switch (category) {
    case 'atrakcje':  return <Landmark {...p} />
    case 'jedzenie':  return <Utensils {...p} />
    case 'zakupy':    return <ShoppingBag {...p} />
    case 'natura':    return <Trees {...p} />
    case 'nocleg':    return <Building2 {...p} />
    case 'rozrywka':  return <Music2 {...p} />
    case 'sport':     return <Dumbbell {...p} />
    default:          return <Pin {...p} />
  }
}

function AttractionModal({ place, onClose, onDelete }: { place: any; onClose: () => void; onDelete: (place: any) => void }) {
  const color = ATTRACTION_COLORS[place.category] ?? '#718096'
  const categoryLabel = place.category ? place.category.charAt(0).toUpperCase() + place.category.slice(1) : ''
  const subcategoryLabel = place.subcategory ? (ATTRACTION_SUBCATEGORY_LABELS[place.subcategory] ?? place.subcategory) : ''
  const photoItems = Array.isArray(place.photoItems) ? place.photoItems : []
  const photoUrls = Array.isArray(place.photoUrls) ? place.photoUrls : []
  const modalPhotos = [
    ...photoItems.map((photo: any) => {
      const src = imgUrl(photo.thumbnailPath || photo.imagePath || photo.url)
      return {
        src,
        alt: photo.description || photo.filename || place.name,
        isPdf: isPdfFile(photo.filename || photo.imagePath || photo.url || ''),
      }
    }),
    ...photoUrls.map((url: string) => ({ src: imgUrl(url), alt: place.name, isPdf: isPdfFile(url) })),
  ].filter(photo => photo.src)

  return (
    <div className="expense-modal active" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="expense-modal-content">
        <div className="expense-modal-header">
          <button className="expense-modal-close" onClick={onClose} title="Zamknij" type="button">
            <X size={15} />
          </button>
          {place.id && place.travelId && (
            <button
              type="button"
              title="Usuń aktywność"
              onClick={() => onDelete(place)}
              style={{
                position: 'absolute', top: '1rem', right: '3.5rem',
                width: 34, height: 34, border: 'none', borderRadius: 8,
                background: 'var(--bg-secondary)', color: 'var(--color-danger, #e53e3e)',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'all 0.2s',
              }}
            >
              <Trash2 size={15} />
            </button>
          )}
          <div className="expense-modal-icon" style={{ background: `${color}22`, border: `2px solid ${color}66`, color }}>
            <AttractionIcon category={place.category} size={22} />
          </div>
          <div className="expense-modal-title-section">
            <h3 className="expense-modal-title">{place.name}</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3, flexWrap: 'wrap' }}>
              {categoryLabel && (
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <AttractionIcon category={place.category} size={11} />
                  {categoryLabel}{subcategoryLabel ? ` · ${subcategoryLabel}` : ''}
                </span>
              )}
              {place.rating > 0 && (
                <span style={{ fontSize: '0.78rem', color: '#d69e2e', fontWeight: 600 }}>
                  {'★'.repeat(Math.round(place.rating))} {place.rating}/5
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="expense-modal-body">
          <div className="expense-modal-section">
            <div className="expense-modal-grid">
              {place.date && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><Calendar size={12} />Data</div>
                  <div className="expense-modal-field-value">{formatDate(place.date)}</div>
                </div>
              )}
              {place.location && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><MapPin size={12} />Lokalizacja</div>
                  <div className="expense-modal-field-value">{place.location}</div>
                </div>
              )}
              {place.address && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><MapPin size={12} />Adres</div>
                  <div className="expense-modal-field-value">{place.address}</div>
                </div>
              )}
              {place.price > 0 && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><CreditCard size={12} />Cena</div>
                  <div className="expense-modal-field-value">{formatPriceWithPln(place.price, place.currency, place.pricePln)}</div>
                </div>
              )}
              {place.country && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><MapPin size={12} />Kraj</div>
                  <div className="expense-modal-field-value">{place.country}</div>
                </div>
              )}
            </div>
          </div>

          {place.description && place.description !== place.name && place.description !== 'jedzenie' && (
            <div className="expense-modal-section">
              <MarkdownText className="expense-modal-description" text={place.description} />
            </div>
          )}
          {place.notes && (
            <div className="expense-modal-section">
              <MarkdownText className="expense-modal-description" text={place.notes} />
            </div>
          )}

          {modalPhotos.length > 0 && (
            <div className="expense-modal-section">
              <div className="activity-modal-photos">
                {modalPhotos.map((photo, index) => (
                  <a
                    key={`${photo.src}-${index}`}
                    href={photo.src}
                    target="_blank"
                    rel="noreferrer"
                    className={`activity-modal-photo${photo.isPdf ? ' activity-modal-photo-pdf' : ''}`}
                    title={photo.isPdf ? photo.alt : undefined}
                  >
                    {photo.isPdf ? (
                      <>
                        <iframe src={`${photo.src}#toolbar=0&navpanes=0&view=FitH`} title={photo.alt} />
                        <span className="activity-modal-photo-pdf-badge"><FileText size={11} />PDF</span>
                      </>
                    ) : (
                      <img src={photo.src} alt={photo.alt} loading="lazy" />
                    )}
                  </a>
                ))}
              </div>
            </div>
          )}

          {(() => {
            const linkedTransports = getLinkedTransports(place)
            if (!linkedTransports.length) return null
            return (
              <div className="expense-modal-section">
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: '0.875rem', color: 'var(--text-secondary)', padding: '6px 0' }}>
                  <Link2 size={14} style={{ marginTop: 3, flexShrink: 0 }} />
                  <div>
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {linkedTransports.length === 1 ? 'Transport:' : `Transporty (${linkedTransports.length}):`}
                    </strong>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                      {linkedTransports.map((t, i) => (
                        <Link
                          key={t.id || i}
                          to={`/transport?openId=${encodeURIComponent(t.id)}`}
                          onClick={onClose}
                          style={{ color: 'var(--accent-primary)', textDecoration: 'underline' }}
                        >
                          {t.label || 'Transport'}
                        </Link>
                      ))}
                    </div>
                    {place.sharedCost && <span style={{ fontSize: '0.78rem', color: '#38a169' }}>· koszt wspólny</span>}
                  </div>
                </div>
              </div>
            )
          })()}

          {place.travelName && (
            <div className="expense-modal-section">
              <div className="expense-modal-links">
                {place.travelId ? (
                  <Link to={`/travel/${place.travelId}`} className="expense-modal-link" onClick={onClose}>
                    <Briefcase size={18} />
                    <div>
                      <div className="font-weight-600">{place.travelName}</div>
                      <div className="font-size-0-75">Kliknij, aby przejść do podróży</div>
                    </div>
                  </Link>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                    <Briefcase size={16} /> {place.travelName}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function AttractionsTable({ items, onRowClick }: { items: any[]; onRowClick: (place: any) => void }) {
  return (
    <div className="tab-table-container">
      <table className="tab-table">
        <thead>
          <tr>
            <th>Nazwa</th>
            <th>Kategoria</th>
            <th>Lokalizacja</th>
            <th>Data</th>
            <th style={{ textAlign: 'right' }}>Cena</th>
            <th>Podróż</th>
          </tr>
        </thead>
        <tbody>
          {items.map((place: any, i: number) => {
            const color = ATTRACTION_COLORS[place.category] ?? '#718096'
            const categoryLabel = place.category ? place.category.charAt(0).toUpperCase() + place.category.slice(1) : '—'
            return (
              <tr key={place.id ?? i} onClick={() => onRowClick(place)} style={{ cursor: 'pointer' }}>
                <td style={{ fontWeight: 500 }}>{place.name}</td>
                <td>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.78rem', padding: '2px 8px', borderRadius: 99, background: `${color}22`, color }}>
                    <AttractionIcon category={place.category} size={12} />
                    {categoryLabel}
                  </span>
                </td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{place.location ?? '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{place.date ? formatDate(place.date) : '—'}</td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {place.price > 0 ? formatPriceWithPln(place.price, place.currency, place.pricePln) : '—'}
                </td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{place.travelName ?? '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default function AttractionsPage() {
  const [selected, setSelected] = useState<any>(null)
  const { attractionsLayout } = useUIStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const page        = Number(searchParams.get('page') ?? 1)
  const category    = searchParams.get('category') ?? undefined
  const subcategory = searchParams.get('subcategory') ?? undefined
  const search      = searchParams.get('search') ?? undefined

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.places.all({ page, category, subcategory, search }),
    queryFn: () => placesApi.list({ page, per_page: 60, category, subcategory, search }),
  })

  const { data: meta } = useQuery({
    queryKey: queryKeys.places.meta(),
    queryFn: placesApi.meta,
  })

  const handleDelete = async (place: any) => {
    if (!place.id || !place.travelId) return
    if (!(await confirm(`Usunąć "${place.name}"?`))) return
    try {
      await editorApi.deleteTimelineEvent(place.travelId, place.id)
      setSelected(null)
      void queryClient.invalidateQueries({ queryKey: ['places'] })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(place.travelId) })
    } catch {
      alert('Błąd podczas usuwania.')
    }
  }

  const setFilter = (key: string, value: string) => {
    setSearchParams(prev => {
      if (!value) prev.delete(key)
      else prev.set(key, value)
      prev.set('page', '1')
      return prev
    })
  }

  const places = data?.items ?? []
  const hasFilters = !!(search || category || subcategory)

  const stats = useMemo(() => {
    const totalPln = places.reduce((sum: number, p: any) => sum + (Number(p.pricePln) || (p.currency === 'PLN' ? Number(p.price) : 0)), 0)
    const countries = new Set(places.map((p: any) => p.country).filter(Boolean)).size
    const trips = new Set(places.map((p: any) => p.travelId).filter(Boolean)).size
    return { totalPln, countries, trips }
  }, [places])

  return (
    <div className="page-container accommodations-view">

      {/* Stats */}
      <div className="global-stats accommodations-stats">
        <div className="stat-card gradient-primary">
          <div className="stat-emoji">🗺️</div>
          <div className="stat-content">
            <div className="stat-value">{data?.total ?? places.length}</div>
            <div className="stat-label">Aktywności</div>
          </div>
        </div>
        <div className="stat-card gradient-secondary">
          <div className="stat-emoji">🏷️</div>
          <div className="stat-content">
            <div className="stat-value">{meta?.categories?.length ?? 0}</div>
            <div className="stat-label">Kategorii</div>
          </div>
        </div>
        <div className="stat-card gradient-tertiary">
          <div className="stat-emoji">🔖</div>
          <div className="stat-content">
            <div className="stat-value">{meta?.subcategories?.length ?? 0}</div>
            <div className="stat-label">Typów</div>
          </div>
        </div>
        <div className="stat-card gradient-quaternary">
          <div className="stat-emoji">💸</div>
          <div className="stat-content">
            <div className="stat-value">{Math.round(stats.totalPln).toLocaleString('pl-PL')}</div>
            <div className="stat-label">PLN wydano</div>
          </div>
        </div>
        <div className="stat-card gradient-quinary">
          <div className="stat-emoji">🌍</div>
          <div className="stat-content">
            <div className="stat-value">{stats.countries}</div>
            <div className="stat-label">Krajów</div>
          </div>
        </div>
        <div className="stat-card gradient-senary">
          <div className="stat-emoji">🧳</div>
          <div className="stat-content">
            <div className="stat-value">{stats.trips}</div>
            <div className="stat-label">Podróży</div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="filter-panel">
        <div className="filter-row">
          <div className="filter-group">
            <label><Search size={12} /> Szukaj</label>
            <input
              type="text"
              value={search ?? ''}
              onChange={e => setFilter('search', e.target.value)}
              placeholder="Nazwa aktywności..."
              className="filter-select"
            />
          </div>
          <div className="filter-group">
            <label><Tag size={12} /> Kategoria</label>
            <select value={category ?? ''} onChange={e => setFilter('category', e.target.value)} className="filter-select">
              <option value="">Wszystkie kategorie</option>
              {meta?.categories?.map((c: string) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="filter-group">
            <label><Pin size={12} /> Typ</label>
            <select value={subcategory ?? ''} onChange={e => setFilter('subcategory', e.target.value)} className="filter-select">
              <option value="">Wszystkie typy</option>
              {meta?.subcategories?.map((s: string) => (
                <option key={s} value={s}>{ATTRACTION_SUBCATEGORY_LABELS[s] ?? s}</option>
              ))}
            </select>
          </div>
          {hasFilters && (
            <button className="filter-clear-btn accommodations-reset" type="button" onClick={() => {
              setFilter('search', ''); setFilter('category', ''); setFilter('subcategory', '')
            }}>Wyczyść</button>
          )}
        </div>
      </div>

      {/* Grid */}
      {isLoading ? (
        <div className="transport-grid">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="transport-card" style={{ height: 140, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
      ) : places.length === 0 ? (
        <EmptyState icon={Star} title="Brak aktywności" description="Zmień kryteria filtrowania" />
      ) : attractionsLayout === 'table' ? (
        <AttractionsTable items={places} onRowClick={setSelected} />
      ) : (
        <div className="transport-grid">
          {places.map((place: any, i: number) => {
            const color = ATTRACTION_COLORS[place.category] ?? '#718096'
            return (
              <div key={place.id ?? i} className="transport-card" style={{ cursor: 'pointer', position: 'relative' }}>
                <div className="transport-card-header" style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)` }}
                  onClick={() => setSelected(place)}>
                  <div className="transport-card-icon">
                    <AttractionIcon category={place.category} size={16} />
                  </div>
                  <span className="transport-card-travel-name">{place.name}</span>
                  {getLinkedTransports(place).length > 0 && (
                    <Link2 size={12} style={{ marginLeft: 'auto', opacity: 0.8 }} aria-label="Powiązany transport" />
                  )}
                </div>
                <div className="transport-card-body" onClick={() => setSelected(place)}>
                  <div className="transport-card-meta">
                    {place.location && <span><MapPin size={11} /> {place.location}</span>}
                    {place.date && <span><Calendar size={11} /> {formatDate(place.date)}</span>}
                    {place.travelName && <span><Briefcase size={11} /> {place.travelName}</span>}
                  </div>
                  <div className="transport-card-footer">
                    {place.subcategory && (
                      <span style={{
                        fontSize: '0.7rem', fontWeight: 600, padding: '2px 8px',
                        borderRadius: 99, background: `${color}18`, color,
                        border: `1px solid ${color}44`,
                      }}>
                        {ATTRACTION_SUBCATEGORY_LABELS[place.subcategory] ?? place.subcategory}
                      </span>
                    )}
                    {place.price > 0 && (
                      <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 3 }}>
                        <CreditCard size={11} /> {formatPriceWithPln(place.price, place.currency, place.pricePln)}
                        {place.sharedCost && <span title="Koszt wspólny z transportem" style={{ color: '#38a169' }}>·shared</span>}
                      </span>
                    )}
                    {place.rating > 0 && (
                      <span style={{ fontSize: '0.75rem', color: '#d69e2e', fontWeight: 600 }}>
                        {'★'.repeat(Math.round(place.rating))}
                      </span>
                    )}
                  </div>
                </div>
                {place.id && place.travelId && (
                  <button
                    type="button"
                    title="Usuń"
                    onClick={e => { e.stopPropagation(); handleDelete(place) }}
                    style={{
                      position: 'absolute', top: 6, right: 6,
                      background: 'rgba(0,0,0,0.35)', border: 'none', borderRadius: 4,
                      color: '#fff', cursor: 'pointer', padding: '2px 5px',
                      display: 'flex', alignItems: 'center', opacity: 0,
                    }}
                    className="attraction-delete-btn"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {data && (
        <Pagination page={page} totalPages={data.totalPages} onPageChange={p => setFilter('page', String(p))} />
      )}

      {selected && <AttractionModal place={selected} onClose={() => setSelected(null)} onDelete={handleDelete} />}
    </div>
  )
}
