import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { accommodationsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import {
  Building2, ExternalLink, Wifi, Utensils, AirVent,
  WashingMachine, ArrowRight, LogIn, LogOut, MapPin, X, Globe
} from 'lucide-react'
import { formatDate, formatPriceWithPln } from '../utils/formatters'
import ImageWithFallback from '../components/ui/ImageWithFallback'
import EmptyState from '../components/ui/EmptyState'
import { imgUrl } from '../utils/imageUrl'

function AccommodationModal({ acc, onClose }: { acc: any; onClose: () => void }) {
  return (
    <div className="detail-modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="detail-modal">
        <div className="detail-modal-header" style={{ background: 'linear-gradient(135deg, #3182ce, #2c5282)' }}>
          {acc.photos?.[0] && (
            <div className="detail-modal-header-icon" style={{ overflow: 'hidden', borderRadius: 'var(--radius-md)' }}>
              <img src={imgUrl(acc.photos[0])} alt={acc.name} style={{ width: 44, height: 44, objectFit: 'cover' }} />
            </div>
          )}
          {!acc.photos?.[0] && (
            <div className="detail-modal-header-icon">
              <Building2 size={22} />
            </div>
          )}
          <div className="detail-modal-header-info">
            <div className="detail-modal-type">Nocleg</div>
            <div className="detail-modal-route">{acc.name}</div>
            {(acc.city || acc.country) && (
              <div className="detail-modal-subtitle">
                <MapPin size={10} style={{ display: 'inline' }} /> {[acc.city, acc.country].filter(Boolean).join(', ')}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginLeft: 'auto' }}>
            {acc.offerlink && (
              <a href={acc.offerlink} target="_blank" rel="noopener noreferrer"
                style={{ color: 'rgba(255,255,255,0.8)', display: 'flex', padding: '0.3rem' }}>
                <ExternalLink size={16} />
              </a>
            )}
            <button className="detail-modal-close" style={{ position: 'static' }} onClick={onClose}><X size={18} /></button>
          </div>
        </div>
        <div className="detail-modal-body">
          <div className="detail-fields-grid">
            {acc.checkIn && (
              <div className="detail-field">
                <div className="detail-field-label"><LogIn size={10} /> Check-in</div>
                <div className="detail-field-value">{formatDate(acc.checkIn, 'd MMM yyyy')}</div>
              </div>
            )}
            {acc.checkOut && (
              <div className="detail-field">
                <div className="detail-field-label"><LogOut size={10} /> Check-out</div>
                <div className="detail-field-value">{formatDate(acc.checkOut, 'd MMM yyyy')}</div>
              </div>
            )}
            {acc.price != null && acc.price > 0 && (
              <div className="detail-field">
                <div className="detail-field-label">Cena</div>
                <div className="detail-field-value">
                  {formatPriceWithPln(acc.price, acc.currency, acc.pricePln)}
                </div>
              </div>
            )}
            {acc.type && (
              <div className="detail-field">
                <div className="detail-field-label">Typ</div>
                <div className="detail-field-value">{acc.type}</div>
              </div>
            )}
          </div>
          {(acc.wifi || acc.kitchen || acc.airConditioning || acc.washingMachine) && (
            <div className="detail-modal-section">
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                {acc.wifi && <span className="acc-amenity wifi" title="WiFi"><Wifi size={13} /> WiFi</span>}
                {acc.kitchen && <span className="acc-amenity kitchen" title="Kuchnia"><Utensils size={13} /> Kuchnia</span>}
                {acc.airConditioning && <span className="acc-amenity ac" title="Klimatyzacja"><AirVent size={13} /> Klimatyzacja</span>}
                {acc.washingMachine && <span className="acc-amenity wm" title="Pralka"><WashingMachine size={13} /> Pralka</span>}
              </div>
            </div>
          )}
          {acc.address && (
            <div className="detail-modal-section">
              <div className="detail-field">
                <div className="detail-field-label"><MapPin size={10} /> Adres</div>
                <div className="detail-field-value">{acc.address}</div>
              </div>
            </div>
          )}
          {acc.website && (
            <div className="detail-modal-section">
              <div className="detail-field">
                <div className="detail-field-label"><Globe size={10} /> Strona</div>
                <div className="detail-field-value">
                  <a href={acc.website} target="_blank" rel="noopener noreferrer" className="acc-page-travel-link">{acc.website}</a>
                </div>
              </div>
            </div>
          )}
          {acc.notes && <div className="detail-notes">{acc.notes}</div>}
          {acc.travelName && (
            <div className="detail-modal-section">
              <div className="detail-field">
                <div className="detail-field-label">Podróż</div>
                <div className="detail-field-value">
                  {acc.travelId
                    ? <Link to={`/travel/${acc.travelId}`} className="acc-page-travel-link" onClick={onClose}>{acc.travelName}</Link>
                    : acc.travelName}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function AccommodationsPage() {
  const [selected, setSelected] = useState<any>(null)
  const [search, setSearch] = useState('')
  const [country, setCountry] = useState('')

  const { data: accommodations = [], isLoading } = useQuery({
    queryKey: queryKeys.accommodations.all({ search }),
    queryFn: () => accommodationsApi.list({ search }),
  })

  const filtered = (accommodations as any[]).filter((a: any) => {
    if (search && !a.name.toLowerCase().includes(search.toLowerCase()) &&
        !a.city?.toLowerCase().includes(search.toLowerCase())) return false
    if (country && a.country !== country) return false
    return true
  })

  const countries: string[] = [...new Set(
    (accommodations as any[]).map((a: any) => a.country).filter(Boolean)
  )].sort() as string[]

  return (
    <div className="page-container">

      {/* ── Toolbar ── */}
      <div className="view-header" style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Building2 size={18} style={{ color: 'var(--accent-primary)' }} />
          <span style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text-primary)' }}>
            Noclegi
          </span>
          {!isLoading && (
            <span className="filter-badge">{filtered.length} noclegów</span>
          )}
        </div>
      </div>

      {/* ── Filters ── */}
      <div className="dashboard-filters" style={{ marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Szukaj noclegów..."
          className="filter-select"
        />
        {countries.length > 0 && (
          <select value={country} onChange={e => setCountry(e.target.value)} className="filter-select">
            <option value="">Wszystkie kraje</option>
            {countries.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
        {(search || country) && (
          <button className="filter-clear-btn" onClick={() => { setSearch(''); setCountry('') }}>
            ✕ Wyczyść
          </button>
        )}
      </div>

      {/* ── Grid ── */}
      {isLoading ? (
        <div className="accommodations-grid">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="accommodation-card" style={{ height: 280, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Building2} title="Brak noclegów" description="Zmień kryteria filtrowania" />
      ) : (
        <div className="accommodations-grid">
          {filtered.map((acc: any, i: number) => (
            <AccommodationCard key={acc.id ?? i} acc={acc} onClick={() => setSelected(acc)} />
          ))}
        </div>
      )}

      {selected && <AccommodationModal acc={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}

function AccommodationCard({ acc, onClick }: { acc: any; onClick: () => void }) {
  return (
    <div className="acc-page-card" onClick={onClick} style={{ cursor: 'pointer' }}>
      {acc.photos?.[0] && (
        <div className="acc-page-photo">
          <ImageWithFallback src={imgUrl(acc.photos[0])} alt={acc.name} />
        </div>
      )}
      <div className="acc-page-body">
        <div className="acc-page-header">
          <div>
            <h3 className="acc-page-name">{acc.name}</h3>
            {(acc.city || acc.country) && (
              <div className="acc-page-location">
                <MapPin size={11} />
                {[acc.city, acc.country].filter(Boolean).join(', ')}
              </div>
            )}
          </div>
          {acc.offerlink && (
            <a href={acc.offerlink} target="_blank" rel="noopener noreferrer" className="acc-page-link">
              <ExternalLink size={14} />
            </a>
          )}
        </div>

        {/* Check-in / Check-out */}
        {(acc.checkIn || acc.checkOut) && (
          <div className="acc-page-dates">
            <span><LogIn size={11} /> {formatDate(acc.checkIn, 'd MMM')}</span>
            <ArrowRight size={12} style={{ color: 'var(--text-muted)' }} />
            <span><LogOut size={11} /> {formatDate(acc.checkOut, 'd MMM yyyy')}</span>
          </div>
        )}

        {/* Amenities + price */}
        <div className="acc-page-footer">
          <div className="acc-page-amenities">
            {acc.wifi && <span className="acc-amenity wifi" title="WiFi"><Wifi size={13} /></span>}
            {acc.kitchen && <span className="acc-amenity kitchen" title="Kuchnia"><Utensils size={13} /></span>}
            {acc.airConditioning && <span className="acc-amenity ac" title="Klimatyzacja"><AirVent size={13} /></span>}
            {acc.washingMachine && <span className="acc-amenity wm" title="Pralka"><WashingMachine size={13} /></span>}
          </div>
          {acc.price != null && acc.price > 0 && (
            <span className="acc-page-price">
              {formatPriceWithPln(acc.price, acc.currency, acc.pricePln)}
            </span>
          )}
        </div>

        {acc.travelName && (
          <div className="acc-page-travel">
            {acc.travelId ? (
              <Link to={`/travel/${acc.travelId}`} className="acc-page-travel-link">
                {acc.travelName}
              </Link>
            ) : (
              <span>{acc.travelName}</span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
