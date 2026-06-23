import { useQuery } from '@tanstack/react-query'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { ArrowRight, Building2, Car, GitBranch, Plane, Radar, Route, TrendingUp, Train } from 'lucide-react'
import { formatCurrency, formatDistance } from '../utils/formatters'

function formatMinutes(min: number) {
  if (!min) return '0h'
  const h = Math.floor(min / 60)
  const m = min % 60
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}

function AirportMetric({ icon: Icon, label, value, sub }: {
  icon: React.ElementType
  label: string
  value: string | number
  sub?: string
}) {
  return (
    <div className="airport-metric">
      <div className="airport-metric-icon"><Icon size={19} /></div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        {sub && <small>{sub}</small>}
      </div>
    </div>
  )
}

function SectionTitle({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) {
  return (
    <div className="stats-section-title">
      <Icon size={16} />
      {children}
    </div>
  )
}

function BarItem({ label, value, max, suffix = '' }: { label: string; value: number; max: number; suffix?: string }) {
  const pct = max > 0 ? (value / max) * 100 : 0
  return (
    <div style={{ marginBottom: '0.6rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '0.2rem' }}>
        <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{label}</span>
        <span style={{ color: 'var(--text-muted)' }}>{value}{suffix}</span>
      </div>
      <div style={{ height: 6, background: 'var(--bg-secondary)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: 'var(--accent-primary)', borderRadius: 3, transition: 'width 0.4s ease' }} />
      </div>
    </div>
  )
}

const TYPE_LABELS: Record<string, string> = {
  train: 'Pociąg', bus: 'Autobus', ferry: 'Prom',
  taxi: 'Taksówka', subway: 'Metro', tram: 'Tramwaj',
  shuttle: 'Shuttle', other: 'Inne',
}

export default function TransportStatisticsPage() {
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.statistics.transport(),
    queryFn: statisticsApi.transport,
  })

  if (isLoading) {
    return (
      <div className="page-container airport-stats-page">
        <div className="airport-hero skeleton-block" style={{ height: 120 }} />
        <div className="stats-metric-grid">
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="airport-metric skeleton-block" />)}
        </div>
      </div>
    )
  }

  if (!data) return null

  const airports = data.airports ?? []
  const connections = data.topConnections ?? []
  const topRoutes = data.topRoutes ?? []
  const topAirlines = data.topAirlines ?? []
  const topAircraft = data.topAircraft ?? []
  const otherByType = data.otherByType ?? []
  const topOtherOps = data.topOtherOperators ?? []
  const flightClasses = data.flightClasses ?? {}
  const flightsByYear = data.flightsByYear ?? []

  const maxVisits = airports[0]?.visits ?? 1
  const topAirport = airports[0]
  const maxAirlineCount = topAirlines[0]?.count ?? 1
  const maxAircraftCount = topAircraft[0]?.count ?? 1

  return (
    <div className="page-container airport-stats-page">

      {/* Hero */}
      <section className="airport-hero">
        <div>
          <span className="stats-kicker"><Radar size={14} /> Statystyki transportu</span>
          <h2>Transport i lotniska</h2>
          <p>Przegląd lotów, wynajmów aut i innych środków transportu.</p>
        </div>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="airport-hero-code">
            <span>Łącznie transportów</span>
            <strong>{data.totalTransports ?? 0}</strong>
            <small>{formatDistance(data.totalKm ?? 0)} km razem</small>
          </div>
          {topAirport && (
            <div className="airport-hero-code">
              <span>Najczęstsze lotnisko</span>
              <strong>{topAirport.code}</strong>
              <small>{topAirport.city}{topAirport.country ? `, ${topAirport.country}` : ''}</small>
            </div>
          )}
        </div>
      </section>

      {/* Global metrics */}
      <section className="stats-metric-grid">
        <AirportMetric icon={Plane} label="Łącznie lotów" value={data.totalFlights ?? 0} sub={data.totalFlightMinutes > 0 ? formatMinutes(data.totalFlightMinutes) + ' w powietrzu' : undefined} />
        <AirportMetric icon={Route} label="Km w powietrzu" value={formatDistance(data.totalFlightKm ?? 0)} sub={data.avgFlightKm > 0 ? `śr. ${formatDistance(data.avgFlightKm)} km/lot` : undefined} />
        <AirportMetric icon={Building2} label="Lotniska" value={airports.length} sub="odwiedzone porty" />
        <AirportMetric icon={GitBranch} label="Połączenia" value={connections.length} sub="unikalne trasy" />
        <AirportMetric icon={Car} label="Wynajmy aut" value={data.totalCarRentals ?? 0} sub={data.totalCarKm > 0 ? formatDistance(data.totalCarKm) + ' km' : undefined} />
        <AirportMetric icon={Train} label="Inne transporty" value={data.totalOther ?? 0} sub={data.totalOtherKm > 0 ? formatDistance(data.totalOtherKm) + ' km' : undefined} />
        {data.avgFlightCost > 0 && (
          <AirportMetric icon={Plane} label="Koszt lotu śr." value={formatCurrency(data.avgFlightCost) + ' PLN'} sub={data.totalFlightCost > 0 ? 'łącznie ' + formatCurrency(data.totalFlightCost) : undefined} />
        )}
        {data.totalAirports > 0 && (
          <AirportMetric icon={Building2} label="Unikalne lotniska" value={data.totalAirports} sub={topAirport ? `Najczęstsze: ${topAirport.code} (${topAirport.visits}x)` : undefined} />
        )}
      </section>

      {/* Airports + Connections */}
      <section className="airport-layout">
        <div className="stats-card airport-ranking-panel">
          <h3 className="stats-card-title"><TrendingUp size={14} /> Ranking lotnisk</h3>
          {airports.length === 0 ? (
            <div className="empty-state">Brak danych lotniskowych.</div>
          ) : airports.map((airport: any, index: number) => (
            <div key={airport.code} className="airport-ranking-row">
              <span className="airport-ranking-num">{index + 1}</span>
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
                  <div className="airport-ranking-bar-fill" style={{ width: `${(airport.visits / maxVisits) * 100}%` }} />
                </div>
              </div>
              <div className="airport-ranking-visits">
                <span className="airport-ranking-count">{airport.visits}</span>
                <span className="airport-ranking-label">wizyt</span>
              </div>
            </div>
          ))}
        </div>

        <div className="stats-card connections-panel">
          <h3 className="stats-card-title"><Plane size={14} /> Najczęstsze połączenia</h3>
          {connections.length === 0 ? (
            <div className="empty-state">Brak powtarzających się połączeń.</div>
          ) : connections.map((connection: any, index: number) => (
            <div key={`${connection.from}-${connection.to}-${index}`} className="connection-row">
              <span className="connection-rank">{index + 1}</span>
              <div className="connection-route">
                <span>{connection.from}</span>
                <ArrowRight size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                <span>{connection.to}</span>
              </div>
              <span className="connection-count">{connection.count}x</span>
            </div>
          ))}
        </div>
      </section>

      {/* Flight details */}
      {data.totalFlights > 0 && (
        <section className="stats-row">
          {/* Airlines */}
          {topAirlines.length > 0 && (
            <div className="stats-card">
              <SectionTitle icon={Plane}>Top linie lotnicze</SectionTitle>
              {topAirlines.map((a: any) => (
                <BarItem key={a.name} label={a.name} value={a.count} max={maxAirlineCount} suffix=" lotów" />
              ))}
            </div>
          )}

          {/* Routes + classes */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {topRoutes.length > 0 && (
              <div className="stats-card">
                <SectionTitle icon={Route}>Top trasy</SectionTitle>
                {topRoutes.map((r: any, i: number) => (
                  <div key={i} className="connection-row" style={{ padding: '0.5rem 0' }}>
                    <span className="connection-rank">{i + 1}</span>
                    <div className="connection-route">{r.route}</div>
                    <span className="connection-count">{r.count}x</span>
                  </div>
                ))}
              </div>
            )}

            {Object.keys(flightClasses).length > 0 && (
              <div className="stats-card">
                <SectionTitle icon={Plane}>Klasy lotów</SectionTitle>
                {Object.entries(flightClasses as Record<string, number>)
                  .sort(([, a], [, b]) => b - a)
                  .map(([cls, cnt]) => (
                    <BarItem key={cls} label={cls.charAt(0).toUpperCase() + cls.slice(1)} value={cnt} max={data.totalFlights} suffix={` (${Math.round(cnt / data.totalFlights * 100)}%)`} />
                  ))}
              </div>
            )}

            {topAircraft.length > 0 && (
              <div className="stats-card">
                <SectionTitle icon={Plane}>Top typy samolotów</SectionTitle>
                {topAircraft.map((a: any) => (
                  <BarItem key={a.name} label={a.name} value={a.count} max={maxAircraftCount} suffix=" lotów" />
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Flights by year */}
      {flightsByYear.length > 1 && (
        <div className="stats-card">
          <SectionTitle icon={TrendingUp}>Loty według roku</SectionTitle>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            {flightsByYear.map((y: any) => (
              <div key={y.year} style={{
                padding: '0.75rem 1rem', borderRadius: 'var(--radius-lg)',
                border: '1px solid var(--border-color)', background: 'var(--bg-secondary)',
                minWidth: 100, textAlign: 'center',
              }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>{y.year}</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--text-primary)' }}>{y.count}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{formatDistance(y.km)} km</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Longest + most expensive flights */}
      {(data.longestFlight || data.mostExpensiveFlight) && (
        <div className="stats-row">
          {data.longestFlight && (
            <div className="stats-card">
              <SectionTitle icon={Route}>Najdłuższy lot</SectionTitle>
              <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.3rem' }}>
                {formatDistance(data.longestFlight.distance)} km
              </div>
              {data.longestFlight.route && (
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{data.longestFlight.route}</div>
              )}
              {data.longestFlight.duration > 0 && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                  ⏱ {formatMinutes(data.longestFlight.duration)}
                </div>
              )}
            </div>
          )}
          {data.mostExpensiveFlight && data.mostExpensiveFlight.pricePln > 0 && (
            <div className="stats-card">
              <SectionTitle icon={Plane}>Najdroższy lot</SectionTitle>
              <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.3rem' }}>
                {formatCurrency(data.mostExpensiveFlight.pricePln)} PLN
              </div>
              {data.mostExpensiveFlight.route && (
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{data.mostExpensiveFlight.route}</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Cars */}
      {data.totalCarRentals > 0 && (
        <div className="stats-card">
          <SectionTitle icon={Car}>Wynajmy samochodów</SectionTitle>
          <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>Łącznie wynajmów</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)' }}>{data.totalCarRentals}</div>
            </div>
            {data.totalCarKm > 0 && (
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>Km łącznie</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)' }}>{formatDistance(data.totalCarKm)}</div>
                {data.avgCarKm > 0 && <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>śr. {formatDistance(data.avgCarKm)} km</div>}
              </div>
            )}
            {data.totalCarCost > 0 && (
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>Koszt łącznie</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)' }}>{formatCurrency(data.totalCarCost)} PLN</div>
              </div>
            )}
            {data.longestCarTrip && data.longestCarTrip.distance > 0 && (
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>Najdłuższy wynajem</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)' }}>{formatDistance(data.longestCarTrip.distance)} km</div>
                {(data.longestCarTrip.from || data.longestCarTrip.to) && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    {data.longestCarTrip.from}{data.longestCarTrip.to ? ` → ${data.longestCarTrip.to}` : ''}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Other transports */}
      {data.totalOther > 0 && (
        <section className="stats-row">
          {otherByType.length > 0 && (
            <div className="stats-card">
              <SectionTitle icon={Train}>Inne transporty według typu</SectionTitle>
              {otherByType.map((t: any) => (
                <div key={t.name} className="airport-ranking-row" style={{ padding: '0.6rem 0' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                      {TYPE_LABELS[t.name] ?? t.name}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {t.km > 0 && `${formatDistance(t.km)} km`}
                      {t.cost > 0 && ` · ${formatCurrency(t.cost)} PLN`}
                    </div>
                  </div>
                  <span className="connection-count">{t.count}x</span>
                </div>
              ))}
            </div>
          )}

          {topOtherOps.length > 0 && (
            <div className="stats-card">
              <SectionTitle icon={Building2}>Top operatorzy</SectionTitle>
              {topOtherOps.map((op: any, i: number) => (
                <div key={op.name} className="connection-row" style={{ padding: '0.5rem 0' }}>
                  <span className="connection-rank">{i + 1}</span>
                  <div className="connection-route">{op.name}</div>
                  <span className="connection-count">{op.count}x</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

    </div>
  )
}
