import { useState, useEffect } from 'react'
import { MapContainer, TileLayer, Polyline, CircleMarker, Popup, useMap } from 'react-leaflet'
import L from 'leaflet'
import { X, Maximize2, Minimize2, Plane, Train, Bus, Car, Ship, Bike, FileText, Footprints } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { TRANSPORT_CONFIG } from '../../config/constants'
import { formatDate, formatCurrency, transportDisplayPrice } from '../../utils/formatters'
import { transportApi } from '../../api/index'
import { mediaUrl } from '../../config/env'
import { useMapTiles } from '../../hooks/useMapTiles'
import StructuredNote from '../ui/StructuredNote'
import AppIcon, { type AppIconName } from '../icons/AppIcon'
import { bookingRows } from '../forms/BookingFields'

// ── Transport icon ────────────────────────────────────────────────
function TransportIcon({ type, size = 22 }: { type: string; size?: number }) {
  const p = { size }
  switch (type) {
    case 'flight':  return <Plane {...p} />
    case 'train':   return <Train {...p} />
    case 'bus':     return <Bus {...p} />
    case 'ferry':   return <Ship {...p} />
    case 'bicycle': return <Bike {...p} />
    case 'walk':    return <Footprints size={size} />
    default:        return <Car {...p} />
  }
}

// ── Single field in expense-modal-grid ───────────────────────────
// every field carries an icon, like the journey tickets and the other detail modals
const FIELD_ICONS: Record<string, AppIconName> = {
  'Data': 'calendar', 'Wylot': 'plane', 'Przylot': 'plane', 'Odjazd': 'clock', 'Przyjazd': 'clock',
  'Wyjazd': 'clock', 'Wypłynięcie': 'clock', 'Dopłynięcie': 'clock', 'Dojście': 'clock',
  'Czas': 'clock', 'Czas lotu': 'clock', 'Czas podróży': 'clock', 'Dystans': 'distance',
  'Linia lotnicza': 'plane', 'Nr lotu': 'ticket', 'Nr pociągu': 'ticket', 'Nr autobusu': 'ticket',
  'Samolot': 'plane', 'Rejestracja': 'key', 'Znak wywoławczy': 'wifi', 'Miejsce': 'ticket', 'Klasa': 'crown',
  'Przewoźnik': 'city', 'Operator': 'city', 'Typ': 'route', 'Typ pojazdu': 'car', 'Pojazd': 'car',
  'Typ promu': 'ferry', 'Pojemność': 'people', 'Model samochodu': 'car', 'Czyj samochód': 'people',
  'Kierowca': 'people', 'Kask': 'shield', 'Dni wynajmu': 'calendar',
  'Cena': 'wallet', 'Cena całkowita': 'wallet', 'Koszt': 'wallet', 'Koszt paliwa': 'wallet', 'Koszt/dzień': 'wallet',
  'Podróż': 'trips',
}

function ModalField({ label, value, hint }: { label: string; value?: string | number | null; hint?: string }) {
  if (value == null || value === '' || value === 0) return null
  return (
    <div className="expense-modal-field">
      <div className="expense-modal-field-label"><AppIcon name={FIELD_ICONS[label] ?? 'info'} size={12} />{label}</div>
      <div className="expense-modal-field-value" title={hint} style={hint ? { fontStyle: 'italic', opacity: 0.8 } : undefined}>
        {String(value)}
      </div>
    </div>
  )
}

