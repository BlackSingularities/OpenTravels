import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams, Link } from 'react-router-dom'
import { expensesApi, travelsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { formatCurrency, formatDate } from '../utils/formatters'
import { EXPENSE_CATEGORIES } from '../config/constants'
import { CreditCard, MapPin, Calendar, X, Tag, Wallet } from 'lucide-react'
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

// ── Expense Modal ────────────────────────────────────────────────────────────

function ExpenseModal({ expense, travelName, travelId, onClose }: {
  expense: any
  travelName: string
  travelId: any
  onClose: () => void
}) {
  const cfg = EXPENSE_CATEGORIES[expense.category]
  const icon = CATEGORY_ICONS[expense.category] ?? '💳'

  return (
    <div className="detail-modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="detail-modal">
        <div className="detail-modal-header" style={{ background: `linear-gradient(135deg, ${cfg?.color ?? '#718096'}, ${cfg?.color ?? '#718096'}cc)` }}>
          <div className="detail-modal-header-icon" style={{ fontSize: '1.4rem', lineHeight: 1 }}>
            {icon}
          </div>
          <div className="detail-modal-header-info">
            <div className="detail-modal-type">{cfg?.label ?? expense.category}</div>
            <div className="detail-modal-route">{expense.name}</div>
            <div className="detail-modal-subtitle" style={{ fontWeight: 700, fontSize: '1rem', opacity: 1 }}>
              {formatCurrency(expense.amount, expense.currency)}
              {expense.currency !== 'PLN' && expense.amountPln && (
                <span style={{ opacity: 0.7, fontSize: '0.8rem', marginLeft: 6 }}>
                  ({formatCurrency(expense.amountPln)})
                </span>
              )}
            </div>
          </div>
          <button className="detail-modal-close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="detail-modal-body">
          <div className="detail-fields-grid">
            {expense.date && (
              <div className="detail-field">
                <div className="detail-field-label"><Calendar size={10} /> Data</div>
                <div className="detail-field-value">{formatDate(expense.date)}</div>
              </div>
            )}
            {expense.location && (
              <div className="detail-field">
                <div className="detail-field-label"><MapPin size={10} /> Lokalizacja</div>
                <div className="detail-field-value">{expense.location}</div>
              </div>
            )}
            {expense.category && (
              <div className="detail-field">
                <div className="detail-field-label"><Tag size={10} /> Kategoria</div>
                <div className="detail-field-value">{cfg?.label ?? expense.category}</div>
              </div>
            )}
            {expense.paymentMethod && (
              <div className="detail-field">
                <div className="detail-field-label"><Wallet size={10} /> Płatność</div>
                <div className="detail-field-value">{expense.paymentMethod}</div>
              </div>
            )}
          </div>
          {expense.description && (
            <div className="detail-notes">{expense.description}</div>
          )}
          {travelName && (
            <div className="detail-modal-section">
              <div className="detail-field">
                <div className="detail-field-label">Podróż</div>
                <div className="detail-field-value">
                  {travelId
                    ? <Link to={`/travel/${travelId}`} className="acc-page-travel-link" onClick={onClose}>{travelName}</Link>
                    : travelName}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function ExpensesPage() {
  const [selected, setSelected] = useState<any>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const page     = Number(searchParams.get('page') ?? 1)
  const category = searchParams.get('category') ?? undefined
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

  const pieData = summary
    ? Object.entries(summary.byCategory as Record<string, number>)
        .map(([cat, val]) => ({
          name: EXPENSE_CATEGORIES[cat]?.label ?? cat,
          value: Math.round(Number(val) * 100) / 100,
          color: EXPENSE_CATEGORIES[cat]?.color ?? '#a0aec0',
        }))
        .filter(d => d.value > 0)
    : []

  const totalPie = pieData.reduce((s, d) => s + d.value, 0)

  const expenses = data?.items ?? []

  return (
    <div className="page-container">

      {/* Stats */}
      {summary && (
        <div className="global-stats" style={{ marginBottom: '1.5rem' }}>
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

      {/* Category breakdown + pie */}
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
                  {d.name}: {formatCurrency(d.value)}
                </span>
              ))}
            </div>
          </div>

          <div className="stats-card">
            <h3 className="stats-card-title">Breakdown</h3>
            <div className="breakdown-list">
              {pieData.sort((a, b) => b.value - a.value).map(d => {
                const pct = totalPie > 0 ? (d.value / totalPie * 100) : 0
                return (
                  <div key={d.name} className="breakdown-item">
                    <div className="breakdown-row">
                      <span className="breakdown-dot" style={{ background: d.color }} />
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

      {/* Filters */}
      <div className="dashboard-filters" style={{ marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <input
          type="text"
          value={search ?? ''}
          onChange={e => setFilter('search', e.target.value)}
          placeholder="Szukaj wydatków..."
          className="filter-select"
        />
        <select value={category ?? ''} onChange={e => setFilter('category', e.target.value)} className="filter-select">
          <option value="">Wszystkie kategorie</option>
          {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
        {(search || category) && (
          <button className="filter-clear-btn" onClick={() => { setFilter('search', ''); setFilter('category', '') }}>
            ✕ Wyczyść
          </button>
        )}
        {data && (
          <span className="filter-badge">{data.total} wydatków · {formatCurrency(summary?.totalPln ?? 0)}</span>
        )}
      </div>

      {/* Grid */}
      {isLoading ? (
        <div className="expenses-grid">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="expense-card" style={{ height: 140, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
      ) : expenses.length === 0 ? (
        <EmptyState icon={CreditCard} title="Brak wydatków" description="Zmień kryteria filtrowania" />
      ) : (
        <div className="expenses-grid">
          {expenses.map((e: any) => {
            const cfg = EXPENSE_CATEGORIES[e.category]
            const icon = CATEGORY_ICONS[e.category] ?? '💳'
            const travel = travelsMap[String(e.travelId)]
            return (
              <div
                key={e.id}
                className="expense-card"
                onClick={() => setSelected(e)}
                style={{ cursor: 'pointer' }}
              >
                <div
                  className="expense-card-header"
                  style={{ background: `linear-gradient(135deg, ${cfg?.color ?? '#718096'}, ${cfg?.color ?? '#718096'}dd)` }}
                >
                  <div className="expense-card-icon">{icon}</div>
                  <div className="expense-card-cat">{cfg?.label ?? e.category}</div>
                </div>
                <div className="expense-card-body">
                  <h4 className="expense-card-title">{e.name}</h4>
                  <div className="expense-card-meta">
                    <span><Calendar size={10} /> {formatDate(e.date)}</span>
                    {e.location && <span><MapPin size={10} /> {e.location}</span>}
                    {travel && <span>{travel.name}</span>}
                  </div>
                  <div className="expense-card-footer">
                    <span className="expense-card-amount">{formatCurrency(e.amount, e.currency)}</span>
                    {e.currency !== 'PLN' && e.amountPln && (
                      <span className="expense-card-pln">{formatCurrency(e.amountPln)}</span>
                    )}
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
