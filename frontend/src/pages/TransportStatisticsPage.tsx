import { useQuery } from '@tanstack/react-query'
import { ArrowRight, TrendingUp, Plane, Route, Train, Car, Building2, CreditCard, MapPin } from 'lucide-react'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { formatCurrency, formatDistance } from '../utils/formatters'

const GRADIENT_CYCLE = [
  'gradient-primary', 'gradient-secondary', 'gradient-tertiary',
  'gradient-quaternary', 'gradient-quinary', 'gradient-senary',
]

function formatMinutes(min: number) {
  if (!min) return '0h'
  const h = Math.floor(min / 60)
  const m = min % 60
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}

function StatCard({ emoji, value, label, sub, idx = 0 }: {
  emoji: string; value: string | number; label: string; sub?: string; idx?: number
}) {
  const Icon = label.includes('Lot') || label.includes('powietrzu') || label.includes('Linii') ? Plane
    : label.includes('Lotnisk') ? MapPin
      : label.includes('aut') ? Car
        : label.includes('Koszt') ? CreditCard
          : label.includes('Innych') ? Train : Route
  return (
    <div className={`stat-card ${GRADIENT_CYCLE[idx % 6]}`}>
      <div className="stat-emoji" data-legacy-icon={emoji || undefined}><Icon /></div>
      <div className="stat-content">
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
        {sub && <div className="stat-subtext">{sub}</div>}
      </div>
    </div>
  )
}

