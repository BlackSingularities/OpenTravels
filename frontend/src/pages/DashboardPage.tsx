import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Backpack, CalendarDays, Camera, Globe, Route, ShoppingBag, Trophy, Wallet } from 'lucide-react'
import { travelsApi } from '../api/travels'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import TravelCard from '../components/travel/TravelCard'
import EmptyState from '../components/ui/EmptyState'
import type { TravelSummary } from '../types'
import { withBase } from '../config/env'

function pluralizeDni(n: number) {
  if (n === 1) return 'dzień'
  if (n >= 2 && n <= 4) return 'dni'
  return 'dni'
}
function pluralizeWizyt(n: number) {
  if (n === 1) return 'wizyta'
  if (n >= 2 && n <= 4) return 'wizyty'
  return 'wizyt'
}
function pluralizePodrozy(n: number) {
  if (n === 1) return 'podróż'
  if (n >= 2 && n <= 4) return 'podróże'
  return 'podróży'
}

const CONTINENT_SYMBOLS: Record<string, string> = {
  europa: '\u{1F3DB}\uFE0F',
  europe: '\u{1F3DB}\uFE0F',
  'ameryka polnocna': '\u{1F5FD}',
  'north america': '\u{1F5FD}',
  azja: '\u{26E9}\uFE0F',
  asia: '\u{26E9}\uFE0F',
  afryka: '\u{1F981}',
  africa: '\u{1F981}',
  'ameryka poludniowa': '\u{26F0}\uFE0F',
  'south america': '\u{26F0}\uFE0F',
  'australia i oceania': '\u{1F30A}',
  oceania: '\u{1F30A}',
  antarktyda: '\u{2744}\uFE0F',
  antarctica: '\u{2744}\uFE0F',
}

function continentSymbol(name: string) {
  const key = name.toLocaleLowerCase('pl-PL').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  return CONTINENT_SYMBOLS[key] ?? '\u{1F9ED}'
}

