import { useState, useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams, Link } from 'react-router-dom'
import {
  Star, Gift, MapPin, CreditCard, X, Calendar, Store, Users, Maximize2,
  Landmark, Utensils, ShoppingBag, Trees, Building2, Music2, Dumbbell, Pin,
  Briefcase, Trash2, Link2, Search, Tag, FileText,
  Magnet, Stamp, Trophy, Shirt, UtensilsCrossed, Diamond, Heart, Palette, Wine,
} from 'lucide-react'
import { expenseItemsApi } from '../api/index'
import { editorApi } from '../api/editor'
import { confirm } from '../components/ui/confirm'
import { queryKeys } from '../config/queryKeys'
import { formatDate, formatPriceWithPln } from '../utils/formatters'
import { ATTRACTION_SUBCATEGORY_LABELS, purchaseCategoryLabel } from '../config/constants'
import { imgUrl, modelUrl } from '../utils/imageUrl'
import EmptyState from '../components/ui/EmptyState'
import Pagination from '../components/ui/Pagination'
import MarkdownText from '../components/ui/MarkdownText'
import AppModal from '../components/ui/AppModal'
import { useUIStore } from '../stores/uiStore'
import { getLinkedTransports } from '../utils/linkedTransports'
import { getFlagEmoji } from '../utils/countryFlags'

type Kind = 'activity' | 'purchase'

const ACTIVITY_COLORS: Record<string, string> = {
  atrakcje:   '#d69e2e',
  jedzenie:   '#38a169',
  zakupy:     '#9f7aea',
  natura:     '#2f855a',
  nocleg:     '#3182ce',
  rozrywka:   '#e53e3e',
  sport:      '#ed8936',
  inne:       '#718096',
}
const PURCHASE_COLOR = '#9f7aea'

function isPdfFile(name: string): boolean {
  return name.toLowerCase().split('?')[0].endsWith('.pdf')
}

function ItemIcon({ kind, category, size = 16 }: { kind: Kind; category?: string; size?: number }) {
  const p = { size }
  if (kind === 'purchase') {
    switch ((category ?? '').toLowerCase()) {
      case 'magnesy': case 'magnet':                        return <Magnet {...p} />
      case 'pocztówki': case 'postcards':                   return <Stamp {...p} />
      case 'figurki': case 'figurine': case 'figurka':      return <Trophy {...p} />
      case 'tkaniny': case 'odzież': case 'clothing': case 'koszulka': return <Shirt {...p} />
      case 'jedzenie': case 'food':                         return <UtensilsCrossed {...p} />
      case 'akcesoria': case 'accessory': case 'biżuteria':  return <Diamond {...p} />
      case 'pluszak': case 'toy':                           return <Heart {...p} />
      case 'sztuka': case 'art':                            return <Palette {...p} />
      case 'alkohol':                                       return <Wine {...p} />
      case 'wiza':                                          return <Stamp {...p} />
      default:                                              return <Gift {...p} />
    }
  }
  switch (category) {
    case 'atrakcje': case 'Atrakcja': return <Landmark {...p} />
    case 'jedzenie': case 'Restauracja': return <Utensils {...p} />
    case 'zakupy': return <ShoppingBag {...p} />
    case 'natura': case 'Natura': return <Trees {...p} />
    case 'nocleg': return <Building2 {...p} />
    case 'rozrywka': case 'Kultura': return <Music2 {...p} />
    case 'sport': case 'Sport': return <Dumbbell {...p} />
    default: return <Pin {...p} />
  }
}

function itemColor(item: any): string {
  if (item.kind === 'purchase') return PURCHASE_COLOR
  return ACTIVITY_COLORS[item.category] ?? '#718096'
}

function categoryLabel(item: any): string {
  if (item.kind === 'purchase') return purchaseCategoryLabel(item.category)
  return item.category ? item.category.charAt(0).toUpperCase() + item.category.slice(1) : ''
}

// ── Unified detail modal ───────────────────────────────────────────────────────

