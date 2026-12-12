import { Fragment, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AirVent, ArrowLeft, ArrowRight, Bed, Building2, Calculator,
  Hotel, LogIn, LogOut, MapPin, Moon, Trees, WashingMachine, Wifi,
  Utensils, X,
} from 'lucide-react'
import { formatCurrency, formatPriceWithPln, pluralize } from '../../utils/formatters'
import { getFlagEmoji } from '../../utils/countryFlags'
import { imgUrl } from '../../utils/imageUrl'
import { accommodationNights, effectiveCheckIn, effectiveCheckOut } from '../../utils/accommodation'
import { withBase } from '../../config/env'
import ImageWithFallback from '../ui/ImageWithFallback'
import StructuredNote from '../ui/StructuredNote'
import { bookingRows } from '../forms/BookingFields'

const PROVIDER_LOGO: Record<string, string> = {
  airbnb: withBase('/icons/platforms/airbnb.svg'),
  booking: withBase('/icons/platforms/booking.svg'),
  'hotels.com': withBase('/icons/platforms/hotels.svg'),
  expedia: withBase('/icons/platforms/expedia.svg'),
  hostelworld: withBase('/icons/platforms/hostelworld.svg'),
  vrbo: withBase('/icons/platforms/vrbo.svg'),
  agoda: withBase('/icons/platforms/agoda.svg'),
}

export function providerLogo(provider?: string): string | null {
  const key = (provider ?? '').toLowerCase()
  if (!key) return null
  return Object.entries(PROVIDER_LOGO).find(([name]) => key.includes(name))?.[1] ?? withBase('/icons/platforms/default.svg')
}

export function accommodationAddress(acc: any): string {
  return acc.address || [acc.city, acc.country].filter(Boolean).join(', ')
}

export function formatNumericDate(value?: string): string | null {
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

export function stayDateRange(acc: any): string | null {
  const checkIn = formatNumericDate(effectiveCheckIn(acc))
  const checkOut = formatNumericDate(effectiveCheckOut(acc))
  if (checkIn && checkOut) return `${checkIn} — ${checkOut}`
  return checkIn || checkOut
}

export function pricePerNightPln(acc: any, nights: number): number | null {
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

/** Detail modal of one accommodation: photos, stay dates, price, amenities. */
export function AccommodationModal({ acc, onClose }: { acc: any; onClose: () => void }) {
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
                {bookingRows(acc, acc.currency).map(([label, value]) => <Fragment key={label}>{field(label, value)}</Fragment>)}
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

            {acc.notes && (
              <div className="expense-modal-section"><StructuredNote text={acc.notes} /></div>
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
