import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AirVent, Bed, Building2, Calculator,
  Hotel, LogIn, MapPin, Moon, Search, Trees, WashingMachine, Wifi,
  Utensils, Calendar, CreditCard, Globe,
} from 'lucide-react'
import { accommodationsApi, travelsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { formatCurrency, formatPriceWithPln } from '../utils/formatters'
import { getFlagEmoji } from '../utils/countryFlags'
import { imgUrl } from '../utils/imageUrl'
import { accommodationNights, effectiveCheckIn, effectiveCheckOut } from '../utils/accommodation'
import ImageWithFallback from '../components/ui/ImageWithFallback'
import EmptyState from '../components/ui/EmptyState'
import { useUIStore } from '../stores/uiStore'
import { providerLogo, accommodationAddress, formatNumericDate, stayDateRange, pricePerNightPln } from '../components/accommodation/AccommodationModal'
import { useEntityModal } from '../stores/entityModalStore'

function AccommodationsTable({ items, onRowClick }: { items: any[]; onRowClick: (acc: any) => void }) {
  return (
    <div className="tab-table-container">
      <table className="tab-table">
        <thead>
          <tr>
            <th>Nazwa</th>
            <th>Adres</th>
            <th>Zameldowanie</th>
            <th>Wymeldowanie</th>
            <th>Noce</th>
            <th style={{ textAlign: 'right' }}>Koszt</th>
            <th>Podróż</th>
          </tr>
        </thead>
        <tbody>
          {items.map((acc: any, i: number) => {
            const nights = accommodationNights(acc)
            return (
              <tr key={acc.id ?? `${acc.travelId}-${i}`} onClick={() => onRowClick(acc)} style={{ cursor: 'pointer' }}>
                <td style={{ fontWeight: 500 }}>{acc.name}</td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{accommodationAddress(acc)}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatNumericDate(effectiveCheckIn(acc)) ?? '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatNumericDate(effectiveCheckOut(acc)) ?? '—'}</td>
                <td>{nights > 0 ? nights : '—'}</td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {acc.price ? formatPriceWithPln(acc.price, acc.currency || 'PLN', acc.pricePln) : '—'}
                </td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{acc.travelName ?? '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default function AccommodationsPage() {
  const openEntity = useEntityModal(s => s.openEntity)
  const showStay = (acc: any) => openEntity({ kind: 'accommodation', record: acc })
  const { accommodationsLayout } = useUIStore()
  const [search, setSearch] = useState('')
  const [country, setCountry] = useState('')
  const [travelFilter, setTravelFilter] = useState('')
  const [provider, setProvider] = useState('')

  const { data: accommodations = [], isLoading } = useQuery({
    queryKey: queryKeys.accommodations.all({ search }),
    queryFn: () => accommodationsApi.list({ search }),
  })
  const { data: travels = [] } = useQuery({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })

  const filtered = (accommodations as any[])
    .filter((a: any) => {
      const q = search.toLowerCase()
      if (q && ![a.name, a.city, a.address].some(v => String(v ?? '').toLowerCase().includes(q))) return false
      if (country && a.country !== country) return false
      if (travelFilter && String(a.travelId) !== travelFilter) return false
      if (provider && a.provider !== provider) return false
      return true
    })
    .sort((a: any, b: any) => {
      const aCheckIn = effectiveCheckIn(a)
      const bCheckIn = effectiveCheckIn(b)
      const aTime = aCheckIn ? new Date(aCheckIn).getTime() : Number.MAX_SAFE_INTEGER
      const bTime = bCheckIn ? new Date(bCheckIn).getTime() : Number.MAX_SAFE_INTEGER
      return bTime - aTime
    })

  const countries = [...new Set((accommodations as any[]).map((a: any) => a.country).filter(Boolean))].sort() as string[]
  const providers = [...new Set((accommodations as any[]).map((a: any) => a.provider).filter(Boolean))].sort() as string[]

  const stats = useMemo(() => {
    const totalNights = filtered.reduce((sum, acc) => sum + accommodationNights(acc), 0)
    const totalCost = filtered.reduce((sum, acc) => sum + (
      Number(acc.pricePln ?? (String(acc.currency || 'PLN').toUpperCase() === 'PLN' ? acc.price : 0)) || 0
    ), 0)
    return {
      totalNights,
      totalCost,
      avgCostPerNight: totalNights > 0 ? totalCost / totalNights : 0,
      countries: new Set(filtered.map(acc => acc.country).filter(Boolean)).size,
      avgStayLength: filtered.length > 0 ? totalNights / filtered.length : 0,
    }
  }, [filtered])

  const resetFilters = () => {
    setSearch('')
    setCountry('')
    setTravelFilter('')
    setProvider('')
  }

  return (
    <div className="page-container accommodations-view accommodations-page-view">
      <div className="filter-panel">
        <div className="filter-row">
          <div className="filter-group">
            <label><Hotel size={12} /> Podróż</label>
            <select className="filter-select" value={travelFilter} onChange={e => setTravelFilter(e.target.value)}>
              <option value="">Wszystkie podróże</option>
              {(travels as any[]).map((travel: any) => <option key={travel.id} value={travel.id}>{travel.name}</option>)}
            </select>
          </div>
          <div className="filter-group">
            <label><MapPin size={12} /> Kraj</label>
            <select className="filter-select" value={country} onChange={e => setCountry(e.target.value)}>
              <option value="">Wszystkie kraje</option>
              {countries.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="filter-group">
            <label><Building2 size={12} /> Usługodawca</label>
            <select className="filter-select" value={provider} onChange={e => setProvider(e.target.value)}>
              <option value="">Wszyscy</option>
              {providers.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div className="filter-group">
            <label><Search size={12} /> Szukaj</label>
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Nazwa, miasto, adres..."
              className="filter-select"
            />
          </div>
          {(search || country || travelFilter || provider) && (
            <button className="filter-clear-btn accommodations-reset" type="button" onClick={resetFilters}>Wyczyść</button>
          )}
        </div>
      </div>

      <div className="global-stats accommodations-stats accommodations-page-stats">
        <div className="stat-card gradient-primary"><div className="stat-emoji"><Hotel /></div><div className="stat-content"><div className="stat-value">{filtered.length}</div><div className="stat-label">Noclegów</div></div></div>
        <div className="stat-card gradient-secondary"><div className="stat-emoji"><Moon /></div><div className="stat-content"><div className="stat-value">{stats.totalNights}</div><div className="stat-label">Nocy</div></div></div>
        <div className="stat-card gradient-tertiary"><div className="stat-emoji"><CreditCard /></div><div className="stat-content"><div className="stat-value">{Math.round(stats.totalCost).toLocaleString('pl-PL')}</div><div className="stat-label">PLN wydano</div></div></div>
        <div className="stat-card gradient-quaternary"><div className="stat-emoji"><Calculator /></div><div className="stat-content"><div className="stat-value">{Math.round(stats.avgCostPerNight).toLocaleString('pl-PL')}</div><div className="stat-label">PLN za noc</div></div></div>
        <div className="stat-card gradient-quinary"><div className="stat-emoji"><Globe /></div><div className="stat-content"><div className="stat-value">{stats.countries}</div><div className="stat-label">Krajów</div></div></div>
        <div className="stat-card gradient-senary"><div className="stat-emoji"><Calendar /></div><div className="stat-content"><div className="stat-value">{stats.avgStayLength.toFixed(1)}</div><div className="stat-label">Nocy średnio</div></div></div>
      </div>

      {isLoading ? (
        <div className="souvenirs-container grid accommodations-container">
          {Array.from({ length: 8 }).map((_, i) => <div key={i} className="souvenir-card accommodation-card accommodation-list-card" style={{ height: 430, animation: 'pulse 2s infinite' }} />)}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Building2} title="Brak noclegów" description="Nie znaleziono żadnych noclegów" />
      ) : accommodationsLayout === 'table' ? (
        <AccommodationsTable items={filtered} onRowClick={showStay} />
      ) : (
        <div className="souvenirs-container grid accommodations-container">
          {filtered.map((acc: any, i: number) => (
            <AccommodationCard key={acc.id ?? `${acc.travelId}-${i}`} acc={acc} onClick={() => showStay(acc)} />
          ))}
        </div>
      )}

    </div>
  )
}

function AccommodationCard({ acc, onClick }: { acc: any; onClick: () => void }) {
  const photos: string[] = acc.photos ?? []
  const firstPhoto = photos[0]
  const nights = accommodationNights(acc)
  const flagEmoji = acc.country ? getFlagEmoji(acc.country) : ''
  const logo = providerLogo(acc.provider)
  const dateRange = stayDateRange(acc)
  const perNightPln = pricePerNightPln(acc, nights)

  return (
    <button className="souvenir-card accommodation-card accommodation-list-card" type="button" onClick={onClick}>
      {firstPhoto ? (
        <div className="souvenir-image accommodation-card-image">
          <ImageWithFallback src={imgUrl(firstPhoto)} alt={acc.name} />
          <div className="accommodation-card-title-overlay">
            {acc.name}
          </div>
          {flagEmoji && (
            <div className="travel-card-flags accommodation-flag-badge">
              <div className="travel-card-flag-slot" title={acc.country}>
                <span className={`travel-card-flag-emoji ${flagEmoji}`}></span>
              </div>
            </div>
          )}
          {logo && (
            <div className="souvenir-type-badge accommodation-provider-badge" title={acc.provider}>
              <img src={logo} alt={acc.provider} />
            </div>
          )}
        </div>
      ) : logo && (
        <div className="souvenir-image accommodation-card-image" style={{ background: 'var(--bg-secondary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' }}>
            <img src={logo} alt={acc.provider} style={{ width: 48, height: 48, objectFit: 'contain', opacity: 0.5 }} />
          </div>
          <div className="accommodation-card-title-overlay">
            {acc.name}
          </div>
          {flagEmoji && (
            <div className="travel-card-flags accommodation-flag-badge">
              <div className="travel-card-flag-slot" title={acc.country}>
                <span className={`travel-card-flag-emoji ${flagEmoji}`}></span>
              </div>
            </div>
          )}
        </div>
      )}
      <div className="souvenir-content">
        {!firstPhoto && !logo && (
          <h3 className="souvenir-name" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <span style={{ flex: 1, textAlign: 'left' }}>{acc.name}</span>
            {flagEmoji && (
              <span className={flagEmoji} title={acc.country} style={{ fontSize: '1.1rem', flexShrink: 0, lineHeight: 1 }}></span>
            )}
          </h3>
        )}

        {(dateRange || nights > 0 || acc.beds || (acc.floor != null && acc.floor !== '')) && (
          <div className="souvenir-meta accommodation-stay-row">
            {dateRange && <span><LogIn size={13} /> {dateRange}</span>}
            {nights > 0 && <span title={`${nights} ${nights === 1 ? 'noc' : 'noce'}`}><Moon size={13} /> {nights}</span>}
            {acc.beds && <span title="Łóżka"><Bed size={13} /> {acc.beds}</span>}
            {acc.floor != null && acc.floor !== '' && <span title="Piętro"><Building2 size={13} /> {Number(acc.floor) === 0 ? 'parter' : acc.floor}</span>}
          </div>
        )}

        <div className="souvenir-footer accommodation-card-amenities">
          {acc.wifi && <span title="WiFi"><Wifi size={18} /></span>}
          {acc.airConditioning && <span title="Klimatyzacja"><AirVent size={18} /></span>}
          {acc.kitchen && <span title="Kuchnia"><Utensils size={18} /></span>}
          {acc.washingMachine && <span title="Pralka"><WashingMachine size={18} /></span>}
          {acc.balcony && <span title="Balkon"><Trees size={18} /></span>}
          {acc.elevator && <span title="Winda"><Building2 size={18} /></span>}
        </div>

        {acc.price ? (
          <div className="souvenir-footer">
            <div className="souvenir-price">{formatPriceWithPln(acc.price, acc.currency || 'PLN', acc.pricePln)}</div>
            {perNightPln && <span className="souvenir-location">{formatCurrency(perNightPln, 'PLN')}/noc</span>}
          </div>
        ) : null}

        <div className="souvenir-meta acc-card-address-bottom">
          <span>{accommodationAddress(acc)}</span>
        </div>

        {acc.travelName && (
          <div className="souvenir-travel-link">
            <Hotel size={14} />
            {acc.travelName}
          </div>
        )}

      </div>
    </button>
  )
}
