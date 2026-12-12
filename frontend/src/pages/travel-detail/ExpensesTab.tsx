import { useQuery } from '@tanstack/react-query'
import { useUIStore } from '../../stores/uiStore'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { formatCurrency, formatDate } from '../../utils/formatters'
import { EXPENSE_CATEGORIES } from '../../config/constants'
import { CreditCard, TrendingUp, Hash } from 'lucide-react'
import EmptyState from '../../components/ui/EmptyState'
import { t } from '../../i18n'
import { MAIN } from '../../config/currency'

interface Props { travelId: string; day?: string | null }

export default function ExpensesTab({ travelId, day = null }: Props) {
  const { expensesLayout } = useUIStore()
  const { data: all = [], isLoading } = useQuery({
    queryKey: queryKeys.travels.expenses(travelId),
    queryFn: () => travelsApi.expenses(travelId),
  })

  // a day window picked above narrows everything below to that day
  const expenses = day ? all.filter((e: any) => (e.date ?? '').slice(0, 10) === day) : all

  if (isLoading) return (
    <div className="info-section" style={{ height: 260, animation: 'pulse 2s infinite' }} />
  )
  if (!expenses.length) return <EmptyState icon={CreditCard} title={t('Brak wydatków')} description={t('Brak zarejestrowanych wydatków')} />

  // Aggregate by category
  const byCategory: Record<string, { total: number; count: number }> = {}
  for (const e of expenses) {
    if (!byCategory[e.category]) byCategory[e.category] = { total: 0, count: 0 }
    byCategory[e.category].total += e.amountPln ?? 0
    byCategory[e.category].count++
  }

  const total = Object.values(byCategory).reduce((a, b) => a + b.total, 0)
  const maxCat = Math.max(...Object.values(byCategory).map(v => v.total))

  const pieData = Object.entries(byCategory)
    .sort((a, b) => b[1].total - a[1].total)
    .map(([cat, val]) => ({
      name: EXPENSE_CATEGORIES[cat]?.label ?? cat,
      value: Math.round(val.total * 100) / 100,
      color: EXPENSE_CATEGORIES[cat]?.color ?? '#a0aec0',
      icon: '',
      count: val.count,
      cat,
    }))

  const sortedExpenses = [...expenses].sort((a: any, b: any) =>
    (b.date > a.date ? 1 : b.date < a.date ? -1 : 0)
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

      {/* ── Overview cards ── */}
      <div className="expenses-overview-grid">
        <div className="overview-card">
          <CreditCard size={22} style={{ color: 'var(--accent-primary)' }} />
          <div>
            <div className="overview-value">{formatCurrency(total)}</div>
            <div className="overview-label">{t('Łącznie ({currency})', { currency: MAIN })}</div>
          </div>
        </div>
        <div className="overview-card">
          <Hash size={22} style={{ color: 'var(--accent-secondary)' }} />
          <div>
            <div className="overview-value">{expenses.length}</div>
            <div className="overview-label">{t('Pozycji')}</div>
          </div>
        </div>
        <div className="overview-card">
          <TrendingUp size={22} style={{ color: 'var(--color-warning)' }} />
          <div>
            <div className="overview-value">{formatCurrency(total / Math.max(expenses.length, 1))}</div>
            <div className="overview-label">{t('Średnia')}</div>
          </div>
        </div>
      </div>

      {/* ── Chart + breakdown ── */}
      <div className="expenses-chart-grid">

        {/* Pie chart */}
        <div className="info-section">
          <div className="info-section-title">
            <CreditCard size={16} />
            {t('Rozkład wydatków')}
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie
                data={pieData} cx="50%" cy="50%" innerRadius="52%" outerRadius="82%" dataKey="value"
                paddingAngle={1}
              >
                {pieData.map((entry, i) => (
                  <Cell key={i} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip formatter={(value) => [formatCurrency(value as number), t('Kwota')]} />
              <Legend
                formatter={(value, entry) => {
                  // percent sits in the legend — labels around the pie collide on phones
                  const v = (entry.payload as { value?: number } | undefined)?.value ?? 0
                  const pct = total > 0 ? Math.round((v / total) * 100) : 0
                  return <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{value} {pct}%</span>
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* Category breakdown */}
        <div className="info-section">
          <div className="info-section-title">
            <TrendingUp size={16} />
            {t('Kategorie')}
          </div>
          <div className="category-list">
            {pieData.map(cat => (
              <div key={cat.cat} className="category-item">
                <div className="category-header">
                  <div className="category-icon" style={{ background: `${cat.color}22` }}>
                    <span style={{ fontSize: '1.1rem' }}>{cat.icon}</span>
                  </div>
                  <div className="category-info">
                    <div className="category-name">{cat.name}</div>
                    <div className="category-stats">{cat.count} {t('pozycji')}</div>
                  </div>
                  <div className="category-amount">{formatCurrency(cat.value)}</div>
                </div>
                <div className="category-bar">
                  <div
                    className="category-bar-fill"
                    style={{ width: `${(cat.value / maxCat) * 100}%`, background: cat.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Expenses list ── */}
      <div className="info-section">
        <div className="info-section-title">
          <CreditCard size={16} />
          {t('Lista wydatków (')}{expenses.length})
        </div>
        {expensesLayout === 'table' ? (
          <div className="tab-table-container">
            <table className="tab-table">
              <thead>
                <tr>
                  <th>{t('Nazwa')}</th>
                  <th>{t('Kategoria')}</th>
                  <th>{t('Data')}</th>
                  <th>{t('Metoda')}</th>
                  <th style={{ textAlign: 'right' }}>{t('Kwota')}</th>
                  <th style={{ textAlign: 'right' }}>{MAIN}</th>
                </tr>
              </thead>
              <tbody>
                {sortedExpenses.map((e: any, i: number) => {
                  const catCfg = EXPENSE_CATEGORIES[e.category]
                  const color = catCfg?.color ?? '#718096'
                  return (
                    <tr key={e.id ?? i} id={e.id ? `rec-${e.id}` : undefined}>
                      <td style={{ fontWeight: 500 }}>{e.name}</td>
                      <td>
                        {catCfg && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.78rem', padding: '2px 8px', borderRadius: 99, background: `${color}22`, color }}>
                            {catCfg.label}
                          </span>
                        )}
                      </td>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{e.date ? formatDate(e.date) : '—'}</td>
                      <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t(e.paymentMethod ?? '—')}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 600 }}>{formatCurrency(e.amount, e.currency)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                        {e.currency !== MAIN ? formatCurrency(e.amountPln) : ''}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="transport-grid">
            {sortedExpenses.map((e: any, i: number) => {
              const catCfg = EXPENSE_CATEGORIES[e.category]
              const color = catCfg?.color ?? '#718096'
              return (
                <div key={e.id ?? i} id={e.id ? `rec-${e.id}` : undefined} className="transport-card">
                  <div className="transport-card-header" style={{ '--tone': color } as React.CSSProperties}>
                    <div className="transport-card-icon">
                      <CreditCard size={15} />
                    </div>
                    <span className="transport-card-travel-name">{e.name}</span>
                  </div>
                  <div className="transport-card-body">
                    <div className="transport-card-meta">
                      {e.date && <span>{formatDate(e.date)}</span>}
                      {catCfg && <span>{catCfg.label}</span>}
                      {e.paymentMethod && <span>{t(e.paymentMethod)}</span>}
                    </div>
                    <div className="transport-card-footer">
                      <span className="transport-card-amount">
                        {formatCurrency(e.amount, e.currency)}
                      </span>
                      {e.currency !== MAIN && (
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          {formatCurrency(e.amountPln)} PLN
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

    </div>
  )
}
