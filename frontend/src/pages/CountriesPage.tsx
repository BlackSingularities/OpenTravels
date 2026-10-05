import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { travelsApi } from '../api/travels'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { getCountryCode, getContinent } from '../utils/countryUtils'
import { formatDate, pluralize } from '../utils/formatters'
import { useEntityModal } from '../stores/entityModalStore'
import { useTopBarSlot } from '../hooks/useTopBarSlot'
import AppIcon from '../components/icons/AppIcon'
import RegistryList, { byDateAsc, byDateDesc, byNumberDesc, type RegistryColumn } from '../components/registry/RegistryList'
import type { CountryData } from '../components/countries/CountryModal'
import type { TravelSummary } from '../types'

/** Kraje: every visited country, built from the travels list (+ cities from statistics). */

const years = (c: CountryData) => {
  const a = c.firstVisit ? new Date(c.firstVisit).getFullYear() : null
  const b = c.lastVisit ? new Date(c.lastVisit).getFullYear() : null
  return a ? (b && b !== a ? `${a}–${b}` : String(a)) : ''
}

function CountryTile({ c, onOpen }: { c: CountryData; onOpen: () => void }) {
  return (
    <div role="button" tabIndex={0} className="reg-tile cty-tile" onClick={onOpen}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen() } }}>
      <span className="cty-flag">
        {c.code ? <img src={`https://flagcdn.com/${c.code}.svg`} alt={c.name} loading="lazy" /> : <AppIcon name="countries" size={34} />}
        {c.visits > 1 && <span className="cty-visits num">{c.visits}× odwiedzony</span>}
      </span>

      <span className="reg-tile-head">
        <span className="reg-kind"><AppIcon name="countries" size={14} />{c.continent ?? 'Świat'}</span>
        {years(c) && <span className="reg-date num">{years(c)}</span>}
      </span>
      <span className="reg-title">{c.name}</span>

      <span className="reg-facts">
        <span className="reg-fact"><AppIcon name="trips" size={12} />{pluralize(c.visits, 'podróż', 'podróże', 'podróży')}</span>
        <span className="reg-fact"><AppIcon name="calendar" size={12} />{pluralize(c.totalDays, 'dzień', 'dni', 'dni')}</span>
        {c.citiesCount > 0 && <span className="reg-fact"><AppIcon name="city" size={12} />{pluralize(c.citiesCount, 'miasto', 'miasta', 'miast')}</span>}
      </span>

      {c.travels.length > 0 && (
        <span className="cty-travels">
          {c.travels.slice(0, 3).map(t => (
            <Link key={t.id} to={`/travel/${t.id}`} className="cty-travel" onClick={e => e.stopPropagation()}>{t.name}</Link>
          ))}
          {c.travels.length > 3 && <span className="cty-travel is-more">+{c.travels.length - 3}</span>}
        </span>
      )}

      {c.lastVisit && (
        <span className="reg-tile-foot">
          <span className="reg-fact"><AppIcon name="clock" size={12} />ostatnio {formatDate(c.lastVisit, 'LLLL yyyy')}</span>
        </span>
      )}
    </div>
  )
}

export default function CountriesPage() {
  const slot = useTopBarSlot()
  const openEntity = useEntityModal(s => s.openEntity)
  const { data: travels = [], isLoading } = useQuery({ queryKey: queryKeys.travels.all(), queryFn: () => travelsApi.list() })
  const { data: stats } = useQuery({ queryKey: queryKeys.statistics.general(), queryFn: statisticsApi.general })

  const countries = useMemo(() => {
    const map: Record<string, CountryData> = {}
    const citiesByCountry: Record<string, string[]> = stats?.locations?.citiesByCountry ?? {}
    for (const travel of travels as TravelSummary[]) {
      if (!travel.countries?.length) continue
      const daysPerCountry = Math.ceil((travel.durationDays ?? 1) / travel.countries.length)
      for (const name of travel.countries) {
        const c = map[name] ??= {
          name, code: getCountryCode(name), continent: getContinent(name),
          visits: 0, totalDays: 0, citiesCount: citiesByCountry[name]?.length ?? 0,
          firstVisit: null, lastVisit: null, travels: [],
        }
        c.visits++
        c.totalDays += daysPerCountry
        c.travels.push(travel)
        if (!c.firstVisit || travel.startDate < c.firstVisit) c.firstVisit = travel.startDate
        if (!c.lastVisit || travel.startDate > c.lastVisit) c.lastVisit = travel.startDate
      }
    }
    return Object.values(map)
  }, [travels, stats])

  const continents = [...new Set(countries.map(c => c.continent).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'pl'))
  const columns: RegistryColumn<CountryData>[] = [
    { label: 'Kraj', cell: c => <strong>{c.name}</strong> },
    { label: 'Kontynent', cell: c => c.continent ?? '—' },
    { label: 'Podróże', num: true, cell: c => c.visits },
    { label: 'Dni', num: true, cell: c => c.totalDays },
    { label: 'Miasta', num: true, cell: c => c.citiesCount || '—' },
    { label: 'Lata', cell: c => years(c) || '—' },
  ]

  return (
    <div className="page-container" style={{ maxWidth: 'none' }}>
      <RegistryList<CountryData>
        items={countries}
        isLoading={isLoading}
        itemKey={c => c.name}
        dateOf={c => c.lastVisit ?? ''}
        searchText={c => [c.name, c.continent, ...c.travels.map(t => t.name)].filter(Boolean).join(' ')}
        searchPlaceholder="Kraj, podróż…"
        statsLabel="Podsumowanie krajów"
        statsSlot={slot}
        stats={list => {
          const top = [...list].sort((a, b) => b.totalDays - a.totalDays)[0]
          return [
            { icon: 'countries', label: 'Krajów', value: list.length },
            { icon: 'map', label: 'Kontynentów', value: new Set(list.map(c => c.continent).filter(Boolean)).size },
            { icon: 'calendar', label: 'Dni', value: list.reduce((s, c) => s + c.totalDays, 0) },
            { icon: 'city', label: 'Miast', value: list.reduce((s, c) => s + c.citiesCount, 0) },
            { icon: 'crown', label: 'Najdłużej', value: top ? top.name : '—' },
          ]
        }}
        chips={continents.map(k => ({ key: k, label: k, match: (c: CountryData) => c.continent === k }))}
        sorts={[
          { value: 'name', label: 'Nazwa A–Z', compare: (a, b) => a.name.localeCompare(b.name, 'pl') },
          { value: 'days', label: 'Najwięcej dni', compare: byNumberDesc(c => c.totalDays) },
          { value: 'visits', label: 'Najwięcej podróży', compare: byNumberDesc(c => c.visits) },
          { value: 'cities', label: 'Najwięcej miast', compare: byNumberDesc(c => c.citiesCount) },
          { value: 'last', label: 'Ostatnio odwiedzone', compare: byDateDesc(c => c.lastVisit ?? '') },
          { value: 'first', label: 'Najdawniej odwiedzone', compare: byDateAsc(c => c.firstVisit ?? '9999') },
        ]}
        ranges={[
          { key: 'last', label: 'Wizyta', kind: 'date', value: c => c.lastVisit },
          { key: 'days', label: 'Dni', kind: 'number', value: c => c.totalDays },
        ]}
        layout="grid"
        tile={c => <CountryTile c={c} onOpen={() => openEntity({ kind: 'country', record: c })} />}
        columns={columns}
        onOpen={c => openEntity({ kind: 'country', record: c })}
        tileMin={260}
        empty={{ icon: 'countries', title: 'Brak krajów' }}
      />
    </div>
  )
}
