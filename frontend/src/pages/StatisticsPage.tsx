import { useQuery } from '@tanstack/react-query'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { Globe, Plane, MapPin, CreditCard, Camera, Clock } from 'lucide-react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts'
import { formatCurrency, formatDistance, formatDuration } from '../utils/formatters'
import { EXPENSE_CATEGORIES } from '../config/constants'

export default function StatisticsPage() {
  const { data: stats, isLoading } = useQuery({
    queryKey: queryKeys.statistics.general(),
    queryFn: statisticsApi.general,
  })

  if (isLoading) {
    return (
      <div className="page-container">
        <div className="global-stats" style={{ marginBottom: '1.5rem' }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="stat-card" style={{ height: 80, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
      </div>
    )
  }

  if (!stats) return null

  const expensePieData = Object.entries(stats.financial.byCategory as Record<string, number>)
    .map(([cat, val]) => ({
      name: EXPENSE_CATEGORIES[cat]?.label ?? cat,
      value: Math.round(Number(val) * 100) / 100,
      color: EXPENSE_CATEGORIES[cat]?.color ?? '#a0aec0',
    }))
    .filter(d => d.value > 0)

  const totalExpenses = expensePieData.reduce((s, d) => s + d.value, 0)

  const cameraData = Object.entries(stats.photos.byCameras as Record<string, number>)
    .sort(([, a], [, b]) => Number(b) - Number(a))
    .slice(0, 6)
    .map(([name, count]) => ({ name: name.split(' ').slice(-1)[0] ?? name, count: Number(count) }))

  return (
    <div className="page-container">

      {/* Global stats */}
      <div className="global-stats" style={{ marginBottom: '1.5rem' }}>
        <div className="stat-card gradient-primary">
          <div className="stat-emoji">🌍</div>
          <div className="stat-content">
            <div className="stat-value">{stats.general.totalCountries}</div>
            <div className="stat-label">Krajów</div>
          </div>
        </div>
        <div className="stat-card gradient-secondary">
          <div className="stat-emoji">🏙️</div>
          <div className="stat-content">
            <div className="stat-value">{stats.general.totalCities}</div>
            <div className="stat-label">Miast</div>
          </div>
        </div>
        <div className="stat-card gradient-tertiary">
          <div className="stat-emoji">🛣️</div>
          <div className="stat-content">
            <div className="stat-value">{formatDistance(stats.general.totalDistanceKm)}</div>
            <div className="stat-label">Kilometrów</div>
          </div>
        </div>
        <div className="stat-card gradient-quaternary">
          <div className="stat-emoji">📅</div>
          <div className="stat-content">
            <div className="stat-value">{stats.general.totalDays}</div>
            <div className="stat-label">Dni w podróży</div>
          </div>
        </div>
        <div className="stat-card gradient-quinary">
          <div className="stat-emoji">✈️</div>
          <div className="stat-content">
            <div className="stat-value">{stats.transport.totalFlights}</div>
            <div className="stat-label">Lotów</div>
          </div>
        </div>
        <div className="stat-card gradient-senary">
          <div className="stat-emoji">💰</div>
          <div className="stat-content">
            <div className="stat-value">{formatCurrency(stats.financial.totalPln)}</div>
            <div className="stat-label">Wydatków PLN</div>
          </div>
        </div>
      </div>

      {/* Transport section */}
      <div className="stats-section">
        <h2 className="stats-section-title"><Plane size={16} /> Transport</h2>
        <div className="global-stats" style={{ marginBottom: '1rem' }}>
          <div className="stat-card gradient-primary">
            <div className="stat-emoji">⏱️</div>
            <div className="stat-content">
              <div className="stat-value">{formatDuration(stats.transport.totalFlightMinutes)}</div>
              <div className="stat-label">Czas lotów</div>
            </div>
          </div>
          <div className="stat-card gradient-secondary">
            <div className="stat-emoji">🛫</div>
            <div className="stat-content">
              <div className="stat-value">{formatDistance(stats.transport.totalFlightKm)}</div>
              <div className="stat-label">Km w powietrzu</div>
            </div>
          </div>
          <div className="stat-card gradient-tertiary">
            <div className="stat-emoji">🚗</div>
            <div className="stat-content">
              <div className="stat-value">{formatDistance(stats.transport.totalCarKm)}</div>
              <div className="stat-label">Km samochodem</div>
            </div>
          </div>
          <div className="stat-card gradient-quaternary">
            <div className="stat-emoji">🌐</div>
            <div className="stat-content">
              <div className="stat-value">{stats.general.totalTravels}</div>
              <div className="stat-label">Podróży</div>
            </div>
          </div>
        </div>

        {stats.transport.topAirports?.length > 0 && (
          <div className="stats-card">
            <h3 className="stats-card-title"><Plane size={13} /> Najczęstsze lotniska</h3>
            <div className="airport-ranking">
              {stats.transport.topAirports.slice(0, 8).map((a: any, i: number) => (
                <div key={a.code} className="airport-row">
                  <span className="airport-rank">{i + 1}</span>
                  <div className="airport-bar-wrap">
                    <div
                      className="airport-bar-fill"
                      style={{ width: `${(a.visits / stats.transport.topAirports[0].visits) * 100}%` }}
                    />
                  </div>
                  <span className="airport-code">{a.code}</span>
                  <span className="airport-visits">{a.visits}×</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Financial section */}
      {expensePieData.length > 0 && (
        <div className="stats-section">
          <h2 className="stats-section-title"><CreditCard size={16} /> Finansowe</h2>
          <div className="global-stats" style={{ marginBottom: '1rem' }}>
            <div className="stat-card gradient-primary">
              <div className="stat-emoji">💸</div>
              <div className="stat-content">
                <div className="stat-value">{formatCurrency(stats.financial.avgPerDay)}</div>
                <div className="stat-label">Średnio / dzień</div>
              </div>
            </div>
          </div>
          <div className="stats-row">
            <div className="stats-card">
              <h3 className="stats-card-title">Według kategorii</h3>
              <ResponsiveContainer width="100%" height={190}>
                <PieChart>
                  <Pie data={expensePieData} cx="50%" cy="50%" outerRadius={78} dataKey="value">
                    {expensePieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Pie>
                  <Tooltip formatter={(value) => formatCurrency(value as number)} />
                </PieChart>
              </ResponsiveContainer>
              <div className="stats-legend">
                {expensePieData.map(d => (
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
                {expensePieData.sort((a, b) => b.value - a.value).map(d => {
                  const pct = totalExpenses > 0 ? (d.value / totalExpenses * 100) : 0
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
        </div>
      )}

      {/* Locations section */}
      {stats.locations.continents && Object.keys(stats.locations.continents).length > 0 && (
        <div className="stats-section">
          <h2 className="stats-section-title"><Globe size={16} /> Miejsca</h2>
          <div className="global-stats" style={{ marginBottom: '1rem' }}>
            <div className="stat-card gradient-primary">
              <div className="stat-emoji">🌐</div>
              <div className="stat-content">
                <div className="stat-value">{Object.keys(stats.locations.continents).length}</div>
                <div className="stat-label">Kontynentów</div>
              </div>
            </div>
            <div className="stat-card gradient-secondary">
              <div className="stat-emoji">🌍</div>
              <div className="stat-content">
                <div className="stat-value">{stats.general.totalCountries}</div>
                <div className="stat-label">Krajów</div>
              </div>
            </div>
          </div>
          <div className="stats-card">
            <h3 className="stats-card-title"><MapPin size={13} /> Kraje według kontynentów</h3>
            <div className="continent-list">
              {Object.entries(stats.locations.continents as Record<string, string[]>).map(([cont, countries]) => (
                <div key={cont} className="continent-row">
                  <div className="continent-header">
                    <span className="continent-name">{cont}</span>
                    <span className="continent-count">{countries.length} krajów</span>
                  </div>
                  <div className="continent-chips">
                    {countries.map(c => (
                      <span key={c} className="continent-chip">{c}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Photos section */}
      <div className="stats-section">
        <h2 className="stats-section-title"><Camera size={16} /> Zdjęcia</h2>
        <div className="global-stats" style={{ marginBottom: '1rem' }}>
          <div className="stat-card gradient-primary">
            <div className="stat-emoji">📷</div>
            <div className="stat-content">
              <div className="stat-value">{stats.photos.total}</div>
              <div className="stat-label">Zdjęć</div>
            </div>
          </div>
          <div className="stat-card gradient-secondary">
            <div className="stat-emoji">⏱️</div>
            <div className="stat-content">
              <div className="stat-value">{formatDuration(stats.transport.totalFlightMinutes)}</div>
              <div className="stat-label">Czas lotów</div>
            </div>
          </div>
        </div>

        {cameraData.length > 0 && (
          <div className="stats-card">
            <h3 className="stats-card-title"><Camera size={13} /> Aparaty</h3>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={cameraData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} />
                <YAxis tick={{ fontSize: 10, fill: 'var(--text-muted)' }} />
                <Tooltip contentStyle={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', borderRadius: 8 }} />
                <Bar dataKey="count" fill="var(--accent-primary)" radius={[4, 4, 0, 0]} name="Zdjęć" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Time section */}
      <div className="stats-section">
        <h2 className="stats-section-title"><Clock size={16} /> Czas</h2>
        <div className="global-stats">
          <div className="stat-card gradient-primary">
            <div className="stat-emoji">📅</div>
            <div className="stat-content">
              <div className="stat-value">{stats.general.totalDays}</div>
              <div className="stat-label">Dni w podróży</div>
            </div>
          </div>
          <div className="stat-card gradient-secondary">
            <div className="stat-emoji">📆</div>
            <div className="stat-content">
              <div className="stat-value">{stats.general.totalTravels}</div>
              <div className="stat-label">Podróży</div>
            </div>
          </div>
          {stats.general.avgTripDays != null && (
            <div className="stat-card gradient-tertiary">
              <div className="stat-emoji">⏱️</div>
              <div className="stat-content">
                <div className="stat-value">{Math.round(stats.general.avgTripDays)}</div>
                <div className="stat-label">Średnia dni/podróż</div>
              </div>
            </div>
          )}
        </div>
      </div>

    </div>
  )
}
