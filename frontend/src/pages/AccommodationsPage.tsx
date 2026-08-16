import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  AirVent, ArrowLeft, ArrowRight, Bed, Building2, Calculator,
  Hotel, LogIn, LogOut, MapPin, Moon, Search, Trees, WashingMachine, Wifi,
  Utensils, X, Calendar, CreditCard, Globe,
} from 'lucide-react'
import { accommodationsApi, travelsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { formatCurrency, formatPriceWithPln, pluralize } from '../utils/formatters'
import { getFlagEmoji } from '../utils/countryFlags'
import { imgUrl } from '../utils/imageUrl'
import { accommodationNights, effectiveCheckIn, effectiveCheckOut } from '../utils/accommodation'
import { withBase } from '../config/env'
import ImageWithFallback from '../components/ui/ImageWithFallback'
import EmptyState from '../components/ui/EmptyState'
import { useUIStore } from '../stores/uiStore'

const PROVIDER_LOGO: Record<string, string> = {
  airbnb: withBase('/icons/platforms/airbnb.svg'),
  booking: withBase('/icons/platforms/booking.svg'),
  'hotels.com': withBase('/icons/platforms/hotels.svg'),
  expedia: withBase('/icons/platforms/expedia.svg'),
  hostelworld: withBase('/icons/platforms/hostelworld.svg'),
  vrbo: withBase('/icons/platforms/vrbo.svg'),
  agoda: withBase('/icons/platforms/agoda.svg'),
}

function providerLogo(provider?: string): string | null {
  const key = (provider ?? '').toLowerCase()
  if (!key) return null
  return Object.entries(PROVIDER_LOGO).find(([name]) => key.includes(name))?.[1] ?? withBase('/icons/platforms/default.svg')
}

function accommodationAddress(acc: any): string {
  return acc.address || [acc.city, acc.country].filter(Boolean).join(', ')
}

function formatNumericDate(value?: string): string | null {
  if (!value) return null
  const d = value.slice(0, 10).split('-')
  return `${d[2]}-${d[1]}-${d[0]}`
}

function formatDateWithTime(value?: string): string | null {
  if (!value) return null
  const date = formatNumericDate(value)
  const time = value.length > 10 && value.includes('T') ? value.slice(11, 16) : null
  return time ? `${date} ${time}` : date
}

function stayDateRange(acc: any): string | null {
  const checkIn = formatNumericDate(effectiveCheckIn(acc))
  const checkOut = formatNumericDate(effectiveCheckOut(acc))
  if (checkIn && checkOut) return `${checkIn} — ${checkOut}`
  return checkIn || checkOut
}

function pricePerNightPln(acc: any, nights: number): number | null {
  if (nights <= 0) return null
  const totalPln = Number(acc.pricePln ?? (acc.currency === 'PLN' ? acc.price : null))
  if (!Number.isFinite(totalPln) || totalPln <= 0) return null
  return totalPln / nights
}

function field(label: string, value: React.ReactNode, icon?: React.ReactNode) {
  if (value == null || value === '' || value === false) return null
  return (
    <div className="expense-modal-field">
      <div className="expense-modal-field-label">{icon}{label}</div>
      <div className="expense-modal-field-value">{value}</div>
    </div>
  )
}

function AccommodationModal({ acc, onClose }: { acc: any; onClose: () => void }) {
  const [photoIndex, setPhotoIndex] = useState(0)
  const [fullscreenPhoto, setFullscreenPhoto] = useState<string | null>(null)
  const photos: string[] = acc.photos ?? []
  const nights = accommodationNights(acc)
  const pricePerNight = pricePerNightPln(acc, nights)
  const flagEmoji = acc.country ? getFlagEmoji(acc.country) : ''
  const logo = providerLogo(acc.provider)

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (fullscreenPhoto) {
        if (e.key === 'Escape') setFullscreenPhoto(null)
        else if (photos.length > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
          const current = Math.max(0, photos.indexOf(fullscreenPhoto))
          const direction = e.key === 'ArrowLeft' ? -1 : 1
          const next = (current + direction + photos.length) % photos.length
          setPhotoIndex(next)
          setFullscreenPhoto(photos[next])
        }
      } else if (e.key === 'Escape') onClose()
      else if (photos.length > 1 && e.key === 'ArrowLeft') setPhotoIndex(i => (i - 1 + photos.length) % photos.length)
      else if (photos.length > 1 && e.key === 'ArrowRight') setPhotoIndex(i => (i + 1) % photos.length)
    }
    document.addEventListener('keydown', handler)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handler)
      document.body.style.overflow = ''
    }
  }, [fullscreenPhoto, onClose, photos])

  const amenities = [
    acc.wifi && { label: 'WiFi', icon: <Wifi size={13} /> },
    acc.airConditioning && { label: 'Klimatyzacja', icon: <AirVent size={13} /> },
    acc.kitchen && { label: 'Kuchnia', icon: <Utensils size={13} /> },
    acc.washingMachine && { label: 'Pralka', icon: <WashingMachine size={13} /> },
    acc.balcony && { label: 'Balkon', icon: <Trees size={13} /> },
    acc.elevator && { label: 'Winda', icon: <Building2 size={13} /> },
  ].filter(Boolean) as Array<{ label: string; icon: React.ReactNode }>

  const goToPhoto = (index: number) => setPhotoIndex((index + photos.length) % photos.length)
  const openFullscreenPhoto = (index: number) => {
    const next = (index + photos.length) % photos.length
    setPhotoIndex(next)
    setFullscreenPhoto(photos[next])
  }
  const goToFullscreenPhoto = (index: number) => {
    const next = (index + photos.length) % photos.length
    setPhotoIndex(next)
    setFullscreenPhoto(photos[next])
  }
  const fullscreenIndex = fullscreenPhoto ? photos.indexOf(fullscreenPhoto) : -1

  return (
    <>
      <div className="expense-modal active" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
        <div className="expense-modal-content accommodation-expense-modal">
          <div className="expense-modal-header">
            <button className="expense-modal-close" onClick={onClose} title="Zamknij" type="button">
              <X size={15} />
            </button>
            {/* Provider logo or Hotel icon with flag overlay */}
            <div className="expense-modal-icon" style={{ position: 'relative', background: '#3182ce22', border: '2px solid #3182ce66', color: '#3182ce' }}>
              {logo
                ? <div style={{ width: '100%', height: '100%', padding: '8px', boxSizing: 'border-box', overflow: 'hidden', borderRadius: 'inherit' }}>
                    <img src={logo} alt={acc.provider ?? ''} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                  </div>
                : <Hotel size={26} />
              }
              {flagEmoji && (
                <span className={flagEmoji} style={{ position: 'absolute', bottom: -4, right: -4, fontSize: '0.85rem', lineHeight: 1, zIndex: 1 }} title={acc.country}></span>
              )}
            </div>
            <div className="expense-modal-title-section">
              <h3 className="expense-modal-title">{acc.name}</h3>
              <div className="accommodation-modal-address">
                <MapPin size={14} />
                {accommodationAddress(acc)}
              </div>
            </div>
          </div>

          <div className="expense-modal-body">
            {photos.length > 0 && (
              <div className="expense-modal-section">
                <div className="accommodation-carousel">
                  <div className="carousel-main-image">
                    <ImageWithFallback
                      src={imgUrl(photos[photoIndex])}
                      alt={acc.name}
                      onClick={() => openFullscreenPhoto(photoIndex)}
                    />
                    {photos.length > 1 && (
                      <>
                        <button className="carousel-nav carousel-prev" type="button" onClick={() => goToPhoto(photoIndex - 1)}>
                          <ArrowLeft size={20} />
                        </button>
                        <button className="carousel-nav carousel-next" type="button" onClick={() => goToPhoto(photoIndex + 1)}>
                          <ArrowRight size={20} />
                        </button>
                        <div className="carousel-counter">{photoIndex + 1} / {photos.length}</div>
                      </>
                    )}
                  </div>
                  {photos.length > 1 && (
                    <div className="carousel-thumbnails">
                      {photos.map((photo, index) => (
                        <button
                          key={`${photo}-${index}`}
                          className={`carousel-thumbnail${index === photoIndex ? ' active' : ''}`}
                          type="button"
                          onClick={() => setPhotoIndex(index)}
                        >
                          <img src={imgUrl(photo)} alt="" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="expense-modal-section">
              <div className="expense-modal-grid">
                {field('Zameldowanie', formatDateWithTime(effectiveCheckIn(acc)), <LogIn size={12} />)}
                {field('Wymeldowanie', formatDateWithTime(effectiveCheckOut(acc)), <LogOut size={12} />)}
                {field('Noce', nights > 0 ? pluralize(nights, 'noc', 'noce', 'nocy') : null, <Moon size={12} />)}
                {field('Łóżka', acc.beds ? `${acc.beds} ${acc.beds === 1 ? 'łóżko' : 'łóżka'}` : null, <Bed size={12} />)}
                {field('Piętro', acc.floor != null && acc.floor !== '' ? (Number(acc.floor) === 0 ? 'Parter' : `Piętro ${acc.floor}`) : null, <Building2 size={12} />)}
                {field('Usługodawca', acc.provider, <Hotel size={12} />)}
                {field('Koszt całkowity', acc.price ? formatPriceWithPln(acc.price, acc.currency || 'PLN', acc.pricePln) : null)}
                {field('Cena za noc', pricePerNight ? `${formatCurrency(pricePerNight, 'PLN')}/noc` : null, <Calculator size={12} />)}
              </div>
            </div>

            {amenities.length > 0 && (
              <div className="expense-modal-section">
                <div className="expense-modal-grid">
                  {amenities.map(amenity => (
                    <div key={amenity.label} className="expense-modal-field accommodation-amenity-field">
                      <div className="expense-modal-field-label">{amenity.icon}{amenity.label}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {acc.travelName && (
              <div className="expense-modal-section">
                <div className="expense-modal-links">
                  <Link to={`/travel/${acc.travelId}`} className="expense-modal-link" onClick={onClose}>
                    <Hotel size={18} />
                    <div>
                      <div className="font-weight-600">{acc.travelName}</div>
                      <div className="font-size-0-75">Kliknij, aby przejść do podróży</div>
                    </div>
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {fullscreenPhoto && (
        <div className="fullscreen-image-modal" onClick={e => { if (e.target === e.currentTarget) setFullscreenPhoto(null) }}>
          <button className="fullscreen-close" type="button" onClick={() => setFullscreenPhoto(null)}>
            <X size={24} />
          </button>
          {photos.length > 1 && fullscreenIndex >= 0 && (
            <>
              <button
                className="fullscreen-nav fullscreen-prev"
                type="button"
                onClick={() => goToFullscreenPhoto(fullscreenIndex - 1)}
                title="Poprzednie zdjęcie"
              >
                <ArrowLeft size={26} />
              </button>
              <button
                className="fullscreen-nav fullscreen-next"
                type="button"
                onClick={() => goToFullscreenPhoto(fullscreenIndex + 1)}
                title="Następne zdjęcie"
              >
                <ArrowRight size={26} />
              </button>
              <div className="fullscreen-counter">{fullscreenIndex + 1} / {photos.length}</div>
            </>
          )}
          <img src={imgUrl(fullscreenPhoto)} alt="Zdjęcie noclegu" />
        </div>
      )}
    </>
  )
}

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
  const [selected, setSelected] = useState<any>(null)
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
        <AccommodationsTable items={filtered} onRowClick={setSelected} />
      ) : (
        <div className="souvenirs-container grid accommodations-container">
          {filtered.map((acc: any, i: number) => (
            <AccommodationCard key={acc.id ?? `${acc.travelId}-${i}`} acc={acc} onClick={() => setSelected(acc)} />
          ))}
        </div>
      )}

      {selected && <AccommodationModal acc={selected} onClose={() => setSelected(null)} />}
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
