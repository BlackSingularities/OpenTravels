import { useState } from 'react'
import type { JourneyItem, Money, Stay } from './buildJourney'
import { datePart } from './buildJourney'
import { TRANSPORT_CONFIG, transportTypeLabel, purchaseCategoryLabel } from '../../config/constants'
import { formatCurrency, formatDate } from '../../utils/formatters'
import { imgUrl } from '../../utils/imageUrl'
import { getTransportIcon } from '../../utils/transportIcons'
import { getActivityIcon } from '../../utils/activityIcons'
import { getLinkedTransports } from '../../utils/linkedTransports'
import AppIcon from '../../components/icons/AppIcon'
import CountryFlag from '../../components/ui/CountryFlag'
import MarkdownText from '../../components/ui/MarkdownText'
import RouteMap, { greatCircle, toLatLng, type LatLng } from './RouteMap'
import type { Photo } from '../../types'

// ── shared bits ─────────────────────────────────────────────────────────────

export function formatMinutes(min?: number | string | null): string | null {
  const n = typeof min === 'string' ? parseFloat(min) : min
  if (!n || !Number.isFinite(n) || n <= 0) return null
  const h = Math.floor(n / 60)
  const m = Math.round(n % 60)
  if (!h) return `${m} min`
  return m ? `${h} h ${m} min` : `${h} h`
}

const capitalize = (s: string) => (s ? s.charAt(0).toLocaleUpperCase('pl-PL') + s.slice(1) : s)

const kmFmt = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 })
export const km = (v?: number | null) => (v ? `${kmFmt.format(v)} km` : null)

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : null
}

/** km/h from km and minutes, only when both are plausible. */
function avgSpeed(distanceKm?: unknown, minutes?: unknown): string | null {
  const d = num(distanceKm)
  const m = num(minutes)
  if (!d || !m || m < 3) return null
  return `${Math.round(d / (m / 60))} km/h`
}

/** "9 USD · kurs 3,74" — the conversion the PLN figure came from. */
function rateLine(cost: Money): string | null {
  if (cost.currency === 'PLN' || cost.pln == null || !cost.amount) return null
  const rate = cost.pln / cost.amount
  return `${formatCurrency(cost.amount, cost.currency)} · kurs ${rate.toLocaleString('pl-PL', { maximumFractionDigits: 3 })}`
}

/**
 * The cost column every item shares — tickets, receipts and activities all
 * put their amount in the same right-hand slot so a day reads down one column.
 */
function CostStub({ cost, label = 'Koszt', note, children, barcode = true }: {
  cost?: Money
  label?: string
  note?: string
  children?: React.ReactNode
  barcode?: boolean
}) {
  const hasPrice = cost && cost.amount != null && cost.amount > 0
  const rate = cost ? rateLine(cost) : null
  return (
    <div className="jr-stub">
      <span className="jr-stub-label">{label}</span>
      {hasPrice ? (
        <>
          <strong className="jr-stub-amount num">
            {cost!.pln != null ? formatCurrency(cost!.pln) : formatCurrency(cost!.amount!, cost!.currency)}
          </strong>
          {rate && <span className="jr-stub-orig num">{rate}</span>}
          {cost!.pln == null && cost!.currency !== 'PLN' && <span className="jr-stub-orig">brak kursu PLN</span>}
        </>
      ) : (
        <strong className="jr-stub-amount is-empty">{note ?? 'bez kosztu'}</strong>
      )}
      {children}
      {barcode && <span className="jr-barcode" aria-hidden="true" />}
    </div>
  )
}

function Attachments({ files }: { files?: Array<string | null | undefined> }) {
  const list = (files ?? []).filter((f): f is string => !!f)
  if (!list.length) return null
  return (
    <div className="jr-attachments">
      {list.map((f, i) => {
        const name = decodeURIComponent(f.split('?')[0].split('/').pop() ?? '')
        const ext = name.split('.').pop()?.toUpperCase()
        return (
          <a key={f} href={imgUrl(f)} target="_blank" rel="noopener noreferrer" className="jr-attachment" onClick={e => e.stopPropagation()}>
            <AppIcon name="file" size={13} />
            {list.length > 1 ? `Załącznik ${i + 1}` : 'Załącznik'}
            {ext && ext.length <= 4 && <em>{ext}</em>}
          </a>
        )
      })}
    </div>
  )
}

