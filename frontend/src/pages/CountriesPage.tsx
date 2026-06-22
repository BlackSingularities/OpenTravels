import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { travelsApi } from '../api/travels'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { Globe, Search, Calendar, Building2, Plane, X } from 'lucide-react'
import { getCountryCode, getContinent } from '../utils/countryUtils'
import EmptyState from '../components/ui/EmptyState'
import type { TravelSummary } from '../types'

interface CountryData {
  name: string
  code: string | null
  continent: string | null
  visits: number
  totalDays: number
  citiesCount: number
  firstVisit: string | null
  lastVisit: string | null
  travels: TravelSummary[]
}

const SORT_OPTIONS = [
  { value: 'name-asc',      label: 'Nazwa (A-Z)' },
  { value: 'name-desc',     label: 'Nazwa (Z-A)' },
  { value: 'visits-desc',   label: 'Najwięcej wizyt' },
  { value: 'days-desc',     label: 'Najwięcej dni' },
  { value: 'cities-desc',   label: 'Najwięcej miast' },
  { value: 'first-visit',   label: 'Pierwsza wizyta' },
  { value: 'last-visit',    label: 'Ostatnia wizyta' },
]

function CountryModal({ country, onClose }: { country: CountryData; onClose: () => void }) {
  const flagUrl = country.code ? `https://flagcdn.com/${country.code}.svg` : null
  const firstYear = country.firstVisit ? new Date(country.firstVisit).getFullYear() : null
  const lastYear  = country.lastVisit  ? new Date(country.lastVisit).getFullYear()  : null

  return (
    <div className="expense-modal active" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="expense-modal-content">
        <div className="expense-modal-header">
          <button className="expense-modal-close" onClick={onClose} title="Zamknij" type="button">
            <X size={15} />
          </button>
          <div className="expense-modal-icon" style={{ padding: 0, overflow: 'hidden', borderRadius: 'var(--radius-md)' }}>
            {flagUrl
              ? <img src={flagUrl} alt={country.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : <Globe size={22} />}
          </div>
          <div className="expense-modal-title-section">
            <h3 className="expense-modal-title">{country.name}</h3>
            {country.continent && (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 3 }}>{country.continent}</div>
            )}
          </div>
        </div>

        <div className="expense-modal-body">
          <div className="expense-modal-section">
            <div className="expense-modal-grid">
              <div className="expense-modal-field">
                <div className="expense-modal-field-label"><Plane size={12} />Liczba wizyt</div>
                <div className="expense-modal-field-value">{country.visits} {country.visits === 1 ? 'wizyta' : 'wizyt'}</div>
              </div>
              <div className="expense-modal-field">
                <div className="expense-modal-field-label"><Calendar size={12} />Łączne dni</div>
                <div className="expense-modal-field-value">{country.totalDays} {country.totalDays === 1 ? 'dzień' : 'dni'}</div>
              </div>
              {country.citiesCount > 0 && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><Building2 size={12} />Odwiedzone miasta</div>
                  <div className="expense-modal-field-value">{country.citiesCount}</div>
                </div>
              )}
              {firstYear && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><Calendar size={12} />Lata wizyt</div>
                  <div className="expense-modal-field-value">
                    {firstYear}{lastYear && lastYear !== firstYear ? ` → ${lastYear}` : ''}
                  </div>
                </div>
              )}
            </div>
          </div>

          {country.travels.length > 0 && (
            <div className="expense-modal-section">
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.5rem' }}>
                Podróże
              </div>
              <div className="country-travels">
                {country.travels.map(t => (
                  <Link key={t.id} to={`/travel/${t.id}`} className="country-travel-chip" onClick={onClose}>
                    {t.name}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function CountriesPage() {
  const [selected, setSelected] = useState<CountryData | null>(null)
  const [search, setSearch] = useState('')
  const [continent, setContinent] = useState('all')
  const [sort, setSort] = useState('name-asc')

  const { data: travels = [] } = useQuery({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })

  const { data: stats } = useQuery({
    queryKey: queryKeys.statistics.general(),
    queryFn: statisticsApi.general,
  })

  // Build country data from travels list
  const countryMap = useMemo(() => {
    const map: Record<string, CountryData> = {}
    const citiesByCountry: Record<string, string[]> = stats?.locations?.citiesByCountry ?? {}

    for (const travel of travels as TravelSummary[]) {
      if (!travel.countries?.length) continue
      const daysPerCountry = Math.ceil((travel.durationDays ?? 1) / travel.countries.length)

      for (const country of travel.countries) {
        if (!map[country]) {
          map[country] = {
            name: country,
            code: getCountryCode(country),
            continent: getContinent(country),
            visits: 0,
            totalDays: 0,
            citiesCount: citiesByCountry[country]?.length ?? 0,
            firstVisit: null,
            lastVisit: null,
            travels: [],
          }
        }
        const cd = map[country]
        cd.visits++
        cd.totalDays += daysPerCountry
        cd.travels.push(travel as TravelSummary)
        if (!cd.firstVisit || travel.startDate < cd.firstVisit) cd.firstVisit = travel.startDate
        if (!cd.lastVisit || travel.startDate > cd.lastVisit) cd.lastVisit = travel.startDate
      }
    }

    // Use stats cities data if available
    for (const [country, cities] of Object.entries(citiesByCountry)) {
      if (map[country]) map[country].citiesCount = cities.length
    }

    return map
  }, [travels, stats])

  const allCountries = useMemo(() => Object.values(countryMap), [countryMap])
  const continents = useMemo(() =>
    [...new Set(allCountries.map(c => c.continent).filter(Boolean) as string[])].sort(),
    [allCountries]
  )

  const sorted = useMemo(() => {
    let result = allCountries.filter(c => {
      if (continent !== 'all' && c.continent !== continent) return false
      if (search) {
        const q = search.toLowerCase()
        return c.name.toLowerCase().includes(q)
      }
      return true
    })

    switch (sort) {
      case 'name-asc':    return result.sort((a, b) => a.name.localeCompare(b.name, 'pl'))
      case 'name-desc':   return result.sort((a, b) => b.name.localeCompare(a.name, 'pl'))
      case 'visits-desc': return result.sort((a, b) => b.visits - a.visits)
      case 'days-desc':   return result.sort((a, b) => b.totalDays - a.totalDays)
      case 'cities-desc': return result.sort((a, b) => b.citiesCount - a.citiesCount)
      case 'first-visit': return result.sort((a, b) => {
        if (!a.firstVisit) return 1
        if (!b.firstVisit) return -1
        return a.firstVisit.localeCompare(b.firstVisit)
      })
      case 'last-visit': return result.sort((a, b) => {
        if (!a.lastVisit) return 1
        if (!b.lastVisit) return -1
        return b.lastVisit.localeCompare(a.lastVisit)
      })
      default: return result
    }
  }, [allCountries, continent, search, sort])

  // Global totals
  const totalDays   = sorted.reduce((s, c) => s + c.totalDays, 0)
  const totalCities = sorted.reduce((s, c) => s + c.citiesCount, 0)

  return (
    <div className="page-container">

      {/* ── Global stats ── */}
      <div className="global-stats" style={{ marginBottom: '1.5rem' }}>
        <div className="stat-card gradient-primary">
          <div className="stat-emoji">🌍</div>
          <div className="stat-content">
            <div className="stat-value">{allCountries.length}</div>
            <div className="stat-label">Krajów</div>
          </div>
        </div>
        <div className="stat-card gradient-secondary">
          <div className="stat-emoji">📅</div>
          <div className="stat-content">
            <div className="stat-value">{totalDays}</div>
            <div className="stat-label">Dni</div>
          </div>
        </div>
        <div className="stat-card gradient-tertiary">
          <div className="stat-emoji">🏙️</div>
          <div className="stat-content">
            <div className="stat-value">{totalCities}</div>
            <div className="stat-label">Miast</div>
          </div>
        </div>
        <div className="stat-card gradient-quaternary">
          <div className="stat-emoji">🌐</div>
          <div className="stat-content">
            <div className="stat-value">{continents.length}</div>
            <div className="stat-label">Kontynentów</div>
          </div>
        </div>
      </div>

      {/* ── Filters ── */}
      <div className="view-header" style={{ marginBottom: '1.25rem' }}>
        <div className="dashboard-filters">
          <div style={{ position: 'relative' }}>
            <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Szukaj kraju..."
              className="filter-select"
              style={{ paddingLeft: '2rem' }}
            />
          </div>
          <select value={continent} onChange={e => setContinent(e.target.value)} className="filter-select">
            <option value="all">Wszystkie kontynenty</option>
            {continents.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={sort} onChange={e => setSort(e.target.value)} className="filter-select">
            {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {(search || continent !== 'all') && (
            <button className="filter-clear-btn" onClick={() => { setSearch(''); setContinent('all') }}>
              ✕ Wyczyść
            </button>
          )}
        </div>
      </div>

      {/* ── Country grid ── */}
      {sorted.length === 0 ? (
        <EmptyState icon={Globe} title="Brak krajów" description="Nie znaleziono krajów spełniających kryteria" />
      ) : (
        <div className="countries-grid">
          {sorted.map(country => (
            <CountryCard key={country.name} country={country} onClick={() => setSelected(country)} />
          ))}
        </div>
      )}

      {selected && <CountryModal country={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}

function CountryCard({ country, onClick }: { country: CountryData; onClick: () => void }) {
  const flagUrl = country.code ? `https://flagcdn.com/${country.code}.svg` : null

  const firstYear = country.firstVisit ? new Date(country.firstVisit).getFullYear() : null
  const lastYear  = country.lastVisit  ? new Date(country.lastVisit).getFullYear()  : null

  return (
    <div className="travel-card country-card-new" onClick={onClick}>
      <div className="travel-card-image">
        {/* Flag as full-bleed background */}
        {flagUrl ? (
          <img src={flagUrl} alt={country.name} style={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.5s ease' }} loading="lazy" />
        ) : (
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg, #2b6cb0, #1a365d)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '4rem', opacity: 0.4 }}>🌍</div>
        )}

        {/* Continent badge — top right */}
        {country.continent && (
          <div className="country-continent-badge" style={{ zIndex: 10 }}>{country.continent}</div>
        )}

        {/* Overlay — title + stats at bottom */}
        <div className="travel-card-overlay">
          <div className="travel-card-overlay-content">
            {firstYear && (
              <div className="travel-card-year">
                {firstYear}{lastYear && lastYear !== firstYear ? ` → ${lastYear}` : ''}
              </div>
            )}
            <h3 className="travel-card-title" style={{ fontSize: '1.4rem' }}>{country.name}</h3>
            <div className="travel-card-stats">
              <div className="card-stat" title="Wizyty">
                <span className="card-stat-icon">✈️</span>
                <span className="card-stat-value">{country.visits}</span>
              </div>
              <div className="card-stat" title="Łączne dni">
                <span className="card-stat-icon">📅</span>
                <span className="card-stat-value">{country.totalDays}d</span>
              </div>
              {country.citiesCount > 0 && (
                <div className="card-stat" title="Odwiedzone miasta">
                  <span className="card-stat-icon">🏙️</span>
                  <span className="card-stat-value">{country.citiesCount}</span>
                </div>
              )}
            </div>
            {country.travels.length > 0 && (
              <div className="country-travels" style={{ marginTop: '0.4rem' }}>
                {country.travels.slice(0, 3).map(t => (
                  <Link key={t.id} to={`/travel/${t.id}`} className="country-travel-chip" onClick={e => e.stopPropagation()}>
                    {t.name}
                  </Link>
                ))}
                {country.travels.length > 3 && (
                  <span className="country-travel-chip more">+{country.travels.length - 3}</span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