// ── Auto-fit bounds on map mount ──────────────────────────────────
function BoundsFitter({ from, to, route }: {
  from: [number, number]
  to: [number, number]
  route: [number, number][]
}) {
  const map = useMap()
  useEffect(() => {
    const pts: [number, number][] = route.length > 0 ? route : [from, to]
    if (pts.length >= 2) {
      try {
        map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 12 })
      } catch {}
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

// ── Route map ────────────────────────────────────────────────────
function TransportRouteMap({ item, typeKey }: { item: any; typeKey: string }) {
  const [fullscreen, setFullscreen] = useState(false)
  const provider = useMapTiles()
  const providerKey = provider.key

  // Extract coordinates
  let fromCoords: [number, number] | null = null
  let toCoords: [number, number] | null = null
  let fromLabel = ''
  let toLabel = ''

  if (typeKey === 'flight') {
    const fc = item.from?.coordinates
    const tc = item.to?.coordinates
    if (Array.isArray(fc) && fc.length >= 2) fromCoords = [Number(fc[0]), Number(fc[1])]
    if (Array.isArray(tc) && tc.length >= 2) toCoords = [Number(tc[0]), Number(tc[1])]
    fromLabel = `${item.from?.city || ''} (${item.from?.airport || ''})`
    toLabel = `${item.to?.city || ''} (${item.to?.airport || ''})`
  } else {
    const fc = item.fromCoordinates
    const tc = item.toCoordinates
    if (Array.isArray(fc) && fc.length >= 2) fromCoords = [Number(fc[0]), Number(fc[1])]
    if (Array.isArray(tc) && tc.length >= 2) toCoords = [Number(tc[0]), Number(tc[1])]
    fromLabel = typeof item.from === 'string' ? item.from : (item.from?.city || '')
    toLabel = typeof item.to === 'string' ? item.to : (item.to?.city || '')
  }

  // Fetch GPS route data
  const { data: routeRaw = [] } = useQuery<[number, number][]>({
    queryKey: ['transport-route', typeKey, item.id],
    queryFn: async () => {
      if (typeKey === 'flight') return transportApi.flightRoute(item.id)
      if (typeKey === 'car') return transportApi.carTripRoute(item.id)
      return transportApi.otherRoute(item.id)
    },
    enabled: !!item.id,
    staleTime: Infinity,
    retry: false,
  })

  if (!fromCoords || !toCoords) {
    return <div className="transport-modal-no-coords">Brak danych o lokalizacji</div>
  }

  const color = TRANSPORT_CONFIG[typeKey]?.color || '#718096'
  const routePoints: [number, number][] = (routeRaw as any[]).map((p: any) => [Number(p[0]), Number(p[1])])
  const hasGPS = routePoints.length > 1

  return (
    <div className={`expense-modal-map-wrapper${fullscreen ? ' fullscreen' : ''}`}>
      <button
        className="transport-modal-fullscreen-btn"
        onClick={() => setFullscreen(f => !f)}
        title={fullscreen ? 'Zamknij pełny ekran' : 'Pełny ekran'}
      >
        {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
      </button>

      <MapContainer center={fromCoords} zoom={6} className="transport-route-map" zoomControl>
        <TileLayer key={providerKey} url={provider.url} attribution={provider.attribution} />
        <BoundsFitter from={fromCoords} to={toCoords} route={routePoints} />

        {hasGPS
          ? <Polyline positions={routePoints} color={color} weight={3} opacity={0.75} />
          : <Polyline positions={[fromCoords, toCoords]} color={color} weight={3} opacity={0.7} dashArray="10 10" />
        }

        <CircleMarker center={fromCoords} radius={10} color="white" fillColor="#10b981" fillOpacity={1} weight={3}>
          <Popup>Start: {fromLabel}</Popup>
        </CircleMarker>
        <CircleMarker center={toCoords} radius={10} color="white" fillColor="#ef4444" fillOpacity={1} weight={3}>
          <Popup>Koniec: {toLabel}</Popup>
        </CircleMarker>
      </MapContainer>
    </div>
  )
}

// ── Main modal ───────────────────────────────────────────────────

export interface TransportModalProps {
  item: any
  travelName?: string
  travelId?: string | number
  onClose: () => void
}

export function TransportModal({ item, travelName, travelId, onClose }: TransportModalProps) {
  const typeKey: string = item.category || item.type || 'other'
  const cfg = TRANSPORT_CONFIG[typeKey] || { label: typeKey, color: '#718096' }

  const currency = item.currency || 'PLN'
  const price = item.price || item.rentalCost || 0
  const displayPrice = transportDisplayPrice(price, currency, item.pricePln, item)
  const priceStr = displayPrice.text === '—' ? null : displayPrice.text
  const priceHint = displayPrice.fromAttraction
    ? `Cena aktywności "${item.linkedAttractionName || ''}" — informacyjnie, nie liczona do kosztów transportu`
    : undefined

  // Modal title
  let title = cfg.label
  if (typeKey === 'flight' && item.airline) {
    title = `${item.airline}${item.flightNumber ? ' ' + item.flightNumber : ''}`
  } else if (item.operator || item.company) {
    title = item.operator || item.company
  }

  // Route string
  let routeMain = '-'
  if (item.from && item.to) {
    const fc = item.from?.city || item.from
    const tc = item.to?.city || item.to
    routeMain = `${fc} → ${tc}`
  }

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  // the trip date: its own field, else the departure's date part
  function tripDate(t: any): string | null {
    const raw = t.date || (typeof t.departureTime === 'string' && t.departureTime.length > 5 ? t.departureTime : '')
    return raw ? formatDate(raw.slice(0, 10)) : null
  }

  function fmtDur(minutes: number | string): string | null {
    if (typeof minutes === 'string' && /^\d+$/.test(minutes.trim())) minutes = Number(minutes)
    if (typeof minutes === 'string') {
      const m = minutes.match(/(\d+)h\s*(\d*)/)
      if (m) minutes = parseInt(m[1]) * 60 + parseInt(m[2] || '0')
      else return minutes || null
    }
    if (!minutes || Number(minutes) <= 0) return null
    const h = Math.floor(Number(minutes) / 60)
    const m = Number(minutes) % 60
    if (h === 0) return `${m}min`
    if (m === 0) return `${h}h`
    return `${h}h ${m}min`
  }

  const renderFields = () => {
    const t = item
    switch (typeKey) {
      case 'flight': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'dd-MM-yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'dd-MM-yyyy HH:mm') : null
        return (<>
          <ModalField label="Wylot" value={dep} />
          <ModalField label="Przylot" value={arr} />
          <ModalField label="Czas lotu" value={fmtDur(t.duration)} />
          <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
          <ModalField label="Linia lotnicza" value={t.airline} />
          <ModalField label="Nr lotu" value={t.flightNumber} />
          <ModalField label="Samolot" value={t.aircraft} />
          <ModalField label="Rejestracja" value={t.registration} />
          <ModalField label="Znak wywoławczy" value={t.callsign} />
          <ModalField label="Miejsce" value={t.seatNumber} />
          <ModalField label="Klasa" value={t.class} />
          <ModalField label="Cena" value={priceStr} hint={priceHint} />
        </>)
      }
      case 'train': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'dd-MM-yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'dd-MM-yyyy HH:mm') : null
        return (<>
          <ModalField label="Odjazd" value={dep} />
          <ModalField label="Przyjazd" value={arr} />
          <ModalField label="Czas" value={fmtDur(t.duration)} />
          <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
          <ModalField label="Klasa" value={t.class} />
          <ModalField label="Nr pociągu" value={t.trainNumber} />
          <ModalField label="Miejsce" value={t.seatNumber} />
          <ModalField label="Cena" value={priceStr} hint={priceHint} />
        </>)
      }
      case 'bus': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'dd-MM-yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'dd-MM-yyyy HH:mm') : null
        return (<>
          <ModalField label="Data" value={tripDate(t)} />
          <ModalField label="Odjazd" value={dep || t.departureTime} />
          <ModalField label="Przyjazd" value={arr || t.arrivalTime} />
          <ModalField label="Czas podróży" value={fmtDur(t.duration)} />
          <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
          <ModalField label="Przewoźnik" value={t.company || t.operator} />
          <ModalField label="Nr autobusu" value={t.busNumber} />
          <ModalField label="Miejsce" value={t.seatNumber} />
          <ModalField label="Cena" value={priceStr} hint={priceHint} />
        </>)
      }
      case 'car': {
        const depDate = formatDate(t.date)
        const depTime = t.departureTime || null
        const arrDate = t.arrivalDate ? formatDate(t.arrivalDate) : null
        const arrTime = t.arrivalTime || null
        const depVal = [depDate, depTime].filter(Boolean).join(' ')
        const arrVal = [arrDate || depDate, arrTime].filter(Boolean).join(' ')
        return (<>
          <ModalField label="Wyjazd" value={depVal || null} />
          <ModalField label="Przyjazd" value={arrVal !== depVal ? arrVal : arrTime} />
          <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
          <ModalField label="Model samochodu" value={t.vehicle} />
          <ModalField label="Czyj samochód" value={t.owner} />
          <ModalField label="Kierowca" value={(t as any).driver} />
          <ModalField label="Koszt" value={t.rentalCost ? formatCurrency(t.rentalCost, currency) : null} />
          <ModalField label="Koszt paliwa" value={t.fuelCost ? formatCurrency(t.fuelCost, currency) : null} />
          <ModalField label="Cena" value={!t.rentalCost && !t.fuelCost ? priceStr : null} hint={priceHint} />
        </>)
      }
      case 'taxi': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'dd-MM-yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'dd-MM-yyyy HH:mm') : null
        return (<>
          <ModalField label="Data" value={tripDate(t)} />
          <ModalField label="Odjazd" value={dep || t.departureTime} />
          <ModalField label="Przyjazd" value={arr || t.arrivalTime} />
          <ModalField label="Czas podróży" value={fmtDur(t.duration)} />
          <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
          <ModalField label="Operator" value={t.operator} />
          <ModalField label="Typ pojazdu" value={t.vehicleType} />
          <ModalField label="Cena" value={priceStr} hint={priceHint} />
        </>)
      }
      case 'ferry': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'dd-MM-yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'dd-MM-yyyy HH:mm') : null
        return (<>
          <ModalField label="Data" value={tripDate(t)} />
          <ModalField label="Wypłynięcie" value={dep || t.departureTime} />
          <ModalField label="Dopłynięcie" value={arr || t.arrivalTime} />
          <ModalField label="Czas podróży" value={fmtDur(t.duration)} />
          <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
          <ModalField label="Typ promu" value={t.ferryType} />
          <ModalField label="Pojemność" value={t.capacity ? `${t.capacity} osób` : null} />
          <ModalField label="Cena" value={priceStr} hint={priceHint} />
        </>)
      }
      case 'scooter': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'dd-MM-yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'dd-MM-yyyy HH:mm') : null
        return (<>
          <ModalField label="Data" value={tripDate(t)} />
          <ModalField label="Odjazd" value={dep || t.departureTime} />
          <ModalField label="Przyjazd" value={arr || t.arrivalTime} />
          <ModalField label="Czas podróży" value={fmtDur(t.duration)} />
          <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
          <ModalField label="Pojazd" value={t.vehicleType} />
          <ModalField label="Kierowca" value={t.driver} />
          <ModalField label="Dni wynajmu" value={t.rentalDays} />
          <ModalField label="Koszt/dzień" value={t.rentalCostPerDay ? formatCurrency(t.rentalCostPerDay, currency) : null} />
          <ModalField label="Koszt paliwa" value={t.fuelCost ? formatCurrency(t.fuelCost, currency) : null} />
          <ModalField label="Cena całkowita" value={priceStr} hint={priceHint} />
          <ModalField label="Kask" value={t.helmet != null ? (t.helmet ? 'Tak' : 'Nie') : null} />
        </>)
      }
      case 'tuk-tuk': {
        const dep = t.departureTime ? formatDate(t.departureTime, 'dd-MM-yyyy HH:mm') : null
        const arr = t.arrivalTime ? formatDate(t.arrivalTime, 'dd-MM-yyyy HH:mm') : null
        return (<>
          <ModalField label="Data" value={tripDate(t)} />
          <ModalField label="Odjazd" value={dep || t.departureTime} />
          <ModalField label="Przyjazd" value={arr || t.arrivalTime} />
          <ModalField label="Czas podróży" value={fmtDur(t.duration)} />
          <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
          <ModalField label="Kierowca" value={t.driver} />
          <ModalField label="Typ pojazdu" value={t.vehicleType} />
          <ModalField label="Cena" value={priceStr} hint={priceHint} />
        </>)
      }
      case 'walk':
      case 'bicycle': {
        const depRaw = t.departureTime || t.date || ''
        const arrRaw = t.arrivalTime || ''
        const fmtDt = (raw: string) => {
          if (!raw) return null
          const d = new Date(raw)
          if (!isNaN(d.getTime())) return formatDate(raw, 'dd-MM-yyyy HH:mm')
          return raw.length <= 5 ? raw : formatDate(raw)
        }
        return (<>
          <ModalField label="Data" value={fmtDt(depRaw)} />
          <ModalField label="Odjazd" value={depRaw.length <= 5 ? depRaw : undefined} />
          <ModalField label="Dojście" value={fmtDt(arrRaw)} />
          <ModalField label="Czas" value={fmtDur(t.duration)} />
          <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
          <ModalField label="Cena" value={priceStr} hint={priceHint} />
        </>)
      }
      default: {
        const depRaw = t.departureTime || t.date || ''
        const fmtDt = (raw: string) => {
          if (!raw) return null
          const d = new Date(raw)
          if (!isNaN(d.getTime())) return formatDate(raw, 'dd-MM-yyyy HH:mm')
          return raw.length <= 5 ? raw : formatDate(raw)
        }
        const typeCfg = TRANSPORT_CONFIG[t.type] || TRANSPORT_CONFIG[typeKey]
        return (<>
          <ModalField label="Data" value={fmtDt(depRaw)} />
          <ModalField label="Dystans" value={t.distance ? `${t.distance.toLocaleString('pl-PL')} km` : null} />
          <ModalField label="Czas" value={fmtDur(t.duration)} />
          <ModalField label="Typ" value={typeCfg?.label ?? t.type ?? typeKey} />
          <ModalField label="Cena" value={priceStr} hint={priceHint} />
        </>)
      }
    }
  }

  return (
    <div
      className="expense-modal active"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="expense-modal-content">

        {/* Header */}
        <div className="expense-modal-header">
          <button className="expense-modal-close" onClick={onClose} title="Zamknij">
            <X size={15} />
          </button>
          <div
            className="expense-modal-icon"
            style={{ background: `${cfg.color}22`, border: `2px solid ${cfg.color}66`, color: cfg.color }}
          >
            <TransportIcon type={typeKey} size={26} />
          </div>
          <div className="expense-modal-title-section">
            <h3 className="expense-modal-title">{title}</h3>
            <div className="expense-modal-amount">{routeMain}</div>
          </div>
        </div>

        {/* Body */}
        <div className="expense-modal-body">

          {/* Fields grid */}
          <div className="expense-modal-section">
            <div className="expense-modal-grid">
              {renderFields()}
              {bookingRows(item, item.currency ?? item.tripCurrency).map(([label, value]) => <ModalField key={label} label={label} value={value} />)}
            </div>
          </div>

          {/* Travel link */}
          {travelName && (
            <div className="expense-modal-section">
              <div className="expense-modal-field">
                <div className="expense-modal-field-label"><AppIcon name="trips" size={12} />Podróż</div>
                <div className="expense-modal-field-value">
                  {travelId
                    ? <Link to={`/travel/${travelId}`} style={{ color: 'var(--accent-primary)', textDecoration: 'underline' }} onClick={onClose}>{travelName}</Link>
                    : travelName}
                </div>
              </div>
            </div>
          )}

          {/* Notes */}
          {item.notes && (
            <div className="expense-modal-section">
              <StructuredNote text={item.notes} />
            </div>
          )}

          {/* Tickets */}
          {(() => {
            const allTickets: string[] = [
              ...((item.ticketFile ?? []) as string[]),
              ...((item.ticketUrls ?? []) as string[]),
            ]
            if (allTickets.length === 0) return null
            return (
              <div className="expense-modal-section">
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
                  Bilety
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {allTickets.map((url, i) => {
                    const resolved = mediaUrl(url) ?? url
                    // signed media URLs end in ?expires=…&sig=… — judge the file by its path
                    const filename = decodeURIComponent(url.split('?')[0].split('/').pop() ?? '') || `bilet-${i + 1}`
                    const isPdf = filename.toLowerCase().endsWith('.pdf')
                    return isPdf ? (
                      <a
                        key={i}
                        href={resolved}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: 'flex', alignItems: 'center', gap: '0.4rem',
                          padding: '0.35rem 0.75rem', borderRadius: 8,
                          border: '1px solid var(--border-color)',
                          background: 'var(--bg-secondary)',
                          color: 'var(--text-primary)',
                          textDecoration: 'none', fontSize: '0.82rem',
                        }}
                      >
                        <FileText size={14} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
                        <span style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{filename}</span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', flexShrink: 0 }}>Otwórz</span>
                      </a>
                    ) : (
                      <a
                        key={i}
                        href={resolved}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ display: 'inline-block', borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border-color)', flexShrink: 0 }}
                        title={filename}
                      >
                        <img
                          src={resolved}
                          alt={filename}
                          style={{ display: 'block', width: 80, height: 60, objectFit: 'cover' }}
                        />
                      </a>
                    )
                  })}
                </div>
              </div>
            )
          })()}

          {/* Route map */}
          <div className="expense-modal-section">
            <TransportRouteMap item={item} typeKey={typeKey} />
          </div>

        </div>
      </div>
    </div>
  )
}
