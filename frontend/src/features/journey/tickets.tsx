import { useState } from 'react'
import type { JourneyItem, Money, Stay } from './buildJourney'
import { datePart } from './buildJourney'
import { TRANSPORT_CONFIG, transportTypeLabel, purchaseCategoryLabel } from '../../config/constants'
import { formatCurrency, formatDate } from '../../utils/formatters'
import { imgUrl } from '../../utils/imageUrl'
import { getTransportIcon } from '../../utils/transportIcons'
import { getActivityIcon } from '../../utils/activityIcons'
import AppIcon from '../../components/icons/AppIcon'
import CountryFlag from '../../components/ui/CountryFlag'
import MarkdownText from '../../components/ui/MarkdownText'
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

/** The right-hand stub: what the item cost, in PLN, with the original currency underneath. */
function CostStub({ cost, label = 'Koszt', note, children }: { cost?: Money; label?: string; note?: string; children?: React.ReactNode }) {
  const hasPrice = cost && cost.amount != null && cost.amount > 0
  return (
    <div className="jr-stub">
      <span className="jr-stub-label">{label}</span>
      {hasPrice ? (
        <>
          <strong className="jr-stub-amount num">
            {cost!.pln != null ? formatCurrency(cost!.pln) : formatCurrency(cost!.amount!, cost!.currency)}
          </strong>
          {cost!.currency !== 'PLN' && cost!.pln != null && (
            <span className="jr-stub-orig num">{formatCurrency(cost!.amount!, cost!.currency)}</span>
          )}
          {cost!.pln == null && cost!.currency !== 'PLN' && <span className="jr-stub-orig">brak kursu PLN</span>}
        </>
      ) : (
        <strong className="jr-stub-amount is-empty">{note ?? 'bez kosztu'}</strong>
      )}
      {children}
      <span className="jr-barcode" aria-hidden="true" />
    </div>
  )
}

const cityOf = (endpoint: unknown): string => {
  if (!endpoint) return ''
  if (typeof endpoint === 'string') return endpoint
  const e = endpoint as { city?: string; airport?: string }
  return e.city || e.airport || ''
}

// ── flight: boarding pass ───────────────────────────────────────────────────

export function FlightPass({ item, onOpen }: { item: Extract<JourneyItem, { kind: 'flight' }>; onOpen: () => void }) {
  const f = item.flight
  const fromCode = f.from?.airport || cityOf(f.from).slice(0, 3).toUpperCase()
  const toCode = f.to?.airport || cityOf(f.to).slice(0, 3).toUpperCase()
  const fields: Array<[string, string | null | undefined]> = [
    ['Data', formatDate(datePart(f.departureTime), 'd MMM yyyy')],
    ['Miejsce', f.seatNumber],
    ['Klasa', f.class],
    ['Samolot', f.aircraft],
    ['Rejestracja', f.registration],
  ]
  return (
    <article className="jr-ticket jr-pass" style={{ '--tone': TRANSPORT_CONFIG.flight.color } as React.CSSProperties}>
      <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={`Szczegóły lotu ${fromCode}–${toCode}`} />
      <div className="jr-ticket-main">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><AppIcon name="plane" size={14} /> Karta pokładowa</span>
          <span className="jr-ticket-carrier">{[f.airline, f.flightNumber].filter(Boolean).join(' ') || 'Lot'}</span>
        </header>
        <div className="jr-pass-route">
          <div className="jr-pass-end">
            <span className="jr-pass-code">{fromCode}</span>
            <span className="jr-pass-city">{cityOf(f.from)}</span>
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
            <span className="jr-pass-city">{cityOf(f.to)}</span>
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
        {f.notes && <p className="jr-ticket-note">{f.notes}</p>}
      </div>
      <CostStub cost={item.cost} label="Bilet"
        note={f.linkedAttractionPrice ? `w cenie: ${f.linkedAttractionName ?? 'aktywność'}` : undefined} />
    </article>
  )
}

// ── train / bus / ferry / … : ticket ────────────────────────────────────────

export function RideTicket({ item, onOpen }: { item: Extract<JourneyItem, { kind: 'transport' }>; onOpen: () => void }) {
  const t = item.ride
  const color = TRANSPORT_CONFIG[item.mode]?.color ?? TRANSPORT_CONFIG.other.color
  const Icon = getTransportIcon(item.mode)
  const duration = formatMinutes(t.duration ?? t.gpxStats?.durationMin)
  const distance = km(t.distance ?? t.gpxStats?.distanceKm)
  return (
    <article className="jr-ticket jr-ride" style={{ '--tone': color } as React.CSSProperties}>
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
        {(duration || distance || t.gpxUrl) && (
          <dl className="jr-ticket-fields">
            {duration && <div><dt>Czas</dt><dd>{duration}</dd></div>}
            {distance && <div><dt>Dystans</dt><dd>{distance}</dd></div>}
            {t.gpxStats?.elevationGainM ? <div><dt>Przewyższenie</dt><dd>{Math.round(t.gpxStats.elevationGainM)} m</dd></div> : null}
            {t.gpxUrl && <div><dt>Ślad</dt><dd>GPX</dd></div>}
          </dl>
        )}
        {t.notes && <p className="jr-ticket-note">{t.notes}</p>}
      </div>
      <CostStub cost={item.cost} label="Bilet"
        note={t.linkedAttractionPrice ? `w cenie: ${t.linkedAttractionName ?? 'aktywność'}` : undefined} />
    </article>
  )
}

