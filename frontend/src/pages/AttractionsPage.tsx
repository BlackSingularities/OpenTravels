import { useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Star, MapPin, CreditCard, Calendar, Landmark, ShoppingBag, Briefcase, Trash2, Link2, Search, Tag } from 'lucide-react'
import { expenseItemsApi } from '../api/index'
import { editorApi } from '../api/editor'
import { confirm } from '../components/ui/confirm'
import { queryKeys } from '../config/queryKeys'
import { formatDate, formatPriceWithPln } from '../utils/formatters'
import EmptyState from '../components/ui/EmptyState'
import Pagination from '../components/ui/Pagination'
import { useUIStore } from '../stores/uiStore'
import { getLinkedTransports } from '../utils/linkedTransports'
import { useEntityModal } from '../stores/entityModalStore'
import { ItemIcon, categoryLabel, itemColor, type Kind } from '../components/expenses/ExpenseItemModal'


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
  const { openEntity, closeEntity } = useEntityModal()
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

  const showItem = (item: any) => openEntity({ kind: item.kind === 'purchase' ? 'purchase' : 'activity', record: item, onDelete: handleDelete })
  const handleDelete = async (item: any) => {
    if (!item.id) return
    if (!(await confirm(`Usunąć "${item.name}"?`))) return
    try {
      await editorApi.deleteExpenseItem(item.id)
      closeEntity()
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
        <ItemsTable items={items} onRowClick={showItem} />
      ) : (
        <div className="transport-grid">
          {items.map((item: any, i: number) => {
            const color = itemColor(item)
            return (
              <div key={item.id ?? i} className="transport-card" style={{ cursor: 'pointer', position: 'relative' }}>
                <div className="transport-card-header" style={{ '--tone': color } as React.CSSProperties}
                  onClick={() => showItem(item)}>
                  <div className="transport-card-icon">
                    <ItemIcon kind={item.kind} category={item.category} size={16} />
                  </div>
                  <span className="transport-card-travel-name">{item.name}</span>
                  {item.kind === 'activity' && getLinkedTransports(item).length > 0 && (
                    <Link2 size={12} style={{ marginLeft: 'auto', opacity: 0.8 }} aria-label="Powiązany transport" />
                  )}
                </div>
                <div className="transport-card-body" onClick={() => showItem(item)}>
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

    </div>
  )
}