function ItemMedia({ item, fullscreen = false }: { item: any; fullscreen?: boolean }) {
  const src3d = modelUrl(item.model3dPath)
  const srcImg = imgUrl(item.imagePath)
  if (src3d) {
    return (
      <model-viewer
        src={src3d} alt={item.name} auto-rotate="" camera-controls=""
        style={{ width: '100%', height: fullscreen ? '100%' : 420, background: 'transparent', display: 'block' }}
      />
    )
  }
  if (srcImg) {
    return <img src={srcImg} alt={item.name} style={{ width: '100%', height: fullscreen ? '100%' : 420, objectFit: fullscreen ? 'contain' : 'cover', display: 'block' }} />
  }
  return null
}

function ItemModal({ item, onClose, onDelete }: { item: any; onClose: () => void; onDelete: (item: any) => void }) {
  const [fullscreen, setFullscreen] = useState(false)
  const subcategoryLabel = item.subcategory ? (ATTRACTION_SUBCATEGORY_LABELS[item.subcategory] ?? item.subcategory) : ''
  const photoItems = Array.isArray(item.photoItems) ? item.photoItems : []
  const photoUrls = Array.isArray(item.photoUrls) ? item.photoUrls : []
  const modalPhotos = [
    ...photoItems.map((photo: any) => {
      const src = imgUrl(photo.thumbnailPath || photo.imagePath || photo.url)
      return { src, alt: photo.description || photo.filename || item.name, isPdf: isPdfFile(photo.filename || photo.imagePath || photo.url || '') }
    }),
    ...photoUrls.map((url: string) => ({ src: imgUrl(url), alt: item.name, isPdf: isPdfFile(url) })),
  ].filter(p => p.src)
  const hasMedia = item.kind === 'purchase' && !!(item.model3dPath || item.imagePath)
  const is3d = !!item.model3dPath
  const flagEmoji = item.country ? getFlagEmoji(item.country) : ''
  const linkedTransports = item.kind === 'activity' ? getLinkedTransports(item) : []

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape' && fullscreen) setFullscreen(false) }
    if (!fullscreen) return
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [fullscreen])

  return (
    <>
      <AppModal
        onClose={onClose}
        closeOnEscape={!fullscreen}
        maxWidth={620}
        title={item.name}
        subtitle={[categoryLabel(item), subcategoryLabel, is3d ? 'Model 3D' : '', flagEmoji ? item.country : ''].filter(Boolean).join(' · ')}
        icon={<ItemIcon kind={item.kind} category={item.category} size={22} />}
        bodyClassName="expense-modal-body app-modal-media-body"
      >
        {hasMedia && (
          <div style={{ position: 'relative', background: 'var(--bg-secondary)' }}>
            <ItemMedia item={item} />
            <button
              type="button" onClick={() => setFullscreen(true)} title={is3d ? 'Pełny ekran 3D' : 'Pełny ekran'}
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
          {item.id && item.travelId && (
            <button
              type="button" title="Usuń" onClick={() => onDelete(item)}
              style={{
                position: 'absolute', top: '1rem', right: '3.5rem',
                width: 34, height: 34, border: 'none', borderRadius: 8,
                background: 'var(--bg-secondary)', color: 'var(--color-danger, #e53e3e)',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Trash2 size={15} />
            </button>
          )}

          {item.description && item.description !== item.name && (
            <div className="expense-modal-section"><MarkdownText className="expense-modal-description" text={item.description} /></div>
          )}
          {item.notes && (
            <div className="expense-modal-section"><MarkdownText className="expense-modal-description" text={item.notes} /></div>
          )}

          <div className="expense-modal-section">
            <div className="expense-modal-grid">
              {item.date && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><Calendar size={12} />Data</div>
                  <div className="expense-modal-field-value">{formatDate(item.date)}</div>
                </div>
              )}
              {item.location && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><MapPin size={12} />Lokalizacja</div>
                  <div className="expense-modal-field-value">{item.location}</div>
                </div>
              )}
              {item.kind === 'activity' && item.address && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><MapPin size={12} />Adres</div>
                  <div className="expense-modal-field-value">{item.address}</div>
                </div>
              )}
              {item.price > 0 && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><CreditCard size={12} />Cena</div>
                  <div className="expense-modal-field-value">{formatPriceWithPln(item.price, item.currency, item.pricePln)}</div>
                </div>
              )}
              {item.kind === 'purchase' && item.shop && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><Store size={12} />Sklep</div>
                  <div className="expense-modal-field-value">{item.shop}</div>
                </div>
              )}
              {item.country && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><MapPin size={12} />Kraj</div>
                  <div className="expense-modal-field-value">{item.country}</div>
                </div>
              )}
              {item.kind === 'purchase' && item.recipient && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><Users size={12} />Dla osoby</div>
                  <div className="expense-modal-field-value">{item.recipient}</div>
                </div>
              )}
            </div>
          </div>

          {modalPhotos.length > 0 && (
            <div className="expense-modal-section">
              <div className="activity-modal-photos">
                {modalPhotos.map((photo, index) => (
                  <a key={`${photo.src}-${index}`} href={photo.src} target="_blank" rel="noreferrer"
                    className={`activity-modal-photo${photo.isPdf ? ' activity-modal-photo-pdf' : ''}`}
                    title={photo.isPdf ? photo.alt : undefined}>
                    {photo.isPdf ? (
                      <>
                        <iframe src={`${photo.src}#toolbar=0&navpanes=0&view=FitH`} title={photo.alt} />
                        <span className="activity-modal-photo-pdf-badge"><FileText size={11} />PDF</span>
                      </>
                    ) : <img src={photo.src} alt={photo.alt} loading="lazy" />}
                  </a>
                ))}
              </div>
            </div>
          )}

          {linkedTransports.length > 0 && (
            <div className="expense-modal-section">
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: '0.875rem', color: 'var(--text-secondary)', padding: '6px 0' }}>
                <Link2 size={14} style={{ marginTop: 3, flexShrink: 0 }} />
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {linkedTransports.length === 1 ? 'Transport:' : `Transporty (${linkedTransports.length}):`}
                  </strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                    {linkedTransports.map((t, i) => (
                      <Link key={t.id || i} to={`/transport?openId=${encodeURIComponent(t.id)}`} onClick={onClose}
                        style={{ color: 'var(--accent-primary)', textDecoration: 'underline' }}>
                        {t.label || 'Transport'}
                      </Link>
                    ))}
                  </div>
                  {item.sharedCost && <span style={{ fontSize: '0.78rem', color: '#38a169' }}>· koszt wspólny</span>}
                </div>
              </div>
            </div>
          )}

          {item.travelName && (
            <div className="expense-modal-section">
              <div className="expense-modal-links">
                {item.travelId ? (
                  <Link to={`/travel/${item.travelId}`} className="expense-modal-link" onClick={onClose}>
                    <Briefcase size={18} />
                    <div>
                      <div className="font-weight-600">{item.travelName}</div>
                      <div className="font-size-0-75">Kliknij, aby przejść do podróży</div>
                    </div>
                  </Link>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                    <Briefcase size={16} /> {item.travelName}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </AppModal>

      {fullscreen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 20000, background: 'rgba(0,0,0,0.95)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onClick={e => { if (e.target === e.currentTarget) setFullscreen(false) }}
        >
          <button type="button" onClick={() => setFullscreen(false)}
            style={{ position: 'absolute', top: 16, right: 16, zIndex: 20001, background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: 8, color: 'white', cursor: 'pointer', padding: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={22} />
          </button>
          <div style={{ width: '100vw', height: '100vh' }}>
            <ItemMedia item={item} fullscreen />
          </div>
        </div>
      )}
    </>
  )
}

// ── Table ─────────────────────────────────────────────────────────────────────

function ItemsTable({ items, onRowClick }: { items: any[]; onRowClick: (item: any) => void }) {
  return (
    <div className="tab-table-container">
      <table className="tab-table">
        <thead>
          <tr>
            <th>Rodzaj</th>
            <th>Nazwa</th>
            <th>Kategoria</th>
            <th>Lokalizacja</th>
            <th>Data</th>
            <th style={{ textAlign: 'right' }}>Cena</th>
            <th>Podróż</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item: any, i: number) => {
            const color = itemColor(item)
            return (
              <tr key={item.id ?? i} onClick={() => onRowClick(item)} style={{ cursor: 'pointer' }}>
                <td>{item.kind === 'activity' ? '' : ''}</td>
                <td style={{ fontWeight: 500 }}>{item.name}</td>
                <td>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.78rem', padding: '2px 8px', borderRadius: 99, background: `${color}22`, color }}>
                    <ItemIcon kind={item.kind} category={item.category} size={12} />
                    {categoryLabel(item) || '—'}
                  </span>
                </td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{[item.location, item.country].filter(Boolean).join(' · ') || '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{item.date ? formatDate(item.date) : '—'}</td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {item.price > 0 ? formatPriceWithPln(item.price, item.currency, item.pricePln) : '—'}
                </td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{item.travelName ?? '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AttractionsPage() {
  const [selected, setSelected] = useState<any>(null)
  const { attractionsLayout } = useUIStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const page     = Number(searchParams.get('page') ?? 1)
  const kind     = (searchParams.get('kind') ?? undefined) as Kind | undefined
  const category = searchParams.get('category') ?? undefined
  const search   = searchParams.get('search') ?? undefined

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.expenseItems.all({ page, kind, category, search }),
    queryFn: () => expenseItemsApi.list({ page, per_page: 60, kind, category, search }),
  })

  const { data: meta } = useQuery({
    queryKey: queryKeys.expenseItems.meta(),
    queryFn: expenseItemsApi.meta,
  })

  const handleDelete = async (item: any) => {
    if (!item.id) return
    if (!(await confirm(`Usunąć "${item.name}"?`))) return
    try {
      await editorApi.deleteExpenseItem(item.id)
      setSelected(null)
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenseItems.all() })
      if (item.travelId) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(item.travelId) })
        void queryClient.invalidateQueries({ queryKey: queryKeys.travels.expenseItems(item.travelId) })
        void queryClient.invalidateQueries({ queryKey: queryKeys.travels.expenses(item.travelId) })
      }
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

  const items = data?.items ?? []
  const hasFilters = !!(search || category || kind)

  const stats = useMemo(() => {
    const totalPln = items.reduce((sum: number, p: any) => sum + (Number(p.pricePln) || (p.currency === 'PLN' ? Number(p.price) : 0)), 0)
    const countries = new Set(items.map((p: any) => p.country).filter(Boolean)).size
    const trips = new Set(items.map((p: any) => p.travelId).filter(Boolean)).size
    const activitiesCount = items.filter((p: any) => p.kind === 'activity').length
    const purchasesCount = items.filter((p: any) => p.kind === 'purchase').length
    return { totalPln, countries, trips, activitiesCount, purchasesCount }
  }, [items])

  return (
    <div className="page-container accommodations-view">

      {/* Stats */}
      <div className="global-stats accommodations-stats">
        <div className="stat-card gradient-primary">
          <div className="stat-emoji"><MapPin /></div>
          <div className="stat-content">
            <div className="stat-value">{stats.activitiesCount}</div>
            <div className="stat-label">Aktywności</div>
          </div>
        </div>
        <div className="stat-card gradient-secondary">
          <div className="stat-emoji"><ShoppingBag /></div>
          <div className="stat-content">
            <div className="stat-value">{stats.purchasesCount}</div>
            <div className="stat-label">Zakupów</div>
          </div>
        </div>
        <div className="stat-card gradient-tertiary">
          <div className="stat-emoji"><Tag /></div>
          <div className="stat-content">
            <div className="stat-value">{meta?.categories?.length ?? 0}</div>
            <div className="stat-label">Kategorii</div>
          </div>
        </div>
        <div className="stat-card gradient-quaternary">
          <div className="stat-emoji"><CreditCard /></div>
          <div className="stat-content">
            <div className="stat-value">{Math.round(stats.totalPln).toLocaleString('pl-PL')}</div>
            <div className="stat-label">PLN wydano</div>
          </div>
        </div>
        <div className="stat-card gradient-quinary">
          <div className="stat-emoji"><Landmark /></div>
          <div className="stat-content">
            <div className="stat-value">{stats.countries}</div>
            <div className="stat-label">Krajów</div>
          </div>
        </div>
        <div className="stat-card gradient-senary">
          <div className="stat-emoji"><Briefcase /></div>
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
            <label>Rodzaj</label>
            <select value={kind ?? ''} onChange={e => setFilter('kind', e.target.value)} className="filter-select">
              <option value="">Wszystkie</option>
              <option value="activity">Aktywności</option>
              <option value="purchase">Zakupy</option>
            </select>
          </div>
          <div className="filter-group">
            <label><Search size={12} /> Szukaj</label>
            <input
              type="text" value={search ?? ''} onChange={e => setFilter('search', e.target.value)}
              placeholder="Nazwa..." className="filter-select"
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
          {hasFilters && (
            <button className="filter-clear-btn accommodations-reset" type="button" onClick={() => {
              setFilter('search', ''); setFilter('category', ''); setFilter('kind', '')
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
      ) : items.length === 0 ? (
        <EmptyState icon={Star} title="Brak wydatków" description="Zmień kryteria filtrowania" />
      ) : attractionsLayout === 'table' ? (
        <ItemsTable items={items} onRowClick={setSelected} />
      ) : (
        <div className="transport-grid">
          {items.map((item: any, i: number) => {
            const color = itemColor(item)
            return (
              <div key={item.id ?? i} className="transport-card" style={{ cursor: 'pointer', position: 'relative' }}>
                <div className="transport-card-header" style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)` }}
                  onClick={() => setSelected(item)}>
                  <div className="transport-card-icon">
                    <ItemIcon kind={item.kind} category={item.category} size={16} />
                  </div>
                  <span className="transport-card-travel-name">{item.name}</span>
                  {item.kind === 'activity' && getLinkedTransports(item).length > 0 && (
                    <Link2 size={12} style={{ marginLeft: 'auto', opacity: 0.8 }} aria-label="Powiązany transport" />
                  )}
                </div>
                <div className="transport-card-body" onClick={() => setSelected(item)}>
                  <div className="transport-card-meta">
                    {item.location && <span><MapPin size={11} /> {item.location}</span>}
                    {item.date && <span><Calendar size={11} /> {formatDate(item.date)}</span>}
                    {item.travelName && <span><Briefcase size={11} /> {item.travelName}</span>}
                  </div>
                  <div className="transport-card-footer">
                    <span style={{
                      fontSize: '0.7rem', fontWeight: 600, padding: '2px 8px',
                      borderRadius: 99, background: `${color}18`, color,
                      border: `1px solid ${color}44`,
                    }}>
                      {categoryLabel(item)}
                    </span>
                    {item.price > 0 && (
                      <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 3 }}>
                        <CreditCard size={11} /> {formatPriceWithPln(item.price, item.currency, item.pricePln)}
                        {item.sharedCost && <span title="Koszt wspólny z transportem" style={{ color: '#38a169' }}>·shared</span>}
                      </span>
                    )}
                  </div>
                </div>
                {item.id && (
                  <button
                    type="button" title="Usuń"
                    onClick={e => { e.stopPropagation(); handleDelete(item) }}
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

      {selected && <ItemModal item={selected} onClose={() => setSelected(null)} onDelete={handleDelete} />}
    </div>
  )
}
