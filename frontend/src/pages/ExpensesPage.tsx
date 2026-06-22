import { useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams, Link } from 'react-router-dom'
import { expensesApi, travelsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { formatCurrency, formatDate } from '../utils/formatters'
import { EXPENSE_CATEGORIES } from '../config/constants'
import { CreditCard, MapPin, Calendar, X, Tag, Wallet, Search, Plane } from 'lucide-react'
import EmptyState from '../components/ui/EmptyState'
import Pagination from '../components/ui/Pagination'

const CATEGORY_ICONS: Record<string, string> = {
  transport: '✈️',
  zakwaterowanie: '🏨',
  jedzenie: '🍽️',
  atrakcje: '🎭',
  'pamiątki': '🎁',
  inne: '🔖',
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

// ── Expense Modal ─────────────────────────────────────────────────────────────

function ExpenseModal({ expense, travelName, travelId, onClose }: {
  expense: any
  travelName: string
  travelId: any
  onClose: () => void
}) {
  const cfg = EXPENSE_CATEGORIES[expense.category]
  const icon = CATEGORY_ICONS[expense.category] ?? '💳'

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
          <div className="expense-modal-icon" style={{ fontSize: '1.8rem', lineHeight: 1, background: `${cfg?.color ?? '#718096'}22`, border: `2px solid ${cfg?.color ?? '#718096'}66` }}>
            {icon}
          </div>
          <div className="expense-modal-title-section">
            <h3 className="expense-modal-title">{expense.name}</h3>
            <div className="expense-modal-amount" style={{ color: cfg?.color ?? 'var(--accent-primary)' }}>
              {formatCurrency(expense.amount, expense.currency)}
              {expense.currency !== 'PLN' && expense.amountPln && (
                <span style={{ opacity: 0.65, fontSize: '0.82rem', marginLeft: 6, fontWeight: 600 }}>
                  ({formatCurrency(expense.amountPln)})
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="expense-modal-body">
          <div className="expense-modal-section">
            <div className="expense-modal-grid">
              {field('Kategoria', cfg?.label ?? expense.category, <Tag size={12} />)}
              {field('Data', expense.date ? formatDate(expense.date) : null, <Calendar size={12} />)}
              {field('Lokalizacja', expense.location, <MapPin size={12} />)}
              {field('Metoda płatności', expense.paymentMethod, <Wallet size={12} />)}
            </div>
          </div>

          {expense.description && (
            <div className="expense-modal-section">
              <div className="expense-modal-description">{expense.description}</div>
            </div>
          )}

          {travelName && (
            <div className="expense-modal-section">
              <div className="expense-modal-links">
                <Link
                  to={`/travel/${travelId}`}
                  className="expense-modal-link"
                  onClick={onClose}
                >
                  <Plane size={18} />
                  <div>
                    <div className="font-weight-600">{travelName}</div>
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

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function ExpensesPage() {
  const [selected, setSelected] = useState<any>(null)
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
    queryKey: queryKeys.expenses.all({ page, category, search }),
    queryFn: () => expensesApi.list({ page, per_page: 48, category, search }),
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
          icon: CATEGORY_ICONS[cat] ?? '💳',
        }))
        .filter(d => d.value > 0)
        .sort((a, b) => b.value - a.value)
    : []

  const totalPie = pieData.reduce((s, d) => s + d.value, 0)
  const expenses = data?.items ?? []
  const hasFilters = !!(search || category || travelId)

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

      {/* Stats */}
      {summary && (
        <div className="global-stats accommodations-stats">
          <div className="stat-card gradient-primary">
            <div className="stat-emoji">💰</div>
            <div className="stat-content">
              <div className="stat-value">{formatCurrency(summary.totalPln)}</div>
              <div className="stat-label">PLN łącznie</div>
            </div>
          </div>
          <div className="stat-card gradient-secondary">
            <div className="stat-emoji">🧾</div>
            <div className="stat-content">
              <div className="stat-value">{summary.count ?? data?.total ?? 0}</div>
              <div className="stat-label">Transakcji</div>
            </div>
          </div>
          <div className="stat-card gradient-tertiary">
            <div className="stat-emoji">🧮</div>
            <div className="stat-content">
              <div className="stat-value">{formatCurrency(summary.avgPerTransaction ?? 0)}</div>
              <div className="stat-label">PLN średnio</div>
            </div>
          </div>
          <div className="stat-card gradient-quaternary">
            <div className="stat-emoji">📅</div>
            <div className="stat-content">
              <div className="stat-value">{formatCurrency(summary.avgPerDay ?? 0)}</div>
              <div className="stat-label">PLN/dzień</div>
            </div>
          </div>
        </div>
      )}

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
                      <span style={{ fontSize: '1rem' }}>{d.icon}</span>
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
        <div className="souvenirs-container grid accommodations-container">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="souvenir-card accommodation-card" style={{ height: 160, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
      ) : expenses.length === 0 ? (
        <EmptyState icon={CreditCard} title="Brak wydatków" description="Zmień kryteria filtrowania" />
      ) : (
        <div className="souvenirs-container grid accommodations-container">
          {expenses.map((e: any) => {
            const cfg = EXPENSE_CATEGORIES[e.category]
            const icon = CATEGORY_ICONS[e.category] ?? '💳'
            const travel = travelsMap[String(e.travelId)]
            return (
              <button
                key={e.id}
                className="souvenir-card accommodation-card accommodation-list-card"
                type="button"
                onClick={() => setSelected(e)}
              >
                {/* kolorowy header jak w oryginalnym expense-card */}
                <div
                  className="souvenir-image accommodation-card-image"
                  style={{
                    background: `linear-gradient(135deg, ${cfg?.color ?? '#718096'}, ${cfg?.color ?? '#718096'}bb)`,
                    display: 'flex', flexDirection: 'column',
                    alignItems: 'center', justifyContent: 'center', gap: 6,
                  }}
                >
                  <span style={{ fontSize: '2.2rem', lineHeight: 1 }}>{icon}</span>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'rgba(255,255,255,0.9)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                    {cfg?.label ?? e.category}
                  </span>
                </div>

                <div className="souvenir-content">
                  <h3 className="souvenir-name">{e.name}</h3>

                  <div className="souvenir-meta">
                    {e.date && <><Calendar size={12} /><span>{formatDate(e.date)}</span></>}
                  </div>

                  {e.location && (
                    <div className="souvenir-meta">
                      <MapPin size={12} /><span>{e.location}</span>
                    </div>
                  )}

                  <div className="souvenir-footer" style={{ marginTop: 'auto' }}>
                    <div className="souvenir-price">
                      {formatCurrency(e.amount, e.currency)}
                      {e.currency !== 'PLN' && e.amountPln && (
                        <span style={{ fontSize: '0.75rem', fontWeight: 500, opacity: 0.65, marginLeft: 4 }}>
                          ({formatCurrency(e.amountPln)})
                        </span>
                      )}
                    </div>
                  </div>

                  {travel && (
                    <div className="souvenir-travel-link">
                      <Plane size={14} />
                      {travel.name}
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

      {selected && (
        <ExpenseModal
          expense={selected}
          travelName={travelsMap[String(selected.travelId)]?.name ?? ''}
          travelId={selected.travelId}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