function SectionTitle({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) {
  return (
    <h3 className="stats-card-title">
      <Icon size={14} /> {children}
    </h3>
  )
}

function BarItem({ label, value, max, suffix = '' }: { label: string; value: number; max: number; suffix?: string }) {
  const pct = max > 0 ? (value / max) * 100 : 0
  return (
    <div style={{ marginBottom: '0.55rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '0.2rem' }}>
        <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{label}</span>
        <span style={{ color: 'var(--text-muted)' }}>{value}{suffix}</span>
      </div>
      <div style={{ height: 5, background: 'var(--bg-secondary)', borderRadius: 3, overflow: 'hidden' }}>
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
      <div className="page-container">
        <div className="global-stats" style={{ marginBottom: '1.5rem' }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="stat-card" style={{ height: 80, animation: 'pulse 2s infinite' }} />
          ))}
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

  const statCards = [
    data.totalFlights > 0 && { emoji: '', value: data.totalFlights, label: 'Lotów', sub: data.totalFlightMinutes > 0 ? formatMinutes(data.totalFlightMinutes) + ' w powietrzu' : undefined },
    data.totalFlightKm > 0 && { emoji: '', value: formatDistance(data.totalFlightKm), label: 'Km w powietrzu', sub: data.avgFlightKm > 0 ? `śr. ${formatDistance(data.avgFlightKm)} km/lot` : undefined },
    airports.length > 0 && { emoji: '', value: airports.length, label: 'Lotnisk odwiedzonych', sub: topAirport ? `Najczęstsze: ${topAirport.code}` : undefined },
    connections.length > 0 && { emoji: '', value: connections.length, label: 'Unikalnych połączeń', sub: undefined },
    topAirlines.length > 0 && { emoji: '', value: topAirlines.length, label: 'Linii lotniczych', sub: topAirlines[0] ? topAirlines[0].name : undefined },
    { emoji: '', value: data.totalCarRentals ?? 0, label: 'Wynajmów aut', sub: data.totalCarKm > 0 ? formatDistance(data.totalCarKm) + ' km' : undefined },
    { emoji: '', value: data.totalOther ?? 0, label: 'Innych transportów', sub: data.totalOtherKm > 0 ? formatDistance(data.totalOtherKm) + ' km' : undefined },
    { emoji: '', value: formatDistance(data.totalKm ?? 0), label: 'Km łącznie', sub: `${data.totalTransports ?? 0} transportów` },
    data.totalFlightCost > 0 && { emoji: '', value: formatCurrency(data.totalFlightCost), label: 'Koszt lotów', sub: data.avgFlightCost > 0 ? `śr. ${formatCurrency(data.avgFlightCost)}/lot` : undefined },
    data.totalCarCost > 0 && { emoji: '', value: formatCurrency(data.totalCarCost), label: 'Koszt wynajmów aut', sub: undefined },
  ].filter(Boolean) as { emoji: string; value: string | number; label: string; sub?: string }[]

  return (
    <div className="page-container">

      {/* Stat cards */}
      <div className="global-stats" style={{ marginBottom: '1.5rem' }}>
        {statCards.map((c, i) => (
          <StatCard key={c.label} emoji={c.emoji} value={c.value} label={c.label} sub={c.sub} idx={i} />
        ))}
      </div>

      {/* Airports + Connections */}
      <section className="airport-layout" style={{ marginBottom: '1rem' }}>
        <div className="stats-card airport-ranking-panel">
          <SectionTitle icon={TrendingUp}>Ranking lotnisk</SectionTitle>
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
          <SectionTitle icon={Plane}>Najczęstsze połączenia</SectionTitle>
          {connections.length === 0 ? (
            <div className="empty-state">Brak powtarzających się połączeń.</div>
          ) : connections.map((c: any, index: number) => (
            <div key={`${c.from}-${c.to}-${index}`} className="connection-row">
              <span className="connection-rank">{index + 1}</span>
              <div className="connection-route">
                <span>{c.from}</span>
                <ArrowRight size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                <span>{c.to}</span>
              </div>
              <span className="connection-count">{c.count}x</span>
            </div>
          ))}
        </div>
      </section>

      {/* Flight details */}
      {data.totalFlights > 0 && (
        <section className="stats-row" style={{ marginBottom: '1rem' }}>
          {topAirlines.length > 0 && (
            <div className="stats-card">
              <SectionTitle icon={Plane}>Top linie lotnicze</SectionTitle>
              {topAirlines.map((a: any) => (
                <BarItem key={a.name} label={a.name} value={a.count} max={maxAirlineCount} suffix=" lotów" />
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

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {topRoutes.length > 0 && (
              <div className="stats-card">
                <SectionTitle icon={Route}>Top trasy</SectionTitle>
                {topRoutes.map((r: any, i: number) => (
                  <div key={i} className="connection-row" style={{ padding: '0.45rem 0' }}>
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
          </div>
        </section>
      )}

      {/* Flights by year + notable flights */}
      <section className="stats-row" style={{ marginBottom: '1rem' }}>
        {flightsByYear.length > 1 && (
          <div className="stats-card">
            <SectionTitle icon={TrendingUp}>Loty według roku</SectionTitle>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
              {flightsByYear.map((y: any) => (
                <div key={y.year} style={{
                  padding: '0.6rem 0.9rem', borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-color)', background: 'var(--bg-secondary)',
                  minWidth: 80, textAlign: 'center',
                }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>{y.year}</div>
                  <div style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)' }}>{y.count}</div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{formatDistance(y.km)} km</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {data.longestFlight && (
          <div className="stats-card">
            <SectionTitle icon={Route}>Najdłuższy lot</SectionTitle>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.25rem', marginTop: '0.4rem' }}>
              {formatDistance(data.longestFlight.distance)} km
            </div>
            {data.longestFlight.route && <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{data.longestFlight.route}</div>}
            {data.longestFlight.duration > 0 && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>{formatMinutes(data.longestFlight.duration)}</div>}
          </div>
        )}

        {data.mostExpensiveFlight?.pricePln > 0 && (
          <div className="stats-card">
            <SectionTitle icon={Plane}>Najdroższy lot</SectionTitle>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.25rem', marginTop: '0.4rem' }}>
              {formatCurrency(data.mostExpensiveFlight.pricePln)}
            </div>
            {data.mostExpensiveFlight.route && <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{data.mostExpensiveFlight.route}</div>}
          </div>
        )}
      </section>

      {/* Cars + Other */}
      {(data.totalCarRentals > 0 || data.totalOther > 0) && (
        <section className="stats-row" style={{ marginBottom: '1rem' }}>
          {data.totalCarRentals > 0 && (
            <div className="stats-card">
              <SectionTitle icon={Car}>Wynajmy samochodów</SectionTitle>
              <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>Łącznie</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)' }}>{data.totalCarRentals}</div>
                </div>
                {data.totalCarKm > 0 && (
                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>Km łącznie</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)' }}>{formatDistance(data.totalCarKm)}</div>
                    {data.avgCarKm > 0 && <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>śr. {formatDistance(data.avgCarKm)} km</div>}
                  </div>
                )}
                {data.totalCarCost > 0 && (
                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>Koszt</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)' }}>{formatCurrency(data.totalCarCost)}</div>
                  </div>
                )}
                {data.longestCarTrip?.distance > 0 && (
                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>Najdłuższy</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)' }}>{formatDistance(data.longestCarTrip.distance)} km</div>
                    {(data.longestCarTrip.from || data.longestCarTrip.to) && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                        {data.longestCarTrip.from}{data.longestCarTrip.to ? ` → ${data.longestCarTrip.to}` : ''}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {otherByType.length > 0 && (
            <div className="stats-card">
              <SectionTitle icon={Train}>Inne transporty wg. typu</SectionTitle>
              {otherByType.map((t: any) => (
                <div key={t.name} className="connection-row" style={{ padding: '0.45rem 0' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                      {TYPE_LABELS[t.name] ?? t.name}
                    </div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                      {t.km > 0 && `${formatDistance(t.km)} km`}
                      {t.cost > 0 && ` · ${formatCurrency(t.cost)}`}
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
                <div key={op.name} className="connection-row" style={{ padding: '0.45rem 0' }}>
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
