import { useState, useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams, Link } from 'react-router-dom'
import {
  Gift, MapPin, Users, X, Calendar, Store, CreditCard,
  Search, Tag, Maximize2,
  Magnet, Stamp, Trophy, Shirt, UtensilsCrossed, Diamond,
  Heart, Palette, Wine, Sparkles, Coffee, Scissors, BadgeCheck,
} from 'lucide-react'
import { souvenirsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { formatDate, formatPriceWithPln } from '../utils/formatters'
import ImageWithFallback from '../components/ui/ImageWithFallback'
import EmptyState from '../components/ui/EmptyState'
import Pagination from '../components/ui/Pagination'
import { imgUrl, modelUrl } from '../utils/imageUrl'
import { SOUVENIR_TYPES } from '../config/constants'
import { getFlagEmoji } from '../utils/countryFlags'
import { useUIStore } from '../stores/uiStore'

function SouvenirIcon({ type, size = 18 }: { type?: string; size?: number }) {
  const p = { size }
  switch (type?.toLowerCase()) {
    case 'magnesy': case 'magnet':                        return <Magnet {...p} />
    case 'pocztówki': case 'postcards':                   return <Stamp {...p} />
    case 'figurki': case 'figurine': case 'figurka':      return <Trophy {...p} />
    case 'tkaniny': case 'odzież': case 'clothing':       return <Shirt {...p} />
    case 'jedzenie': case 'food':                         return <UtensilsCrossed {...p} />
    case 'akcesoria': case 'accessory':                   return <Diamond {...p} />
    case 'pluszak': case 'toy':                           return <Heart {...p} />
    case 'sztuka': case 'art':                            return <Palette {...p} />
    case 'alkohol':                                       return <Wine {...p} />
    case 'kosmetyki':                                     return <Sparkles {...p} />
    case 'kubek':                                         return <Coffee {...p} />
    case 'rękodzieło':                                    return <Scissors {...p} />
    case 'wiza':                                          return <BadgeCheck {...p} />
    default:                                              return <Gift {...p} />
  }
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

// ── 3D / image media block ────────────────────────────────────────────────────

function SouvenirMedia({ s, fullscreen = false }: { s: any; fullscreen?: boolean }) {
  const src3d = modelUrl(s.model3dPath)
  const srcImg = imgUrl(s.imagePath)

  if (src3d) {
    return (
      <model-viewer
        src={src3d}
        alt={s.name}
        auto-rotate=""
        camera-controls=""
        style={{
          width: '100%',
          height: fullscreen ? '100%' : 420,
          background: 'transparent',
          display: 'block',
        }}
      />
    )
  }
  if (srcImg) {
    return (
      <img
        src={srcImg}
        alt={s.name}
        style={{
          width: '100%',
          height: fullscreen ? '100%' : 420,
          objectFit: fullscreen ? 'contain' : 'cover',
          display: 'block',
        }}
      />
    )
  }
  return null
}

// ── Modal ─────────────────────────────────────────────────────────────────────

export function SouvenirModal({ s, onClose }: { s: any; onClose: () => void }) {
  const [fullscreen, setFullscreen] = useState(false)
  const typeLabel = SOUVENIR_TYPES[s.type] ?? s.type
  const flagEmoji = s.country ? getFlagEmoji(s.country) : ''
  const hasMedia = !!(s.model3dPath || s.imagePath)
  const is3d = !!s.model3dPath

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (fullscreen) setFullscreen(false)
        else onClose()
      }
    }
    document.addEventListener('keydown', handler)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handler)
      document.body.style.overflow = ''
    }
  }, [fullscreen, onClose])

  return (
    <>
      <div className="expense-modal active" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
        <div className="expense-modal-content" style={{ maxWidth: 620 }}>

          <div className="expense-modal-header">
            <button className="expense-modal-close" onClick={onClose} title="Zamknij" type="button">
              <X size={15} />
            </button>
            <div className="expense-modal-icon" style={{ position: 'relative', background: '#9f7aea22', border: '2px solid #9f7aea66', color: '#9f7aea' }}>
              <SouvenirIcon type={s.type} size={22} />
              {flagEmoji && (
                <span className={flagEmoji} style={{
                  position: 'absolute', bottom: -4, right: -4,
                  fontSize: '0.85rem', lineHeight: 1,
                }} title={s.country}></span>
              )}
            </div>
            <div className="expense-modal-title-section">
              <h3 className="expense-modal-title">{s.name}</h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3, flexWrap: 'wrap' }}>
                {typeLabel && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    <Tag size={11} style={{ color: 'var(--accent-primary)' }} />
                    {typeLabel}
                  </span>
                )}
                {is3d && (
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--accent-primary)', background: 'rgba(99,102,241,0.12)', padding: '2px 6px', borderRadius: 4 }}>
                    3D
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="expense-modal-body" style={{ padding: 0 }}>
            {/* Media blok — pełna szerokość */}
            {hasMedia && (
              <div style={{ position: 'relative', background: 'var(--bg-secondary)' }}>
                <SouvenirMedia s={s} />
                <button
                  type="button"
                  onClick={() => setFullscreen(true)}
                  title={is3d ? 'Pełny ekran 3D' : 'Pełny ekran'}
                  style={{
                    position: 'absolute', bottom: 10, right: 10,
                    background: 'rgba(0,0,0,0.5)', border: 'none', borderRadius: 8,
                    color: 'white', cursor: 'pointer', padding: '6px 8px',
                    display: 'flex', alignItems: 'center', gap: 5,
                    fontSize: '0.75rem', fontWeight: 600, backdropFilter: 'blur(4px)',
                  }}
                >
                  <Maximize2 size={14} />
                  {is3d ? 'Model 3D' : 'Powiększ'}
                </button>
              </div>
            )}

            <div style={{ padding: '1.25rem' }}>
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
                    <Link to={`/travel/${s.travelId}`} className="expense-modal-link" onClick={onClose}>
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
      </div>

      {/* Fullscreen viewer */}
      {fullscreen && (
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 20000,
            background: 'rgba(0,0,0,0.95)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
          onClick={e => { if (e.target === e.currentTarget) setFullscreen(false) }}
        >
          <button
            type="button"
            onClick={() => setFullscreen(false)}
            style={{
              position: 'absolute', top: 16, right: 16, zIndex: 20001,
              background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: 8,
              color: 'white', cursor: 'pointer', padding: 10,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <X size={22} />
          </button>
          <div style={{ width: '100vw', height: '100vh' }}>
            <SouvenirMedia s={s} fullscreen />
          </div>
        </div>
      )}
    </>
  )
}

// ── Table ─────────────────────────────────────────────────────────────────────

function SouvenirsTable({ items, onRowClick }: { items: any[]; onRowClick: (s: any) => void }) {
  return (
    <div className="tab-table-container">
      <table className="tab-table">
        <thead>
          <tr>
            <th>Nazwa</th>
            <th>Typ</th>
            <th>Kraj / Lokalizacja</th>
            <th>Data</th>
            <th>Dla</th>
            <th>Podróż</th>
            <th style={{ textAlign: 'right' }}>Kwota</th>
          </tr>
        </thead>
        <tbody>
          {items.map((s: any) => (
            <tr key={s.id} onClick={() => onRowClick(s)} style={{ cursor: 'pointer' }}>
              <td style={{ fontWeight: 500 }}>{s.name}</td>
              <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{SOUVENIR_TYPES[s.type] ?? s.type ?? '—'}</td>
              <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{[s.country, s.location].filter(Boolean).join(' · ') || '—'}</td>
              <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{s.date ? formatDate(s.date) : '—'}</td>
              <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{s.recipient ?? '—'}</td>
              <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{s.travelName ?? '—'}</td>
              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                {s.price > 0 ? formatPriceWithPln(s.price, s.currency, s.pricePln) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function SouvenirsPage() {
  const [selected, setSelected] = useState<any>(null)
  const { souvenirsLayout } = useUIStore()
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
    const total3d = souvenirs.filter((sv: any) => !!sv.model3dPath).length
    const totalPln = souvenirs.reduce((sum: number, sv: any) => {
      return sum + (Number(sv.pricePln) || (sv.currency === 'PLN' ? Number(sv.price) : 0))
    }, 0)
    const trips = new Set(souvenirs.map((sv: any) => sv.travelId).filter(Boolean)).size
    return { total3d, totalPln, trips }
  }, [souvenirs])

  return (
    <div className="page-container accommodations-view">
      {/* Stats */}
      <div className="global-stats accommodations-stats">
        <div className="stat-card gradient-primary">
          <div className="stat-emoji">🎁</div>
          <div className="stat-content">
            <div className="stat-value">{total}</div>
            <div className="stat-label">Zakupów</div>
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
          <div className="stat-emoji">🎲</div>
          <div className="stat-content">
            <div className="stat-value">{stats.total3d}</div>
            <div className="stat-label">Modele 3D</div>
          </div>
        </div>
        <div className="stat-card gradient-quinary">
          <div className="stat-emoji">💰</div>
          <div className="stat-content">
            <div className="stat-value">{Math.round(stats.totalPln).toLocaleString('pl-PL')}</div>
            <div className="stat-label">PLN wydano</div>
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
              placeholder="Nazwa zakupu..."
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

      {/* Grid */}
      {isLoading ? (
        <div className="souvenirs-container grid accommodations-container">
          {Array.from({ length: 20 }).map((_, i) => (
            <div key={i} className="souvenir-card" style={{ height: 260, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
      ) : souvenirs.length === 0 ? (
        <EmptyState icon={Gift} title="Brak zakupów" description="Zmień kryteria filtrowania" />
      ) : souvenirsLayout === 'table' ? (
        <SouvenirsTable items={souvenirs} onRowClick={setSelected} />
      ) : (
        <div className="souvenirs-container grid accommodations-container">
          {souvenirs.map((s: any) => {
            const hasImage = !!(s.thumbnailPath || s.imagePath)
            const has3d = !!s.model3dPath
            const src3d = modelUrl(s.model3dPath)

            const flagEmoji = s.country ? getFlagEmoji(s.country) : ''

            return (
              <button
                key={s.id}
                className="souvenir-card accommodation-card accommodation-list-card"
                type="button"
                onClick={() => setSelected(s)}
              >
                <div className="souvenir-image accommodation-card-image" style={{ height: 140 }}>
                  {has3d && src3d ? (
                    <model-viewer
                      src={src3d}
                      alt={s.name}
                      auto-rotate=""
                      auto-rotate-delay="0"
                      rotation-per-second="25deg"
                      disable-zoom=""
                      interaction-prompt="none"
                      style={{ width: '100%', height: '100%', background: 'transparent', pointerEvents: 'none' }}
                    />
                  ) : hasImage ? (
                    <ImageWithFallback src={imgUrl(s.thumbnailPath ?? s.imagePath)} alt={s.name} />
                  ) : (
                    <div className="souvenir-image-placeholder">
                      <SouvenirIcon type={s.type} size={40} />
                    </div>
                  )}
                  {/* Type icon — top left */}
                  <div className="souvenir-category-badge" title={SOUVENIR_TYPES[s.type] ?? s.type}>
                    <SouvenirIcon type={s.type} size={16} />
                  </div>
                  {/* Country flag — top right */}
                  {flagEmoji && (
                    <div className="travel-card-flags accommodation-flag-badge" title={s.country}>
                      <div className="travel-card-flag-slot">
                        <span className={`travel-card-flag-emoji ${flagEmoji}`}></span>
                      </div>
                    </div>
                  )}
                  {has3d && (
                    <div style={{
                      position: 'absolute', bottom: 8, left: 8,
                      background: 'rgba(99,102,241,0.85)', color: 'white',
                      fontSize: '0.65rem', fontWeight: 800, letterSpacing: '0.06em',
                      padding: '3px 7px', borderRadius: 5, backdropFilter: 'blur(4px)',
                    }}>
                      3D
                    </div>
                  )}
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
