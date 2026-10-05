import { useState, useMemo, useDeferredValue } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../api/travels'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import TravelCard from '../components/travel/TravelCard'
import EmptyState from '../components/ui/EmptyState'
import type { TravelSummary, Statistics } from '../types'
import AppIcon, { ContinentIcon } from '../components/icons/AppIcon'
import { useUIStore } from '../stores/uiStore'
import { useCountUp } from '../hooks/useCountUp'
import { pluralize } from '../utils/formatters'
import { Globe } from '../components/icons/appIconAdapter'

const EARTH_CIRCUMFERENCE_KM = 40_075

const nf = new Intl.NumberFormat('pl-PL')

function CountUp({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const v = useCountUp(value)
  return <>{v.toLocaleString('pl-PL', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</>
}

function Odometer({ km }: { km: number }) {
  const shown = Math.round(useCountUp(km, 1800))
  const digits = String(shown).padStart(Math.max(6, String(Math.round(km)).length), '0').split('')
  const laps = km / EARTH_CIRCUMFERENCE_KM
  return (
    <div className="dash-odometer" aria-label={`${nf.format(Math.round(km))} kilometrów`}>
      <div className="dash-odometer-digits" aria-hidden="true">
        {digits.map((d, i) => (
          <span key={i} className={i < digits.length - String(Math.round(km)).length ? 'is-lead' : ''}>{d}</span>
        ))}
        <span className="dash-odometer-unit">km</span>
      </div>
      <p className="dash-odometer-note">
        To <strong>{laps.toLocaleString('pl-PL', { maximumFractionDigits: 1 })}×</strong> obwód Ziemi
        {laps >= 1 ? ' — tyle razy można by okrążyć planetę po równiku.' : ` — brakuje ${nf.format(Math.round(EARTH_CIRCUMFERENCE_KM - km))} km do pełnego okrążenia.`}
      </p>
    </div>
  )
}

interface Summary {
  distanceKm: number
  travels: number
  countries: number
  cities: number
  days: number
  photos?: number
  purchases?: number
  spentPln?: number
}

/** Full numbers come from /statistics; when that endpoint is locked (demo,
 *  free plan) the same figures are rebuilt from the travel list. */
function summarize(stats: Statistics | undefined, travels: TravelSummary[]): Summary | null {
  if (stats) {
    return {
      distanceKm: stats.general.totalDistanceKm,
      travels: stats.general.totalTravels,
      countries: stats.general.totalCountries,
      cities: stats.general.totalCities,
      days: stats.general.totalDays,
      photos: stats.photos.total,
      purchases: stats.general.totalSouvenirs ?? 0,
      spentPln: Math.round(stats.financial.totalPln),
    }
  }
  if (!travels.length) return null
  return {
    distanceKm: travels.reduce((s, t) => s + (t.totalDistanceKm ?? 0), 0),
    travels: travels.length,
    countries: new Set(travels.flatMap(t => t.countries)).size,
    cities: travels.reduce((s, t) => s + (t.citiesCount ?? 0), 0),
    days: travels.reduce((s, t) => s + (t.durationDays ?? 0), 0),
    photos: travels.some(t => (t.photoCount ?? 0) > 0) ? travels.reduce((s, t) => s + (t.photoCount ?? 0), 0) : undefined,
  }
}

function Ledger({ summary }: { summary: Summary }) {
  const items: Array<{ icon: Parameters<typeof AppIcon>[0]['name']; value?: number; label: string; to?: string }> = [
    { icon: 'trips', value: summary.travels, label: 'podróży' },
    { icon: 'countries', value: summary.countries, label: 'krajów', to: '/countries' },
    { icon: 'city', value: summary.cities, label: 'miast' },
    { icon: 'calendar', value: summary.days, label: 'dni w drodze' },
    { icon: 'camera', value: summary.photos, label: 'zdjęć', to: '/gallery' },
    { icon: 'gift', value: summary.purchases, label: 'zakupów', to: '/attractions' },
    { icon: 'wallet', value: summary.spentPln, label: 'PLN wydatków', to: '/expenses' },
  ]
  return (
    <dl className="dash-ledger">
      {items.filter(item => item.value != null).map(item => {
        const body = (
          <>
            <dt><AppIcon name={item.icon} size={15} />{item.label}</dt>
            <dd className="num"><CountUp value={item.value!} /></dd>
          </>
        )
        return item.to
          ? <Link key={item.label} to={item.to} className="dash-ledger-item is-link">{body}</Link>
          : <div key={item.label} className="dash-ledger-item">{body}</div>
      })}
    </dl>
  )
}

function BarList<T>({ rows, value, render, max }: {
  rows: T[]
  value: (row: T) => number
  render: (row: T, i: number) => React.ReactNode
  max?: number
}) {
  const top = max ?? Math.max(1, ...rows.map(value))
  return (
    <ol className="dash-barlist">
      {rows.map((row, i) => (
        <li key={i} style={{ '--p': value(row) / top } as React.CSSProperties}>
          {render(row, i)}
        </li>
      ))}
    </ol>
  )
}

export default function DashboardPage() {
  const dashboardStatsCollapsed = useUIStore(s => s.dashboardStatsCollapsed)
  const [filterCountry, setFilterCountry] = useState('')
  const [filterYear, setFilterYear] = useState('')
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)

  const { data: travels = [], isLoading } = useQuery<TravelSummary[]>({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })

  const { data: meta } = useQuery({
    queryKey: queryKeys.travels.meta(),
    queryFn: travelsApi.meta,
  })

  const { data: stats } = useQuery<Statistics>({
    queryKey: queryKeys.statistics.general(),
    queryFn: statisticsApi.general,
  })

  const filtered = useMemo(() => {
    let result = travels
    if (filterCountry) result = result.filter(t => t.countries.includes(filterCountry))
    if (filterYear) result = result.filter(t => t.startDate?.startsWith(filterYear))
    const q = deferredSearch.trim().toLocaleLowerCase('pl-PL')
    if (q) {
      result = result.filter(t =>
        t.name.toLocaleLowerCase('pl-PL').includes(q) ||
        t.countries.some(c => c.toLocaleLowerCase('pl-PL').includes(q)),
      )
    }
    return result
  }, [travels, filterCountry, filterYear, deferredSearch])

  /** Chronological plate numbers: the oldest travel is No. 1. */
  const plateNumbers = useMemo(() => {
    const sorted = [...travels].sort((a, b) => (a.startDate ?? '').localeCompare(b.startDate ?? ''))
    return new Map(sorted.map((t, i) => [t.id, i + 1]))
  }, [travels])

  const byYear = useMemo(() => {
    const groups = new Map<string, TravelSummary[]>()
    for (const t of filtered) {
      const year = t.startDate?.slice(0, 4) || 'Bez daty'
      if (!groups.has(year)) groups.set(year, [])
      groups.get(year)!.push(t)
    }
    return [...groups.entries()].sort(([a], [b]) => b.localeCompare(a))
  }, [filtered])

  const latest = travels[0]
  const summary = useMemo(() => summarize(stats, travels), [stats, travels])
  const topCountries = stats?.dashboard?.topCountries ?? []
  const longestTravels = stats?.dashboard?.longestTravels ?? []
  const continentStats = stats?.dashboard?.continentStats ?? []
  const hasFilters = !!(filterCountry || filterYear || search)

  return (
    <div className="dashboard-view">
      {summary && !dashboardStatsCollapsed && (
        <section className="dash-hero" aria-label="Podsumowanie wszystkich podróży">
          <div className="dash-hero-main">
            <p className="dash-hero-kicker">Przebyty dystans we wszystkich podróżach</p>
            <Odometer km={summary.distanceKm} />
            {latest && (
              <Link to={`/travel/${latest.id}`} className="dash-latest">
                <span className="dash-latest-label">Ostatnia podróż</span>
                <span className="dash-latest-name">{latest.name}</span>
                <AppIcon name="arrow-right" size={16} />
              </Link>
            )}
          </div>
          <Ledger summary={summary} />
        </section>
      )}

      {!dashboardStatsCollapsed && (topCountries.length > 0 || continentStats.length > 0 || longestTravels.length > 0) && (
        <section className="dash-panels" aria-label="Rankingi">
          <div className="dash-panel">
            <h2 className="dash-panel-title">Kraje z największą liczbą dni</h2>
            <BarList
              rows={topCountries}
              value={c => c.totalDays}
              render={(c, i) => (
                <>
                  <span className="dash-rank num">{i + 1}</span>
                  <span className="dash-bar-name">{c.name}</span>
                  <span className="dash-bar-meta">{pluralize(c.visits, 'wizyta', 'wizyty', 'wizyt')}{c.lastVisit ? `, ostatnio ${new Date(c.lastVisit).getFullYear()}` : ''}</span>
                  <span className="dash-bar-value num">{c.totalDays} d</span>
                </>
              )}
            />
          </div>

          <div className="dash-panel">
            <h2 className="dash-panel-title">Kontynenty</h2>
            <ul className="dash-continents">
              {continentStats.map(c => (
                <li key={c.name}>
                  <ContinentIcon name={c.name} size={40} />
                  <div className="dash-continent-body">
                    <strong>{c.name}</strong>
                    <span>
                      {pluralize(c.countriesCount, 'kraj', 'kraje', 'krajów')}, {pluralize(c.travels, 'podróż', 'podróże', 'podróży')}
                    </span>
                  </div>
                  <div className="dash-continent-figs">
                    <span className="num">{c.totalDays} d</span>
                    <span className="num">{nf.format(Math.round(c.totalExpenses))} zł</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="dash-panel">
            <h2 className="dash-panel-title">Najdłuższe podróże</h2>
            <BarList
              rows={longestTravels}
              value={t => t.daysTotal}
              render={(t, i) => (
                <Link to={`/travel/${t.id}`} className="dash-bar-link">
                  <span className="dash-rank num">{i + 1}</span>
                  <span className="dash-bar-name">{t.name}</span>
                  <span className="dash-bar-meta">{t.startDate?.slice(0, 7)}</span>
                  <span className="dash-bar-value num">{t.daysTotal} d</span>
                </Link>
              )}
            />
          </div>
        </section>
      )}

      <section className="travel-cards-section" aria-label="Lista podróży">
        <div className="dash-toolbar">
          <h2 className="dash-toolbar-title">
            Podróże
            <span className="dash-toolbar-count num">
              {hasFilters ? `${filtered.length} z ${travels.length}` : travels.length}
            </span>
          </h2>
          <div className="dash-toolbar-filters">
            <label className="dash-search">
              <AppIcon name="search" size={15} />
              <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Nazwa lub kraj"
                aria-label="Filtruj podróże po nazwie lub kraju"
              />
            </label>
            <select value={filterCountry} onChange={e => setFilterCountry(e.target.value)} className="filter-select" aria-label="Kraj">
              <option value="">Wszystkie kraje</option>
              {meta?.countries?.map((c: string) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={filterYear} onChange={e => setFilterYear(e.target.value)} className="filter-select" aria-label="Rok">
              <option value="">Wszystkie lata</option>
              {meta?.years?.map((y: string) => <option key={y} value={y}>{y}</option>)}
            </select>
            {hasFilters && (
              <button type="button" className="filter-clear-btn" onClick={() => { setFilterCountry(''); setFilterYear(''); setSearch('') }}>
                <AppIcon name="close" size={14} /> Wyczyść
              </button>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className="travel-cards-grid">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="travel-card-skeleton skeleton" />)}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Globe} title="Żadna podróż nie pasuje do filtrów" description="Zmień kraj, rok albo wyszukiwaną frazę — lub wyczyść filtry." />
        ) : (
          byYear.map(([year, items]) => {
            const days = items.reduce((s, t) => s + (t.durationDays ?? 0), 0)
            const countries = new Set(items.flatMap(t => t.countries)).size
            return (
              <div className="dash-year" key={year}>
                <header className="dash-year-head">
                  <h3 className="dash-year-num num">{year}</h3>
                  <div className="dash-year-facts">
                    <span>{pluralize(items.length, 'podróż', 'podróże', 'podróży')}</span>
                    <span>{pluralize(days, 'dzień', 'dni', 'dni')}</span>
                    <span>{pluralize(countries, 'kraj', 'kraje', 'krajów')}</span>
                  </div>
                </header>
                <div className="travel-cards-grid">
                  {items.map(travel => (
                    <TravelCard
                      key={travel.id}
                      travel={travel}
                      plate={plateNumbers.get(travel.id)}
                      expensePln={stats?.financial?.byTravel?.[travel.id]}
                    />
                  ))}
                </div>
              </div>
            )
          })
        )}
      </section>
    </div>
  )
}
