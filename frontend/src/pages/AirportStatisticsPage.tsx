import { useQuery } from '@tanstack/react-query'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { Plane, TrendingUp, ArrowRight } from 'lucide-react'

export default function AirportStatisticsPage() {
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.statistics.airports(),
    queryFn: statisticsApi.airports,
  })

  if (isLoading) {
    return (
      <div className="page-container">
        <div className="global-stats" style={{ marginBottom: '1.5rem' }}>
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="stat-card" style={{ height: 80, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
        <div className="stats-card">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} style={{ height: 48, background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)', marginBottom: 6, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
      </div>
    )
  }

  const airports = data?.airports ?? []
  const connections = data?.topConnections ?? []
  const maxVisits = airports[0]?.visits ?? 1

  return (
    <div className="page-container">

      {/* Stats */}
      <div className="global-stats" style={{ marginBottom: '1.5rem' }}>
        <div className="stat-card gradient-primary">
          <div className="stat-emoji">✈️</div>
          <div className="stat-content">
            <div className="stat-value">{data?.totalFlights ?? 0}</div>
            <div className="stat-label">Łącznie lotów</div>
          </div>
        </div>
        <div className="stat-card gradient-secondary">
          <div className="stat-emoji">🏢</div>
          <div className="stat-content">
            <div className="stat-value">{airports.length}</div>
            <div className="stat-label">Lotnisk odwiedzonych</div>
          </div>
        </div>
        {connections.length > 0 && (
          <div className="stat-card gradient-tertiary">
            <div className="stat-emoji">🔗</div>
            <div className="stat-content">
              <div className="stat-value">{connections.length}</div>
              <div className="stat-label">Unikalnych połączeń</div>
            </div>
          </div>
        )}
      </div>

      {/* Airport ranking */}
      <div className="stats-section">
        <h2 className="stats-section-title"><TrendingUp size={16} /> Ranking lotnisk</h2>
        <div className="stats-card" style={{ padding: 0, overflow: 'hidden' }}>
          {airports.map((airport: any, i: number) => (
            <div key={airport.code} className="airport-ranking-row">
              <span className="airport-ranking-num">{i + 1}</span>
              <div className="airport-ranking-info">
                <div className="airport-ranking-main">
                  <span className="airport-ranking-code">{airport.code}</span>
                  <span className="airport-ranking-city">{airport.city}</span>
                  {airport.country && <span className="airport-ranking-country">{airport.country}</span>}
                </div>
                <div className="airport-ranking-sub">
                  <span>Wyloty: {airport.departures}</span>
                  <span>Przyloty: {airport.arrivals}</span>
                </div>
                <div className="airport-ranking-bar-wrap">
                  <div
                    className="airport-ranking-bar-fill"
                    style={{ width: `${(airport.visits / maxVisits) * 100}%` }}
                  />
                </div>
              </div>
              <div className="airport-ranking-visits">
                <span className="airport-ranking-count">{airport.visits}</span>
                <span className="airport-ranking-label">wizyt</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Connections */}
      {connections.length > 0 && (
        <div className="stats-section">
          <h2 className="stats-section-title"><Plane size={16} /> Najczęstsze połączenia</h2>
          <div className="stats-card" style={{ padding: 0, overflow: 'hidden' }}>
            {connections.map((conn: any, i: number) => (
              <div key={i} className="connection-row">
                <span className="connection-rank">{i + 1}</span>
                <div className="connection-route">
                  <span>{conn.from}</span>
                  <ArrowRight size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  <span>{conn.to}</span>
                </div>
                <span className="connection-count">{conn.count}×</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