// ── car: road strip ─────────────────────────────────────────────────────────

export function CarStrip({ item, onOpen }: { item: Extract<JourneyItem, { kind: 'car' }>; onOpen: () => void }) {
  const c = item.car
  const trip = Number(c.tripCost) || 0
  const fuel = Number(c.fuelCost) || 0
  return (
    <article className="jr-ticket jr-car" style={{ '--tone': TRANSPORT_CONFIG.car.color } as React.CSSProperties}>
      <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={`Szczegóły przejazdu ${c.from}–${c.to}`} />
      <div className="jr-ticket-main">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><AppIcon name="car" size={14} /> Samochód</span>
          {c.vehicle && <span className="jr-ticket-carrier">{c.vehicle}</span>}
        </header>
        <div className="jr-car-road">
          <span className="jr-ride-place">{c.from}</span>
          <span className="jr-car-asphalt" aria-hidden="true"><span>{km(c.distance ?? c.gpxStats?.distanceKm) ?? ''}</span></span>
          <span className="jr-ride-place is-dest">{c.to}</span>
        </div>
        <dl className="jr-ticket-fields">
          {item.time && <div><dt>Wyjazd</dt><dd className="num">{item.time}</dd></div>}
          {item.endTime && <div><dt>Przyjazd</dt><dd className="num">{item.endTime}</dd></div>}
          {c.driver && <div><dt>Kierowca</dt><dd>{c.driver}</dd></div>}
          {c.owner && <div><dt>Auto</dt><dd>{c.owner}</dd></div>}
        </dl>
        {c.notes && <p className="jr-ticket-note">{c.notes}</p>}
      </div>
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
  const amenities = AMENITIES.filter(([k]) => acc[k])
  return (
    <article className="jr-ticket jr-stay" style={{ '--tone': 'var(--cat-stay)' } as React.CSSProperties}>
      {photo && (
        <button type="button" className="jr-stay-photo" onClick={() => onOpenPhoto?.(imgUrl(photo) ?? photo)} aria-label={`Zdjęcie: ${acc.name}`}>
          <img src={imgUrl(photo)} alt="" loading="lazy" />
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
          {acc.beds ? <div><dt>Łóżka</dt><dd className="num">{acc.beds}</dd></div> : null}
          {acc.floor != null && acc.floor !== 0 ? <div><dt>Piętro</dt><dd className="num">{acc.floor}</dd></div> : null}
          {acc.checkInType && <div><dt>Odbiór kluczy</dt><dd>{acc.checkInType}</dd></div>}
        </dl>
        {amenities.length > 0 && (
          <ul className="jr-stay-amenities">
            {amenities.map(([k, label]) => <li key={k}>{label}</li>)}
          </ul>
        )}
      </div>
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
              {a.paymentMethod && <span>{a.paymentMethod}</span>}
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
        {refs.length > 0 && (
          <div className="jr-card-photos">
            {refs.slice(0, 5).map(({ ref, photo }, i) => (
              <button
                key={ref}
                type="button"
                onClick={() => photo && onOpenPhoto(photo.id, refs.map(r => r.photo?.id).filter(Boolean) as string[])}
                className="jr-card-photo"
                disabled={!photo}
              >
                <img src={photo ? imgUrl(photo.thumbnailPath || photo.imagePath) : imgUrl(ref)} alt="" loading="lazy" />
                {i === 4 && refs.length > 5 && <span>+{refs.length - 5}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      {(item.cost.amount ?? 0) > 0 && (
        <div className="jr-card-price">
          <strong className="num">{item.cost.pln != null ? formatCurrency(item.cost.pln) : formatCurrency(item.cost.amount!, item.cost.currency)}</strong>
          {item.cost.currency !== 'PLN' && item.cost.pln != null && <span className="num">{formatCurrency(item.cost.amount!, item.cost.currency)}</span>}
          {a.sharedCost && <span>z przejazdem</span>}
        </div>
      )}
    </article>
  )
}

// ── purchase: receipt ───────────────────────────────────────────────────────

export function PurchaseReceipt({ item }: { item: Extract<JourneyItem, { kind: 'purchase' }> }) {
  const p = item.item
  const thumb = imgUrl(p.thumbnailPath || p.imagePath)
  return (
    <article className="jr-receipt">
      {thumb && <img className="jr-receipt-thumb" src={thumb} alt="" loading="lazy" />}
      <div className="jr-receipt-body">
        <span className="jr-receipt-kind"><AppIcon name="gift" size={13} /> {capitalize(purchaseCategoryLabel(p.category)) || 'Zakup'}</span>
        <h4>{p.name}</h4>
        <p className="jr-card-meta">
          {(p.shop || p.location) && <span>{p.shop || p.location}</span>}
          {p.recipient && <span>dla: {p.recipient}</span>}
        </p>
      </div>
      <div className="jr-receipt-sum">
        <span>Razem</span>
        <strong className="num">
          {(item.cost.amount ?? 0) > 0
            ? (item.cost.pln != null ? formatCurrency(item.cost.pln) : formatCurrency(item.cost.amount!, item.cost.currency))
            : '—'}
        </strong>
        {item.cost.currency !== 'PLN' && item.cost.pln != null && (item.cost.amount ?? 0) > 0 && (
          <span className="num">{formatCurrency(item.cost.amount!, item.cost.currency)}</span>
        )}
      </div>
    </article>
  )
}