const cityOf = (endpoint: unknown): string => {
  if (!endpoint) return ''
  if (typeof endpoint === 'string') return endpoint
  const e = endpoint as { city?: string; airport?: string }
  return e.city || e.airport || ''
}

/** Recorded GPS track if any, otherwise the straight / great-circle line. */
function routeLayer(gps: LatLng[] | undefined, from: unknown, to: unknown, color: string, arc = false) {
  if (gps && gps.length > 1) return { points: gps, color }
  const a = toLatLng(from)
  const b = toLatLng(to)
  if (!a || !b) return null
  return { points: arc ? greatCircle(a, b) : [a, b], color, dashed: !arc }
}

type TicketProps<K extends JourneyItem['kind']> = {
  item: Extract<JourneyItem, { kind: K }>
  onOpen: () => void
  gps?: LatLng[]
}

// ── flight: boarding pass ───────────────────────────────────────────────────

export function FlightPass({ item, onOpen, gps }: TicketProps<'flight'>) {
  const f = item.flight
  const color = TRANSPORT_CONFIG.flight.color
  const fromCode = f.from?.airport || cityOf(f.from).slice(0, 3).toUpperCase()
  const toCode = f.to?.airport || cityOf(f.to).slice(0, 3).toUpperCase()
  const layer = routeLayer(gps, f.from?.coordinates, f.to?.coordinates, color, true)
  const fields: Array<[string, string | null | undefined]> = [
    ['Data', formatDate(datePart(f.departureTime), 'd MMM yyyy')],
    ['Miejsce', f.seatNumber],
    ['Klasa', f.class],
    ['Samolot', f.aircraft],
    ['Rejestracja', f.registration],
    ['Znak wywoławczy', f.callsign],
    ['Śr. prędkość', avgSpeed(f.distance, f.duration)],
    ['Pułap maks.', f.gpxStats?.elevationMaxM ? `${kmFmt.format(f.gpxStats.elevationMaxM)} m` : null],
  ]
  return (
    <article className={`jr-ticket jr-pass${layer ? ' has-map' : ''}`} style={{ '--tone': color } as React.CSSProperties}>
      <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={`Szczegóły lotu ${fromCode}–${toCode}`} />
      <div className="jr-ticket-main">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><AppIcon name="plane" size={14} /> Karta pokładowa</span>
          <span className="jr-ticket-carrier">{[f.airline, f.flightNumber].filter(Boolean).join(' ') || 'Lot'}</span>
        </header>
        <div className="jr-pass-route">
          <div className="jr-pass-end">
            <span className="jr-pass-code">{fromCode}</span>
            <span className="jr-pass-city">{cityOf(f.from)}{f.from?.country ? `, ${f.from.country}` : ''}</span>
            <span className="jr-pass-time num">{item.time ?? '—'}</span>
          </div>
          <div className="jr-pass-path" aria-hidden="true">
            <svg viewBox="0 0 200 40" preserveAspectRatio="none">
              <path d="M4 34 Q100 -6 196 34" pathLength={100} />
            </svg>
            <span className="jr-pass-plane"><AppIcon name="plane" size={16} /></span>
            <span className="jr-pass-dur num">{formatMinutes(f.duration) ?? ''}{f.distance ? ` · ${km(f.distance)}` : ''}</span>
          </div>
          <div className="jr-pass-end is-dest">
            <span className="jr-pass-code">{toCode}</span>
            <span className="jr-pass-city">{cityOf(f.to)}{f.to?.country ? `, ${f.to.country}` : ''}</span>
            <span className="jr-pass-time num">
              {item.endTime ?? '—'}
              {item.overnight > 0 && <sup title="Przylot następnego dnia">+{item.overnight}</sup>}
            </span>
          </div>
        </div>
        <dl className="jr-ticket-fields">
          {fields.filter(([, v]) => v).map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
        <Attachments files={[...(f.ticketUrls ?? []), ...(f.ticketFile ?? [])]} />
        {f.notes && <p className="jr-ticket-note">{f.notes}</p>}
      </div>
      {layer && <RouteMap layers={[layer]} className="jr-ticket-map" />}
      <CostStub cost={item.cost} label="Bilet"
        note={f.linkedAttractionPrice ? `w cenie: ${f.linkedAttractionName ?? 'aktywność'}` : undefined} />
    </article>
  )
}

// ── train / bus / ferry / … : ticket ────────────────────────────────────────

export function RideTicket({ item, onOpen, gps }: TicketProps<'transport'>) {
  const t = item.ride
  const color = TRANSPORT_CONFIG[item.mode]?.color ?? TRANSPORT_CONFIG.other.color
  const Icon = getTransportIcon(item.mode)
  const minutes = t.duration ?? t.gpxStats?.durationMin
  const distanceKm = t.distance ?? t.gpxStats?.distanceKm
  const duration = formatMinutes(minutes)
  const distance = km(distanceKm)
  const layer = routeLayer(gps, t.fromCoordinates, t.toCoordinates, color)
  return (
    <article className={`jr-ticket jr-ride${layer ? ' has-map' : ''}`} style={{ '--tone': color } as React.CSSProperties}>
      <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={`Szczegóły przejazdu ${t.from}–${t.to}`} />
      <div className="jr-ticket-main">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><Icon size={14} /> {transportTypeLabel(item.mode)}</span>
          {t.operator && <span className="jr-ticket-carrier">{t.operator}</span>}
        </header>
        <div className="jr-ride-route">
          <div>
            <span className="jr-ride-time num">{item.time ?? '—'}</span>
            <span className="jr-ride-place">{t.from}</span>
          </div>
          <span className="jr-ride-line" aria-hidden="true"><Icon size={15} /></span>
          <div className="is-dest">
            <span className="jr-ride-time num">
              {item.endTime ?? (duration ? '' : '—')}
              {item.overnight > 0 && <sup>+{item.overnight}</sup>}
            </span>
            <span className="jr-ride-place">{t.to}</span>
          </div>
        </div>
        <dl className="jr-ticket-fields">
          {duration && <div><dt>Czas</dt><dd>{duration}</dd></div>}
          {distance && <div><dt>Dystans</dt><dd>{distance}</dd></div>}
          {avgSpeed(distanceKm, minutes) && <div><dt>Śr. prędkość</dt><dd>{avgSpeed(distanceKm, minutes)}</dd></div>}
          {t.gpxStats?.elevationGainM ? <div><dt>Przewyższenie</dt><dd>↑ {Math.round(t.gpxStats.elevationGainM)} m{t.gpxStats.elevationLossM ? ` ↓ ${Math.round(t.gpxStats.elevationLossM)} m` : ''}</dd></div> : null}
          {gps && gps.length > 1 && <div><dt>Ślad</dt><dd>GPS, {kmFmt.format(gps.length)} pkt</dd></div>}
        </dl>
        {t.notes && <p className="jr-ticket-note">{t.notes}</p>}
      </div>
      {layer && <RouteMap layers={[layer]} className="jr-ticket-map" />}
      <CostStub cost={item.cost} label="Bilet"
        note={t.linkedAttractionPrice ? `w cenie: ${t.linkedAttractionName ?? 'aktywność'}` : undefined} />
    </article>
  )
}

// ── car: road strip ─────────────────────────────────────────────────────────

export function CarStrip({ item, onOpen, gps }: TicketProps<'car'>) {
  const c = item.car
  const color = TRANSPORT_CONFIG.car.color
  const trip = Number(c.tripCost) || 0
  const fuel = Number(c.fuelCost) || 0
  const distanceKm = c.distance ?? c.gpxStats?.distanceKm
  const layer = routeLayer(gps, c.fromCoordinates, c.toCoordinates, color)
  const per100 = item.cost.pln && distanceKm ? (item.cost.pln / distanceKm) * 100 : null
  return (
    <article className={`jr-ticket jr-car${layer ? ' has-map' : ''}`} style={{ '--tone': color } as React.CSSProperties}>
      <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={`Szczegóły przejazdu ${c.from}–${c.to}`} />
      <div className="jr-ticket-main">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><AppIcon name="car" size={14} /> Samochód</span>
          {c.vehicle && <span className="jr-ticket-carrier">{c.vehicle}</span>}
        </header>
        <div className="jr-car-road">
          <span className="jr-ride-place">{c.from}</span>
          <span className="jr-car-asphalt" aria-hidden="true"><span>{km(distanceKm) ?? ''}</span></span>
          <span className="jr-ride-place is-dest">{c.to}</span>
        </div>
        <dl className="jr-ticket-fields">
          {item.time && <div><dt>Wyjazd</dt><dd className="num">{item.time}</dd></div>}
          {item.endTime && <div><dt>Przyjazd</dt><dd className="num">{item.endTime}</dd></div>}
          {c.gpxStats?.durationMin ? <div><dt>Czas jazdy</dt><dd>{formatMinutes(c.gpxStats.durationMin)}</dd></div> : null}
          {avgSpeed(distanceKm, c.gpxStats?.durationMin) && <div><dt>Śr. prędkość</dt><dd>{avgSpeed(distanceKm, c.gpxStats?.durationMin)}</dd></div>}
          {per100 && <div><dt>Koszt / 100 km</dt><dd className="num">{formatCurrency(Math.round(per100))}</dd></div>}
          {c.driver && <div><dt>Kierowca</dt><dd>{c.driver}</dd></div>}
          {c.owner && <div><dt>Auto</dt><dd>{c.owner}</dd></div>}
        </dl>
        {c.notes && <p className="jr-ticket-note">{c.notes}</p>}
      </div>
      {layer && <RouteMap layers={[layer]} className="jr-ticket-map" />}
      <CostStub cost={item.cost} label="Przejazd">
        {(trip > 0 && fuel > 0) && (
          <span className="jr-stub-split num">
            {formatCurrency(trip, c.tripCurrency || 'PLN')} + paliwo {formatCurrency(fuel, c.fuelCurrency || 'PLN')}
          </span>
        )}
      </CostStub>
    </article>
  )
}

// ── stay: key card ──────────────────────────────────────────────────────────

const AMENITIES: Array<[keyof Stay['acc'], string]> = [
  ['wifi', 'Wi-Fi'], ['airConditioning', 'Klimatyzacja'], ['kitchen', 'Kuchnia'],
  ['washingMachine', 'Pralka'], ['balcony', 'Balkon'], ['elevator', 'Winda'],
]

export function StayCard({ item, onOpenPhoto }: { item: Extract<JourneyItem, { kind: 'checkin' }>; onOpenPhoto?: (src: string) => void }) {
  const { stay } = item
  const acc = stay.acc
  const photo = acc.photos?.[0]
  const pin = toLatLng(acc.coordinates)
  const amenities = AMENITIES.filter(([k]) => acc[k])
  const lateIn = acc.actualCheckIn && acc.checkIn && acc.actualCheckIn !== acc.checkIn
  return (
    <article className={`jr-ticket jr-stay${pin ? ' has-map' : ''}${photo ? ' has-photo' : ''}`} style={{ '--tone': 'var(--cat-stay)' } as React.CSSProperties}>
      {photo && (
        <button type="button" className="jr-stay-photo" onClick={() => onOpenPhoto?.(imgUrl(photo) ?? photo)} aria-label={`Zdjęcie: ${acc.name}`}>
          <img src={imgUrl(photo)} alt="" loading="lazy" />
          {acc.photos.length > 1 && <span>{acc.photos.length} zdjęć</span>}
        </button>
      )}
      <div className="jr-ticket-main">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><AppIcon name="key" size={14} /> Zameldowanie {item.time ? <span className="num">{item.time}</span> : null}</span>
          {(acc.provider || acc.usługodawca) && <span className="jr-ticket-carrier">{acc.provider || acc.usługodawca}</span>}
        </header>
        <h4 className="jr-stay-name">{acc.name}</h4>
        <p className="jr-stay-where">
          <CountryFlag country={acc.country} />
          {[acc.city, acc.address].filter(Boolean).join(', ')}
        </p>
        <dl className="jr-ticket-fields">
          <div><dt>Noce</dt><dd className="num">{stay.nights}</dd></div>
          <div><dt>Do</dt><dd className="num">{formatDate(stay.checkOutDate, 'd MMM')}{stay.checkOut.includes('T') ? `, ${stay.checkOut.split('T')[1].slice(0, 5)}` : ''}</dd></div>
          {lateIn && <div><dt>Rezerwacja od</dt><dd className="num">{acc.checkIn.replace('T', ', ').slice(0, 17)}</dd></div>}
          {acc.beds ? <div><dt>Łóżka</dt><dd className="num">{acc.beds}</dd></div> : null}
          {acc.floor != null && acc.floor !== 0 ? <div><dt>Piętro</dt><dd className="num">{acc.floor}</dd></div> : null}
          {acc.checkInType && <div><dt>Odbiór kluczy</dt><dd>{acc.checkInType}</dd></div>}
        </dl>
        {(amenities.length > 0 || acc.offerlink) && (
          <ul className="jr-stay-amenities">
            {amenities.map(([k, label]) => <li key={k}>{label}</li>)}
            {acc.offerlink && (
              <li className="is-link">
                <a href={acc.offerlink} target="_blank" rel="noopener noreferrer">Oferta <AppIcon name="arrow-up-right" size={11} /></a>
              </li>
            )}
          </ul>
        )}
      </div>
      {pin && <RouteMap layers={[]} pins={[{ at: pin, color: '#2c64a8' }]} className="jr-ticket-map" />}
      <CostStub cost={stay.cost} label="Pobyt">
        {stay.perNightPln != null && stay.nights > 1 && (
          <span className="jr-stub-split num">{formatCurrency(Math.round(stay.perNightPln))} / noc</span>
        )}
      </CostStub>
    </article>
  )
}

// ── slim rows: checkout, arrival ────────────────────────────────────────────

export function CheckoutRow({ item }: { item: Extract<JourneyItem, { kind: 'checkout' }> }) {
  return (
    <div className="jr-slim">
      <AppIcon name="logout" size={15} />
      <span>Wymeldowanie</span>
      <strong>{item.stay.acc.name}</strong>
      <span className="jr-slim-meta">{item.stay.nights} {item.stay.nights === 1 ? 'noc' : item.stay.nights < 5 ? 'noce' : 'nocy'}</span>
    </div>
  )
}

export function ArrivalRow({ item }: { item: Extract<JourneyItem, { kind: 'arrival' }> }) {
  const Icon = getTransportIcon(item.mode)
  return (
    <div className="jr-slim is-arrival">
      <Icon size={15} />
      <span>Przylot / przyjazd</span>
      <strong>{item.place}</strong>
      <span className="jr-slim-meta">{item.label}, wyjazd dzień wcześniej</span>
    </div>
  )
}

// ── activity ────────────────────────────────────────────────────────────────

export function ActivityCard({ item, photosById, onOpenPhoto }: {
  item: Extract<JourneyItem, { kind: 'activity' }>
  photosById: Map<string, Photo>
  onOpenPhoto: (photoId: string, ids: string[]) => void
}) {
  const a = item.item
  const [open, setOpen] = useState(false)
  const Icon = getActivityIcon(a.category)
  const refs = (a.photos ?? []).map(ref => ({ ref, photo: photosById.get(ref) }))
  const longText = (a.description?.length ?? 0) > 260
  const linked = getLinkedTransports(a)
  return (
    <article className={`jr-card jr-activity is-${item.category}`}>
      <div className="jr-card-body">
        <header className="jr-card-head">
          <span className="jr-card-icon"><Icon size={16} /></span>
          <div>
            <h4>{a.name}</h4>
            <p className="jr-card-meta">
              {(a.category || a.subcategory) && <span>{capitalize([a.category, a.subcategory].filter(Boolean).join(', '))}</span>}
              {(a.location || a.address) && <span><AppIcon name="pin" size={12} /> {a.location || a.address}</span>}
              {a.paymentMethod && <span><AppIcon name="wallet" size={12} /> {a.paymentMethod}</span>}
            </p>
          </div>
        </header>
        {a.description && (
          <div className={`jr-card-text${longText && !open ? ' is-clamped' : ''}`}>
            <MarkdownText text={a.description} />
          </div>
        )}
        {longText && (
          <button type="button" className="jr-card-more" onClick={() => setOpen(v => !v)}>
            {open ? 'Zwiń opis' : 'Czytaj całość'}
          </button>
        )}
        {a.notes && <p className="jr-ticket-note">{a.notes}</p>}
        {(linked.length > 0 || (a.tags?.length ?? 0) > 0) && (
          <div className="jr-chips">
            {linked.map(l => (
              <span key={l.id} className="jr-chip is-linked">
                {(() => { const I = getTransportIcon(l.type); return <I size={12} /> })()}
                {l.label || transportTypeLabel(l.type)}
              </span>
            ))}
            {a.tags?.map(t => <span key={t} className="jr-chip">#{t}</span>)}
          </div>
        )}
        <Attachments files={a.attachments} />
        {refs.length > 0 && (
          <div className="jr-card-photos">
            {refs.slice(0, 6).map(({ ref, photo }, i) => (
              <button
                key={ref}
                type="button"
                onClick={() => photo && onOpenPhoto(photo.id, refs.map(r => r.photo?.id).filter(Boolean) as string[])}
                className="jr-card-photo"
                disabled={!photo}
              >
                <img src={photo ? imgUrl(photo.thumbnailPath || photo.imagePath) : imgUrl(ref)} alt="" loading="lazy" />
                {i === 5 && refs.length > 6 && <span>+{refs.length - 6}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <CostStub cost={item.cost} label={a.sharedCost ? 'Z przejazdem' : 'Koszt'} note="bez opłat" barcode={false} />
    </article>
  )
}

// ── purchase: receipt ───────────────────────────────────────────────────────

export function PurchaseReceipt({ item }: { item: Extract<JourneyItem, { kind: 'purchase' }> }) {
  const p = item.item
  const thumb = imgUrl(p.thumbnailPath || p.imagePath)
  return (
    <article className="jr-receipt">
      <div className="jr-receipt-main">
        {thumb ? <img className="jr-receipt-thumb" src={thumb} alt="" loading="lazy" /> : <span className="jr-receipt-thumb is-empty"><AppIcon name="gift" size={20} /></span>}
        <div className="jr-receipt-body">
          <span className="jr-receipt-kind"><AppIcon name="gift" size={13} /> {capitalize(purchaseCategoryLabel(p.category)) || 'Zakup'}</span>
          <h4>{p.name}</h4>
          <p className="jr-card-meta">
            {(p.shop || p.location) && <span><AppIcon name="store" size={12} /> {p.shop || p.location}</span>}
            {p.country && <span><CountryFlag country={p.country} /> {p.country}</span>}
            {p.recipient && <span><AppIcon name="people" size={12} /> dla: {p.recipient}</span>}
            {p.paymentMethod && <span><AppIcon name="wallet" size={12} /> {p.paymentMethod}</span>}
            {p.model3dPath && <span><AppIcon name="layers" size={12} /> model 3D</span>}
          </p>
          {p.notes && <p className="jr-receipt-note">{p.notes}</p>}
        </div>
      </div>
      <CostStub cost={item.cost} label="Razem" barcode={false} />
    </article>
  )
}
