import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { expensesApi, travelsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { formatCurrency, formatDate } from '../utils/formatters'
import { EXPENSE_CATEGORIES } from '../config/constants'
import { CreditCard, MapPin, Calendar, Tag, Wallet, Search, Plane, Building2, UtensilsCrossed, Ticket, Gift, Bookmark, Briefcase, Car, Train, Bus, Ship, Bike, Calculator } from 'lucide-react'
import EmptyState from '../components/ui/EmptyState'
import Pagination from '../components/ui/Pagination'
import MediaImage from '../components/ui/MediaImage'
import { useEntityModal, entityFromExpense } from '../stores/entityModalStore'
import { useUIStore } from '../stores/uiStore'

// Detect transport subtype from expense name prefix and return clean display name
const TRANSPORT_PREFIXES: Array<{ prefix: string; type: string }> = [
  { prefix: 'Lot ',               type: 'flight' },
  { prefix: 'Taxi: ',             type: 'taxi' },
  { prefix: 'Taksówka: ',         type: 'taxi' },
  { prefix: 'Pociąg: ',           type: 'train' },
  { prefix: 'Autobus: ',          type: 'bus' },
  { prefix: 'Przejazd samochodem: ', type: 'car' },
  { prefix: 'Prom: ',             type: 'ferry' },
  { prefix: 'Metro: ',            type: 'metro' },
  { prefix: 'Tramwaj: ',          type: 'tram' },
  { prefix: 'Rower: ',            type: 'bicycle' },
  { prefix: 'Inne: ',             type: 'other' },
]

function parseTransportName(name: string): { type: string; displayName: string } {
  for (const { prefix, type } of TRANSPORT_PREFIXES) {
    if (name.startsWith(prefix)) return { type, displayName: name.slice(prefix.length) }
  }
  return { type: 'flight', displayName: name }
}

function ExpenseIcon({ category, name = '', size = 16 }: { category?: string; name?: string; size?: number }) {
  const p = { size }
  if (category === 'transport') {
    const { type } = parseTransportName(name)
    switch (type) {
      case 'flight':  return <Plane {...p} />
      case 'train': case 'metro': case 'tram': return <Train {...p} />
      case 'bus':     return <Bus {...p} />
      case 'ferry':   return <Ship {...p} />
      case 'bicycle': return <Bike {...p} />
      default:        return <Car {...p} />
    }
  }
  switch (category) {
    case 'zakwaterowanie': return <Building2 {...p} />
    case 'jedzenie':       return <UtensilsCrossed {...p} />
    case 'atrakcje':       return <Ticket {...p} />
    case 'zakupy': case 'pamiątki': return <Gift {...p} />
    case 'inne':           return <Bookmark {...p} />
    default:               return <CreditCard {...p} />
  }
}

// ── Expenses Table ───────────────────────────────────────────────────────────

function ExpensesTable({ items, travelsMap, onRowClick }: {
  items: any[]
  travelsMap: Record<string, any>
  onRowClick: (e: any) => void
}) {
  return (
    <div className="tab-table-container">
      <table className="tab-table">
        <thead>
          <tr>
            <th>Nazwa</th>
            <th>Kategoria</th>
            <th>Data</th>
            <th>Lokalizacja</th>
            <th>Podróż</th>
            <th style={{ textAlign: 'right' }}>Kwota</th>
          </tr>
        </thead>
        <tbody>
          {items.map((e: any) => {
            const cfg = EXPENSE_CATEGORIES[e.category]
            const color = cfg?.color ?? '#718096'
            const travel = travelsMap[String(e.travelId)]
            const displayName = e.category === 'transport' ? parseTransportName(e.name).displayName : e.name
            return (
              <tr key={e.id} onClick={() => onRowClick(e)} style={{ cursor: 'pointer' }}>
                <td style={{ fontWeight: 500 }}>
                  <span className="expense-table-name">
                    <MediaImage
                      sources={[e.thumbnailPath, e.imagePath]}
                      alt=""
                      className="expense-table-thumb"
                    />
                    {displayName}
                  </span>
                </td>
                <td>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.78rem', padding: '2px 8px', borderRadius: 99, background: `${color}22`, color }}>
                    <ExpenseIcon category={e.category} name={e.name} size={12} />
                    {cfg?.label ?? e.category}
                  </span>
                </td>
                <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{e.date ? formatDate(e.date) : '—'}</td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{e.location ?? '—'}</td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{travel?.name ?? '—'}</td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 600 }}>
                  {e.currency !== 'PLN' && e.amountPln ? formatCurrency(e.amountPln) : formatCurrency(e.amount, e.currency)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function ExpensesPage() {
  const openEntity = useEntityModal(s => s.openEntity)
  const showExpense = (e: any) => {
    const entity = entityFromExpense(e)
    if (entity) openEntity({ ...entity, travelId: e.travelId, travelName: travelsMap[String(e.travelId)]?.name })
  }
  const { expensesLayout } = useUIStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const page     = Number(searchParams.get('page') ?? 1)
  const category = searchParams.get('category') ?? undefined
  const travelId = searchParams.get('travel') ?? undefined
  const search   = searchParams.get('search') ?? undefined

  const { data: summary } = useQuery({
    queryKey: queryKeys.expenses.summary(),
    queryFn: expensesApi.summary,
  })

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.expenses.all({ page, category, search, travelId }),
    queryFn: () => expensesApi.list({ page, per_page: 48, category, search, travel_id: travelId }),
  })

  const { data: travelsList = [] } = useQuery({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })

  const travelsMap = Object.fromEntries(
    (travelsList as any[]).map((t: any) => [String(t.id), t])
  )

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
      prev.delete('search'); prev.delete('category'); prev.delete('travel'); prev.set('page', '1')
      return prev
    })
  }

  const pieData = summary
    ? Object.entries(summary.byCategory as Record<string, number>)
        .map(([cat, val]) => ({
          name: EXPENSE_CATEGORIES[cat]?.label ?? cat,
          value: Math.round(Number(val) * 100) / 100,
          color: EXPENSE_CATEGORIES[cat]?.color ?? '#a0aec0',
        }))
        .filter(d => d.value > 0)
        .sort((a, b) => b.value - a.value)
    : []

  const totalPie = pieData.reduce((s, d) => s + d.value, 0)
  const expenses = data?.items ?? []
  const hasFilters = !!(search || category || travelId)

  return (
    <div className="page-container accommodations-view">

      {/* Stats */}
      {summary && (
        <div className="global-stats accommodations-stats">
          <div className="stat-card gradient-primary">
            <div className="stat-emoji"><Wallet /></div>
            <div className="stat-content">
              <div className="stat-value">{formatCurrency(summary.totalPln)}</div>
              <div className="stat-label">PLN łącznie</div>
            </div>
          </div>
          <div className="stat-card gradient-secondary">
            <div className="stat-emoji"><CreditCard /></div>
            <div className="stat-content">
              <div className="stat-value">{summary.count ?? data?.total ?? 0}</div>
              <div className="stat-label">Transakcji</div>
            </div>
          </div>
          <div className="stat-card gradient-tertiary">
            <div className="stat-emoji"><Calculator /></div>
            <div className="stat-content">
              <div className="stat-value">{formatCurrency(summary.avgPerTransaction ?? 0)}</div>
              <div className="stat-label">PLN średnio</div>
            </div>
          </div>
          <div className="stat-card gradient-quaternary">
            <div className="stat-emoji"><Calendar /></div>
            <div className="stat-content">
              <div className="stat-value">{formatCurrency(summary.avgPerDay ?? 0)}</div>
              <div className="stat-label">PLN/dzień</div>
            </div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="filter-panel">
        <div className="filter-row">
          <div className="filter-group">
            <label><Search size={12} /> Szukaj</label>
            <input
              type="text"
              value={search ?? ''}
              onChange={e => setFilter('search', e.target.value)}
              placeholder="Nazwa wydatku..."
              className="filter-select"
            />
          </div>
          <div className="filter-group">
            <label><Tag size={12} /> Kategoria</label>
            <select value={category ?? ''} onChange={e => setFilter('category', e.target.value)} className="filter-select">
              <option value="">Wszystkie kategorie</option>
              {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </div>
          <div className="filter-group">
            <label><Plane size={12} /> Podróż</label>
            <select value={travelId ?? ''} onChange={e => setFilter('travel', e.target.value)} className="filter-select">
              <option value="">Wszystkie podróże</option>
              {(travelsList as any[]).map((t: any) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
          {hasFilters && (
            <button className="filter-clear-btn accommodations-reset" type="button" onClick={resetFilters}>Wyczyść</button>
          )}
        </div>
      </div>

      {/* Pie chart */}
      {pieData.length > 0 && (
        <div className="stats-row" style={{ marginBottom: '1.5rem' }}>
          <div className="stats-card">
            <h3 className="stats-card-title">Podział wg kategorii</h3>
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie data={pieData} cx="50%" cy="50%" outerRadius={75} dataKey="value">
                  {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                </Pie>
                <Tooltip formatter={(value) => formatCurrency(value as number)} />
              </PieChart>
            </ResponsiveContainer>
            <div className="stats-legend">
              {pieData.map(d => (
                <span key={d.name} className="stats-legend-item">
                  <span className="stats-legend-dot" style={{ background: d.color }} />
                  {d.name}
                </span>
              ))}
            </div>
          </div>

          <div className="stats-card">
            <h3 className="stats-card-title">Rozkład wydatków</h3>
            <div className="breakdown-list">
              {pieData.map(d => {
                const pct = totalPie > 0 ? (d.value / totalPie * 100) : 0
                return (
                  <div key={d.name} className="breakdown-item">
                    <div className="breakdown-row">
                      <span style={{ width: 14, height: 14, borderRadius: '50%', background: d.color, display: 'inline-block', flexShrink: 0 }} />
                      <span className="breakdown-name">{d.name}</span>
                      <span className="breakdown-pct">{pct.toFixed(1)}%</span>
                      <span className="breakdown-amount">{formatCurrency(d.value)}</span>
                    </div>
                    <div className="breakdown-bar">
                      <div className="breakdown-fill" style={{ width: `${pct}%`, background: d.color }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Grid */}
      {isLoading ? (
        <div className="transport-grid">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="transport-card" style={{ height: 160, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
      ) : expenses.length === 0 ? (
        <EmptyState icon={CreditCard} title="Brak wydatków" description="Zmień kryteria filtrowania" />
      ) : expensesLayout === 'table' ? (
        <ExpensesTable items={expenses} travelsMap={travelsMap} onRowClick={showExpense} />
      ) : (
        <div className="transport-grid">
          {expenses.map((e: any) => {
            const cfg = EXPENSE_CATEGORIES[e.category]
            const travel = travelsMap[String(e.travelId)]
            const color = cfg?.color ?? '#718096'
            const displayName = e.category === 'transport'
              ? parseTransportName(e.name).displayName
              : e.name
            return (
              <div key={e.id} className="transport-card" onClick={() => showExpense(e)} style={{ cursor: 'pointer' }}>
                <div className="transport-card-header" style={{ '--tone': color } as React.CSSProperties}>
                  <div className="transport-card-icon">
                    <ExpenseIcon category={e.category} name={e.name} size={16} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="transport-card-travel-name">
                      {e.currency !== 'PLN' && e.amountPln ? formatCurrency(e.amountPln) : formatCurrency(e.amount, e.currency)}
                    </div>
                    {e.currency !== 'PLN' && e.amountPln && (
                      <div style={{ fontSize: '0.7rem', opacity: 0.8, marginTop: 1 }}>≈ {formatCurrency(e.amount, e.currency)}</div>
                    )}
                  </div>
                </div>
                {(e.thumbnailPath || e.imagePath) && (
                  <MediaImage
                    sources={[e.thumbnailPath, e.imagePath]}
                    alt={displayName}
                    className="expense-card-image"
                    loading="lazy"
                  />
                )}
                <div className="transport-card-body">
                  <div className="transport-card-title">{displayName}</div>
                  <div className="transport-card-meta">
                    {e.date && <span><Calendar size={11} /> {formatDate(e.date)}</span>}
                    {e.location && <span style={{ gridColumn: '1 / -1', justifyContent: 'center' }}><MapPin size={11} /> {e.location}</span>}
                    {travel && <span><Briefcase size={11} /> {travel.name}</span>}
                  </div>
                  <div className="transport-card-footer">
                    <span style={{
                      fontSize: '0.7rem', fontWeight: 600, padding: '2px 8px',
                      borderRadius: 99, background: `${color}18`, color,
                      border: `1px solid ${color}44`,
                    }}>
                      {cfg?.label ?? e.category}
                    </span>
                  </div>
                </div>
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
