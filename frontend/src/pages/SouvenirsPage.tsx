import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams, Link } from 'react-router-dom'
import { Gift, MapPin, Users, X, Calendar, Store, CreditCard } from 'lucide-react'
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
  figurki: '🗿', figurine: '🗿',
  tkaniny: '🧵', clothing: '👕',
  jedzenie: '🍫', food: '🍫',
  akcesoria: '💎', accessory: '💎',
  pluszak: '🧸', toy: '🧸',
  sztuka: '🎨', art: '🎨',
  other: '🎁',
}

function SouvenirModal({ s, onClose }: { s: any; onClose: () => void }) {
  const icon = SOUVENIR_ICONS[s.type] ?? '🎁'
  const typeLabel = SOUVENIR_TYPES[s.type] ?? s.type

  return (
    <div className="detail-modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="detail-modal">
        <div className="detail-modal-header" style={{ background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary,#7c3aed))' }}>
          <div className="detail-modal-header-icon" style={{ fontSize: '1.5rem', lineHeight: 1 }}>
            {s.thumbnailPath || s.imagePath
              ? <img src={imgUrl(s.thumbnailPath ?? s.imagePath)} alt={s.name} style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 'var(--radius-md)' }} />
              : icon}
          </div>
          <div className="detail-modal-header-info">
            <div className="detail-modal-type">{typeLabel}</div>
            <div className="detail-modal-route">{s.name}</div>
          </div>
          <button className="detail-modal-close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="detail-modal-body">
          {(s.imagePath && !(s.thumbnailPath)) && (
            <div style={{ marginBottom: '1rem', borderRadius: 'var(--radius-lg)', overflow: 'hidden', maxHeight: 220 }}>
              <img src={imgUrl(s.imagePath)} alt={s.name} style={{ width: '100%', height: 220, objectFit: 'cover' }} />
            </div>
          )}
          {s.description && (
            <div className="detail-notes" style={{ marginBottom: '1rem' }}>{s.description}</div>
          )}
          <div className="detail-fields-grid">
            {s.location && (
              <div className="detail-field">
                <div className="detail-field-label"><MapPin size={10} /> Lokalizacja</div>
                <div className="detail-field-value">{s.location}</div>
              </div>
            )}
            {s.date && (
              <div className="detail-field">
                <div className="detail-field-label"><Calendar size={10} /> Data</div>
                <div className="detail-field-value">{formatDate(s.date)}</div>
              </div>
            )}
            {s.shop && (
              <div className="detail-field">
                <div className="detail-field-label"><Store size={10} /> Sklep</div>
                <div className="detail-field-value">{s.shop}</div>
              </div>
            )}
            {s.price != null && s.price > 0 && (
              <div className="detail-field">
                <div className="detail-field-label"><CreditCard size={10} /> Cena</div>
                <div className="detail-field-value">{formatPriceWithPln(s.price, s.currency, s.pricePln)}</div>
              </div>
            )}
            {s.country && (
              <div className="detail-field">
                <div className="detail-field-label">Kraj</div>
                <div className="detail-field-value">{s.country}</div>
              </div>
            )}
            {s.recipient && (
              <div className="detail-field">
                <div className="detail-field-label"><Users size={10} /> Dla</div>
                <div className="detail-field-value">{s.recipient}</div>
              </div>
            )}
          </div>
          {s.notes && <div className="detail-notes">{s.notes}</div>}
          {s.travelName && (
            <div className="detail-modal-section">
              <div className="detail-field">
                <div className="detail-field-label">Podróż</div>
                <div className="detail-field-value">
                  {s.travelId
                    ? <Link to={`/travel/${s.travelId}`} className="acc-page-travel-link" onClick={onClose}>{s.travelName}</Link>
                    : s.travelName}
                </div>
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

  const souvenirs = data?.items ?? []
  const total = data?.total ?? 0

  return (
    <div className="page-container">

      {/* ── Toolbar ── */}
      <div className="view-header" style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Gift size={18} style={{ color: 'var(--accent-primary)' }} />
          <span style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text-primary)' }}>
            Pamiątki
          </span>
          {!isLoading && total > 0 && (
            <span className="filter-badge">{total} pamiątek</span>
          )}
        </div>
      </div>

      {/* ── Filters ── */}
      <div className="dashboard-filters" style={{ marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <input
          type="text"
          value={search ?? ''}
          onChange={e => setFilter('search', e.target.value)}
          placeholder="Szukaj pamiątek..."
          className="filter-select"
        />
        <select value={type ?? ''} onChange={e => setFilter('type', e.target.value)} className="filter-select">
          <option value="">Wszystkie typy</option>
          {meta?.types?.map((t: string) => (
            <option key={t} value={t}>{SOUVENIR_TYPES[t] ?? t}</option>
          ))}
        </select>
        <select value={country ?? ''} onChange={e => setFilter('country', e.target.value)} className="filter-select">
          <option value="">Wszystkie kraje</option>
          {meta?.countries?.map((c: string) => <option key={c} value={c}>{c}</option>)}
        </select>
        {(search || type || country) && (
          <button className="filter-clear-btn" onClick={() => {
            setFilter('search', ''); setFilter('type', ''); setFilter('country', '')
          }}>✕ Wyczyść</button>
        )}
      </div>

      {/* ── Grid ── */}
      {isLoading ? (
        <div className="souvenirs-grid">
          {Array.from({ length: 20 }).map((_, i) => (
            <div key={i} className="souvenir-card" style={{ height: 220, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
      ) : souvenirs.length === 0 ? (
        <EmptyState icon={Gift} title="Brak pamiątek" description="Zmień kryteria filtrowania" />
      ) : (
        <div className="souvenirs-grid">
          {souvenirs.map((s: any) => {
            const hasImage = !!(s.thumbnailPath || s.imagePath)
            const icon = SOUVENIR_ICONS[s.type] ?? '🎁'
            return (
              <div key={s.id} className="souvenir-card" onClick={() => setSelected(s)} style={{ cursor: 'pointer' }}>
                <div className="souvenir-image">
                  {hasImage ? (
                    <ImageWithFallback
                      src={imgUrl(s.thumbnailPath ?? s.imagePath)}
                      alt={s.name}
                    />
                  ) : (
                    <div className="souvenir-image-placeholder">
                      <span style={{ fontSize: '3rem', opacity: 0.35 }}>{icon}</span>
                    </div>
                  )}
                  <div className="souvenir-category-badge" title={SOUVENIR_TYPES[s.type] ?? s.type}>
                    {icon}
                  </div>
                </div>
                <div className="souvenir-content">
                  <p className="souvenir-name">{s.name}</p>
                  {s.price != null && s.price > 0 && (
                    <p className="souvenir-price">{formatPriceWithPln(s.price, s.currency, s.pricePln)}</p>
                  )}
                  {s.location && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      <MapPin size={11} /> {s.location}
                    </div>
                  )}
                  {s.country && (
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 2 }}>
                      {s.country}
                    </div>
                  )}
                  {s.recipient && (
                    <div className="souvenir-recipient">
                      <Users size={10} /> dla: {s.recipient}
                    </div>
                  )}
                  {s.travelName && (
                    <div style={{ fontSize: '0.72rem', color: 'var(--accent-primary)', marginTop: 4, fontWeight: 500 }}>
                      {s.travelName}
                    </div>
                  )}
                </div>
              </div>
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