export default function DashboardPage() {
  const [filterCountry, setFilterCountry] = useState('')
  const [filterYear, setFilterYear] = useState('')
  const [search, setSearch] = useState('')

  const { data: travels = [], isLoading } = useQuery({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })

  const { data: meta } = useQuery({
    queryKey: queryKeys.travels.meta(),
    queryFn: travelsApi.meta,
  })

  const { data: stats } = useQuery({
    queryKey: queryKeys.statistics.general(),
    queryFn: statisticsApi.general,
  })

  const filtered = useMemo(() => {
    let result = travels as TravelSummary[]
    if (filterCountry) result = result.filter(t => t.countries.includes(filterCountry))
    if (filterYear) result = result.filter(t => t.startDate?.startsWith(filterYear))
    if (search) {
      const q = search.toLowerCase()
      result = result.filter(t =>
        t.name.toLowerCase().includes(q) ||
        t.countries.some(c => c.toLowerCase().includes(q))
      )
    }
    return result
  }, [travels, filterCountry, filterYear, search])

  const topCountries = stats?.dashboard?.topCountries ?? []
  const longestTravels = stats?.dashboard?.longestTravels ?? []
  const continentStats = stats?.dashboard?.continentStats ?? []

  return (
    <div className="dashboard-view">

      {/* ── 6-column Global Stats ── */}
      {stats && (
        <div className="global-stats">
          <div className="stat-card gradient-primary">
            <div className="stat-emoji"><Backpack /></div>
            <div className="stat-content">
              <div className="stat-value">{stats.general.totalTravels}</div>
              <div className="stat-label">Podróży</div>
            </div>
          </div>
          <div className="stat-card gradient-secondary">
            <div className="stat-emoji"><Globe /></div>
            <div className="stat-content">
              <div className="stat-value">{stats.general.totalCountries}</div>
              <div className="stat-label">Krajów</div>
            </div>
          </div>
          <div className="stat-card gradient-tertiary">
            <div className="stat-emoji"><Route /></div>
            <div className="stat-content">
              <div className="stat-value">{Math.round(stats.general.totalDistanceKm).toLocaleString('pl-PL')}</div>
              <div className="stat-label">Kilometrów</div>
            </div>
          </div>
          <div className="stat-card gradient-quaternary">
            <div className="stat-emoji"><Camera /></div>
            <div className="stat-content">
              <div className="stat-value">{stats.photos.total}</div>
              <div className="stat-label">Zdjęć</div>
            </div>
          </div>
          <div className="stat-card gradient-quinary">
            <div className="stat-emoji"><ShoppingBag /></div>
            <div className="stat-content">
              <div className="stat-value">{stats.general.totalSouvenirs ?? 0}</div>
              <div className="stat-label">Zakupów</div>
            </div>
          </div>
          <div className="stat-card gradient-senary">
            <div className="stat-emoji"><Wallet /></div>
            <div className="stat-content">
              <div className="stat-value">{Math.round(stats.financial.totalPln).toLocaleString('pl-PL')}</div>
              <div className="stat-label">PLN wydano</div>
            </div>
          </div>
        </div>
      )}

      {/* ── Dashboard Secondary Grid ── */}
      {(topCountries.length > 0 || continentStats.length > 0 || longestTravels.length > 0) && (
        <div className="dashboard-secondary-grid">

          {/* Top Countries */}
          <div className="dashboard-panel top-countries-panel">
            <div className="panel-header">
              <h3><Trophy size={17} /> Najpopularniejsze kraje</h3>
            </div>
            <div className="top-countries-list">
              {topCountries.map((country: { name: string; visits: number; totalDays: number; lastVisit?: string }, i: number) => (
                <div key={country.name} className={`top-country-item ${i === 0 ? 'medal-gold' : i === 1 ? 'medal-silver' : i === 2 ? 'medal-bronze' : ''}`}>
                  <div className="top-country-rank">
                    {i < 3 ? <Trophy size={14} /> : i + 1}
                  </div>
                  <div className="top-country-info">
                    <h4>{country.name}</h4>
                    <div className="top-country-stats">
                      <span className="stat-highlight"><strong>{country.totalDays}</strong> {pluralizeDni(country.totalDays)}</span>
                      <span>{country.visits} {pluralizeWizyt(country.visits)}</span>
                      {country.lastVisit && (
                        <span className="last-visit">{new Date(country.lastVisit).getFullYear()}</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Continent Stats */}
          <div className="dashboard-panel continent-stats-panel">
            <div className="panel-header">
              <h3><Globe size={17} /> Kontynenty</h3>
            </div>
            <div className="continent-stats-list">
              {continentStats.map((cont: { name: string; countriesCount: number; travels: number; totalDays: number; totalExpenses: number; totalPhotos: number }) => (
                <div key={cont.name} className="continent-item">
                  <div className="continent-emoji" aria-hidden="true">{continentSymbol(cont.name)}</div>
                  <div className="continent-info">
                    <h4>{cont.name}</h4>
                    <div className="continent-stats">
                      <span className="stat-highlight"><strong>{cont.totalDays}</strong> {pluralizeDni(cont.totalDays)}</span>
                      <span>{cont.countriesCount} {cont.countriesCount === 1 ? 'kraj' : cont.countriesCount < 5 ? 'kraje' : 'krajów'}</span>
                      <span>{cont.travels} {pluralizePodrozy(cont.travels)}</span>
                      <span>{Math.round(cont.totalExpenses).toLocaleString('pl-PL')} PLN</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Longest Travels */}
          <div className="dashboard-panel longest-travels-panel">
            <div className="panel-header">
              <h3>Najdłuższe podróże</h3>
            </div>
            <div className="longest-travels-list">
              {longestTravels.map((t: { id: string; name: string; startDate: string; endDate: string; countries: string[]; daysTotal: number }, i: number) => (
                <div key={t.id} className={`longest-travel-item ${i === 0 ? 'medal-gold' : i === 1 ? 'medal-silver' : i === 2 ? 'medal-bronze' : ''}`}
                  onClick={() => window.location.href = withBase(`/travel/${t.id}`)}
                  style={{ cursor: 'pointer' }}
                >
                  <div className="longest-travel-rank">
                    {i < 3 ? <Trophy size={14} /> : i + 1}
                  </div>
                  <div className="longest-travel-content">
                    <div className="longest-travel-header">
                      <h4>{t.name}</h4>
                    </div>
                    <div className="longest-travel-info">
                      <span className="longest-travel-days">
                        <strong>{t.daysTotal}</strong> {pluralizeDni(t.daysTotal)}
                      </span>
                      {t.startDate && t.endDate && (
                        <span className="longest-travel-dates">
                          <CalendarDays size={12} /> {t.startDate.slice(0, 7)} – {t.endDate.slice(0, 7)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      )}

      {/* ── Travel Cards Section ── */}
      <div className="travel-cards-section">
        <div className="view-header">
          <h2 className="section-title">
            {filtered.length !== travels.length && (
              <span className="filter-badge">{filtered.length} z {travels.length}</span>
            )}
          </h2>
          <div className="view-actions">
            <div className="dashboard-filters">
              <select
                value={filterCountry}
                onChange={e => setFilterCountry(e.target.value)}
                className="filter-select"
              >
                <option value="">Wszystkie kraje</option>
                {meta?.countries?.map((c: string) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={filterYear}
                onChange={e => setFilterYear(e.target.value)}
                className="filter-select"
              >
                <option value="">Wszystkie lata</option>
                {meta?.years?.map((y: string) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
              {(filterCountry || filterYear || search) && (
                <button
                  className="filter-clear-btn"
                  onClick={() => { setFilterCountry(''); setFilterYear(''); setSearch('') }}
                >
                  Wyczyść
                </button>
              )}
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="travel-cards-grid">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="travel-card" style={{ height: 250, background: 'var(--glass-bg-medium)', animation: 'pulse 2s infinite' }} />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Globe} title="Brak podróży" description="Zmień kryteria filtrowania" />
        ) : (
          <div className="travel-cards-grid">
            {filtered.map(travel => (
              <TravelCard
                key={travel.id}
                travel={travel}
                expensePln={stats?.financial?.byTravel?.[travel.id]}
              />
            ))}
          </div>
        )}
      </div>

    </div>
  )
}
