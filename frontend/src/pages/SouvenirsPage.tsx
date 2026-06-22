import { useState, useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams, Link } from 'react-router-dom'
import { Gift, MapPin, Users, X, Calendar, Store, CreditCard, Search, Tag } from 'lucide-react'
import { souvenirsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { formatDate, formatPriceWithPln } from '../utils/formatters'
import ImageWithFallback from '../components/ui/ImageWithFallback'
import EmptyState from '../components/ui/EmptyState'
import Pagination from '../components/ui/Pagination'
import { imgUrl } from '../utils/imageUrl'
import { SOUVENIR_TYPES } from '../config/constants'

const SOUVENIR_ICONS: Record<string, string> = {
  magnesy: '🧲', magnet: '🧲',
  pocztówki: '📮', postcards: '📮',
  figurki: '🗿', figurine: '🗿', figurka: '🗿',
  tkaniny: '🧵', clothing: '👕', odzież: '👕',
  jedzenie: '🍫', food: '🍫',
  akcesoria: '💎', accessory: '💎',
  pluszak: '🧸', toy: '🧸',
  sztuka: '🎨', art: '🎨',
  alkohol: '🍷',
  kosmetyki: '💄',
  kubek: '☕',
  rękodzieło: '🪆',
  other: '🎁',
}

function field(label: string, value: React.ReactNode, icon?: React.ReactNode) {
  if (value == null || value === '' || value === false) return null
  return (
    <div className="expense-modal-field">
      <div className="expense-modal-field-label">{icon}{label}</div>
      <div className="expense-modal-field-value">{value}</div>
    </div>
  )
}

function SouvenirModal({ s, onClose }: { s: any; onClose: () => void }) {
  const icon = SOUVENIR_ICONS[s.type?.toLowerCase()] ?? '🎁'
  const typeLabel = SOUVENIR_TYPES[s.type] ?? s.type

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handler)
      document.body.style.overflow = ''
    }
  }, [onClose])

  return (
    <div className="expense-modal active" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="expense-modal-content">
        <div className="expense-modal-header">
          <button className="expense-modal-close" onClick={onClose} title="Zamknij" type="button">
            <X size={15} />
          </button>
          {s.thumbnailPath || s.imagePath ? (
            <div className="expense-modal-icon" style={{ padding: 0, overflow: 'hidden', borderRadius: 'var(--radius-md)' }}>
              <img
                src={imgUrl(s.thumbnailPath ?? s.imagePath)}
                alt={s.name}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
          ) : (
            <div className="expense-modal-icon" style={{ fontSize: '1.8rem', lineHeight: 1 }}>
              {icon}
            </div>
          )}
          <div className="expense-modal-title-section">
            <h3 className="expense-modal-title">{s.name}</h3>
            {typeLabel && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                <Tag size={12} style={{ color: 'var(--accent-primary)' }} />
                {typeLabel}
              </div>
            )}
          </div>
        </div>

        <div className="expense-modal-body">
          {s.imagePath && !s.thumbnailPath && (
            <div className="expense-modal-section">
              <div style={{ borderRadius: 'var(--radius-lg)', overflow: 'hidden' }}>
                <img src={imgUrl(s.imagePath)} alt={s.name} style={{ width: '100%', maxHeight: 260, objectFit: 'cover', display: 'block' }} />
              </div>
            </div>
          )}

          {(s.description || s.notes) && (
            <div className="expense-modal-section">
              <div className="expense-modal-description">{s.description || s.notes}</div>
            </div>
          )}

          <div className="expense-modal-section">
            <div className="expense-modal-grid">
              {field('Cena', s.price != null && s.price > 0 ? formatPriceWithPln(s.price, s.currency, s.pricePln) : null, <CreditCard size={12} />)}
              {field('Lokalizacja', s.location, <MapPin size={12} />)}
              {field('Data zakupu', s.date ? formatDate(s.date) : null, <Calendar size={12} />)}
              {field('Sklep', s.shop, <Store size={12} />)}
              {field('Kraj', s.country, <MapPin size={12} />)}
              {field('Dla osoby', s.recipient, <Users size={12} />)}
            </div>
          </div>

          {s.travelName && (
            <div className="expense-modal-section">
              <div className="expense-modal-links">
                <Link
                  to={`/travel/${s.travelId}`}
                  className="expense-modal-link"
                  onClick={onClose}
                >
                  <Gift size={18} />
                  <div>
                    <div className="font-weight-600">{s.travelName}</div>
                    <div className="font-size-0-75">Kliknij, aby przejść do podróży</div>
                  </div>
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function SouvenirsPage() {
  const [selected, setSelected] = useState<any>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const page    = Number(searchParams.get('page') ?? 1)
  const type    = searchParams.get('type') ?? undefined
  const country = searchParams.get('country') ?? undefined
  const search  = searchParams.get('search') ?? undefined

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.souvenirs.all({ page, type, country, search }),
    queryFn: () => souvenirsApi.list({ page, per_page: 48, type, country, search }),
  })

  const { data: meta } = useQuery({
    queryKey: queryKeys.souvenirs.meta(),
    queryFn: souvenirsApi.meta,
  })

  const setFilter = (key: string, value: string) => {
    setSearchParams(prev => {
      if (!value) prev.delete(key)
      else prev.set(key, value)
      prev.set('page', '1')
      return prev
    })
  }

  const resetFilters = () => {
    setSearchParams(prev => {
      prev.delete('search'); prev.delete('type'); prev.delete('country'); prev.set('page', '1')
      return prev
    })
  }

  const souvenirs = data?.items ?? []
  const total = data?.total ?? 0
  const hasFilters = !!(search || type || country)

  const stats = useMemo(() => {
    const totalSpent = souvenirs.reduce((s: number, sv: any) => s + (Number(sv.pricePln ?? sv.price) || 0), 0)
    return { totalSpent }
  }, [souvenirs])

  return (
    <div className="page-container accommodations-view">
      {/* Filters */}
      <div className="filter-panel">
        <div className="filter-row">
          <div className="filter-group">
            <label><Search size={12} /> Szukaj</label>
            <input
              type="text"
              value={search ?? ''}
              onChange={e => setFilter('search', e.target.value)}
              placeholder="Nazwa pamiątki..."
              className="filter-select"
            />
          </div>
          <div className="filter-group">
            <label><Tag size={12} /> Typ</label>
            <select value={type ?? ''} onChange={e => setFilter('type', e.target.value)} className="filter-select">
              <option value="">Wszystkie typy</option>
              {meta?.types?.map((t: string) => (
                <option key={t} value={t}>{SOUVENIR_TYPES[t] ?? t}</option>
              ))}
            </select>
          </div>
          <div className="filter-group">
            <label><MapPin size={12} /> Kraj</label>
            <select value={country ?? ''} onChange={e => setFilter('country', e.target.value)} className="filter-select">
              <option value="">Wszystkie kraje</option>
              {meta?.countries?.map((c: string) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          {hasFilters && (
            <button className="filter-clear-btn accommodations-reset" type="button" onClick={resetFilters}>Wyczyść</button>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="global-stats accommodations-stats">
        <div className="stat-card gradient-primary">
          <div className="stat-emoji">🎁</div>
          <div className="stat-content">
            <div className="stat-value">{total}</div>
            <div className="stat-label">Pamiątek</div>
          </div>
        </div>
        <div className="stat-card gradient-secondary">
          <div className="stat-emoji">🗺️</div>
          <div className="stat-content">
            <div className="stat-value">{meta?.countries?.length ?? 0}</div>
            <div className="stat-label">Krajów</div>
          </div>
        </div>
        <div className="stat-card gradient-tertiary">
          <div className="stat-emoji">🏷️</div>
          <div className="stat-content">
            <div className="stat-value">{meta?.types?.length ?? 0}</div>
            <div className="stat-label">Typów</div>
          </div>
        </div>
        <div className="stat-card gradient-quaternary">
          <div className="stat-emoji">💰</div>
          <div className="stat-content">
            <div className="stat-value">{Math.round(stats.totalSpent).toLocaleString('pl-PL')}</div>
            <div className="stat-label">PLN (strona)</div>
          </div>
        </div>
      </div>

      {/* Grid */}
      {isLoading ? (
        <div className="souvenirs-container grid accommodations-container">
          {Array.from({ length: 20 }).map((_, i) => (
            <div key={i} className="souvenir-card" style={{ height: 220, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
      ) : souvenirs.length === 0 ? (
        <EmptyState icon={Gift} title="Brak pamiątek" description="Zmień kryteria filtrowania" />
      ) : (
        <div className="souvenirs-container grid accommodations-container">
          {souvenirs.map((s: any) => {
            const hasImage = !!(s.thumbnailPath || s.imagePath)
            const icon = SOUVENIR_ICONS[s.type?.toLowerCase()] ?? '🎁'
            return (
              <button
                key={s.id}
                className="souvenir-card accommodation-card accommodation-list-card"
                type="button"
                onClick={() => setSelected(s)}
              >
                <div className="souvenir-image accommodation-card-image">
                  {hasImage ? (
                    <ImageWithFallback src={imgUrl(s.thumbnailPath ?? s.imagePath)} alt={s.name} />
                  ) : (
                    <div className="souvenir-image-placeholder">
                      <span style={{ fontSize: '3rem', opacity: 0.3 }}>{icon}</span>
                    </div>
                  )}
                  <div className="souvenir-category-badge" title={SOUVENIR_TYPES[s.type] ?? s.type}>
                    {icon}
                  </div>
                </div>

                <div className="souvenir-content">
                  <h3 className="souvenir-name">{s.name}</h3>

                  {(s.location || s.country) && (
                    <div className="souvenir-meta">
                      <MapPin size={12} />
                      <span>{[s.location, s.country].filter(Boolean).join(', ')}</span>
                    </div>
                  )}

                  {s.date && (
                    <div className="souvenir-meta">
                      <Calendar size={12} />
                      <span>{formatDate(s.date)}</span>
                    </div>
                  )}

                  {s.price != null && s.price > 0 && (
                    <div className="souvenir-footer" style={{ marginTop: 'auto' }}>
                      <div className="souvenir-price">
                        {formatPriceWithPln(s.price, s.currency, s.pricePln)}
                      </div>
                    </div>
                  )}

                  {s.recipient && (
                    <div className="souvenir-recipient">
                      <Users size={10} /> dla: {s.recipient}
                    </div>
                  )}

                  {s.travelName && (
                    <div className="souvenir-travel-link">
                      <Gift size={14} />
                      {s.travelName}
                    </div>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      )}

      {data && (
        <Pagination page={page} totalPages={data.totalPages} onPageChange={p => setFilter('page', String(p))} />
      )}

      {selected && <SouvenirModal s={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}
