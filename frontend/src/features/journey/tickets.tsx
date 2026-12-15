import VideoMark from '../../components/ui/VideoMark'
import { useRecordPhotos } from '../../components/photos/RecordPhotos'
import { useId, useState } from 'react'
import type { JourneyItem, Money, Stay } from './buildJourney'
import { datePart } from './buildJourney'
import { TRANSPORT_CONFIG, transportTypeLabel, purchaseCategoryLabel } from '../../config/constants'
import { formatCurrency, formatDate } from '../../utils/formatters'
import { imgUrl } from '../../utils/imageUrl'
import { getTransportIcon } from '../../utils/transportIcons'
import { getActivityIcon } from '../../utils/activityIcons'
import { getLinkedTransports } from '../../utils/linkedTransports'
import AppIcon, { type AppIconName } from '../../components/icons/AppIcon'
import CountryFlag from '../../components/ui/CountryFlag'
import MarkdownText from '../../components/ui/MarkdownText'
import Note, { factIcon, parseNote } from '../../components/ui/StructuredNote'
import RouteMap, { greatCircle, toLatLng, type LatLng } from './RouteMap'
import type { Photo } from '../../types'
import QueuedImage from '../../components/ui/QueuedImage'
import { locale, t, tn } from '../../i18n'
import { MAIN } from '../../config/currency'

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

const kmFmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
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
  if (cost.currency === MAIN || cost.pln == null || !cost.amount) return null
  const rate = cost.pln / cost.amount
  return `${formatCurrency(cost.amount, cost.currency)} · kurs ${rate.toLocaleString(locale, { maximumFractionDigits: 3 })}`
}

/**
 * The cost column every item shares — tickets, receipts and activities all
 * put their amount in the same right-hand slot so a day reads down one column.
 */
function ProviderMark({ name }: { name: string }) {
  return <span className="jr-ticket-carrier">{name}</span>
}

function CostStub({ cost, label = t('Koszt'), note, children }: {
  cost?: Money
  label?: string
  note?: string
  children?: React.ReactNode
}) {
  const hasPrice = cost && cost.amount != null && cost.amount > 0
  const rate = cost ? rateLine(cost) : null
  // nothing paid and nothing to explain → an empty stub, no "bez kosztu" filler
  if (!hasPrice && !note && !children) return <div className="jr-stub is-empty" />
  return (
    <div className="jr-stub"><div className="jr-stub-in">
      <span className="jr-stub-label">{label}</span>
      {hasPrice ? (
        <>
          <strong className="jr-stub-amount num">
            {cost!.pln != null ? formatCurrency(cost!.pln) : formatCurrency(cost!.amount!, cost!.currency)}
          </strong>
          {rate && <span className="jr-stub-orig num">{rate}</span>}
          {cost!.pln == null && cost!.currency !== MAIN && <span className="jr-stub-orig">{t('brak kursu {currency}', { currency: MAIN })}</span>}
        </>
      ) : (
        note && <strong className="jr-stub-amount is-empty">{note}</strong>
      )}
      {children}
    </div></div>
  )
}


// ── route drawing in the middle of a ticket, one look per mode ─────────────
type PathStyle = 'air' | 'rail' | 'road' | 'water' | 'foot'
const RAIL = new Set(['train', 'metro', 'tram', 'cable_car'])
const WATER = new Set(['ferry'])
const FOOT = new Set(['walk', 'bicycle', 'scooter'])
function pathStyleFor(mode: string): PathStyle {
  return RAIL.has(mode) ? 'rail' : WATER.has(mode) ? 'water' : FOOT.has(mode) ? 'foot' : 'road'
}
const WAVE = 'M4 20 ' + Array.from({ length: 8 }, () => 'q6 -5 12 0 t12 0').join(' ')

function RoutePath({ kind, icon, label }: { kind: PathStyle; icon: React.ReactNode; label: React.ReactNode }) {
  const id = `jrp${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const d = kind === 'air' ? 'M4 34 Q100 -6 196 34' : kind === 'water' ? WAVE : 'M4 20 L196 20'
  return (
    <div className={`jr-pass-path jr-path2 is-${kind}`} aria-hidden="true">
      <div className="jr-path-track">
        <svg viewBox="0 0 200 40" preserveAspectRatio="none">
          <defs>
            <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" style={{ stopColor: 'var(--tone)', stopOpacity: 0.35 }} />
              <stop offset="1" style={{ stopColor: 'var(--tone)', stopOpacity: 1 }} />
            </linearGradient>
          </defs>
          {kind === 'air' && <path className="jr-p-ground" d="M4 34 L196 34" />}
          {kind === 'road' && <path className="jr-p-bed" d={d} />}
          {kind === 'rail' && <path className="jr-p-ties" d={d} />}
          <path className="jr-p-main" d={d} style={{ stroke: `url(#${id})` }} />
          {kind === 'road' && <path className="jr-p-centre" d={d} />}
        </svg>
        <i className="jr-path-dot is-from" />
        <i className="jr-path-dot is-to" />
      </div>
      <span className="jr-pass-plane">{icon}</span>
      <span className="jr-pass-dur num">{label}</span>
    </div>
  )
}

type FieldRow = [AppIconName, string, React.ReactNode]

/** Label/value pairs under a ticket; rows without a value are dropped. */
function Fields({ rows }: { rows: FieldRow[] }) {
  const shown = rows.filter(([, , v]) => v != null && v !== false && v !== '')
  if (!shown.length) return null
  return (
    <dl className="jr-ticket-fields">
      {shown.map(([icon, k, v]) => (
        <div key={k}><dt><AppIcon name={icon} size={11} />{k}</dt><dd className="num">{v}</dd></div>
      ))}
    </dl>
  )
}

// "Royal Ontario Museum – General Admission" next to the venue "Royal Ontario Museum" → "General Admission"
export function withoutVenue(name: string, venue?: unknown): string {
  const v = typeof venue === 'string' ? venue.trim().toLowerCase() : ''
  if (!v || typeof name !== 'string' || !name) return name
  const parts = name.split(/\s+[–—-]\s+/)
  if (parts.length < 2) return name
  const kept = parts.filter(p => {
    const s = p.trim().toLowerCase()
    return !(s === v || s.includes(v) || v.includes(s))
  })
  return kept.length && kept.length < parts.length ? kept.join(' – ') : name
}

/** Note facts as ticket field rows — tickets show them next to Data / Śr. prędkość. */
const noteFields = (text?: string | null): FieldRow[] =>
  parseNote(text).facts.map(([k, v]) => [factIcon(k), k, v])


const cityOf = (endpoint: unknown): string => {
  if (!endpoint) return ''
  if (typeof endpoint === 'string') return endpoint
  const e = endpoint as { city?: string; airport?: string }
  return e.city || e.airport || ''
}

/** Recorded GPS track if any (solid), otherwise the straight / great-circle line (dashed). */
function routeLayer(gps: LatLng[] | undefined, from: unknown, to: unknown, color: string, arc = false) {
  if (gps && gps.length > 1) return { points: gps, color }
  const a = toLatLng(from)
  const b = toLatLng(to)
  if (!a || !b) return null
  return { points: arc ? greatCircle(a, b) : [a, b], color, dashed: true }
}

type TicketProps<K extends JourneyItem['kind']> = {
  item: Extract<JourneyItem, { kind: K }>
  onOpen: () => void
  gps?: LatLng[]
  /** photos tied to the record (its `photos` ids, set in the photo editor) */
  photosById?: Map<string, Photo>
  onOpenPhoto?: (photoId: string, ids: string[]) => void
}

/** The record's own photos — its `photos` ids resolved against the trip's photos (uploads and NAS). */
export function LinkedPhotos({ refs: ids, photosById, onOpenPhoto }: {
  refs?: string[]; photosById?: Map<string, Photo>; onOpenPhoto?: (photoId: string, ids: string[]) => void
}) {
  // ids of any trip (NAS frames outside the trip's list too) are fetched by id;
  // ids that no longer exist are dropped instead of drawn as empty frames
  const { photos } = useRecordPhotos(ids, photosById)
  if (!photos.length) return null
  const all = photos.map(p => p.id)
  return (
    <div className="jr-card-photos">
      {photos.slice(0, 6).map((photo, i) => (
        <button key={photo.id} type="button" className="jr-card-photo" disabled={!onOpenPhoto}
          onClick={() => onOpenPhoto?.(photo.id, all)}>
          <QueuedImage src={imgUrl(photo.thumbnailPath || photo.imagePath)} alt="" />
          <VideoMark photo={photo} compact />
          {i === 5 && photos.length > 6 && <span>+{photos.length - 6}</span>}
        </button>
      ))}
    </div>
  )
}

// ── flight: boarding pass ───────────────────────────────────────────────────

export function FlightPass({ item, onOpen, gps, photosById, onOpenPhoto }: TicketProps<'flight'>) {
  const f = item.flight
  const color = TRANSPORT_CONFIG.flight.color
  const fromCode = f.from?.airport || cityOf(f.from).slice(0, 3).toUpperCase()
  const toCode = f.to?.airport || cityOf(f.to).slice(0, 3).toUpperCase()
  const layer = routeLayer(gps, f.from?.coordinates, f.to?.coordinates, color, true)
  const fields: FieldRow[] = [
    ['calendar', t('Data'), formatDate(datePart(f.departureTime), 'd MMM yyyy')],
    ['ticket', t('Miejsce'), f.seatNumber],
    ['crown', t('Klasa'), f.class],
    ['plane', t('Samolot'), f.aircraft],
    ['key', t('Rejestracja'), f.registration],
    ['wifi', t('Znak wywoławczy'), f.callsign],
    ['compass', t('Śr. prędkość'), avgSpeed(f.distance, f.duration)],
    ['arrow-up-right', t('Pułap maks.'), f.gpxStats?.elevationMaxM ? `${kmFmt.format(f.gpxStats.elevationMaxM)} m` : null],
  ]
  return (
    <article className={`jr-ticket jr-pass${layer ? ' has-map' : ''}`} style={{ '--tone': color } as React.CSSProperties}>
      <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={t('Szczegóły lotu {fromCode}–{toCode}', { fromCode, toCode })} />
      <div className="jr-ticket-main">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><AppIcon name="plane" size={14} /> {t('Samolot')}</span>
          <span className="jr-ticket-carrier">{[f.airline, f.flightNumber].filter(Boolean).join(' ') || t('Lot')}</span>
        </header>
        <div className="jr-pass-route">
          <div className="jr-pass-end">
            <span className="jr-pass-code">{fromCode}</span>
            <span className="jr-pass-city">{cityOf(f.from)}{f.from?.country ? `, ${f.from.country}` : ''}</span>
            <span className="jr-pass-time num">{item.time ?? '—'}</span>
          </div>
          <RoutePath kind={'air'} icon={<AppIcon name="plane" size={16} />} label={`${formatMinutes(f.duration) ?? ''}${f.distance ? ` · ${km(f.distance)}` : ''}`} />
          <div className="jr-pass-end is-dest">
            <span className="jr-pass-code">{toCode}</span>
            <span className="jr-pass-city">{cityOf(f.to)}{f.to?.country ? `, ${f.to.country}` : ''}</span>
            <span className="jr-pass-time num">
              {item.endTime ?? '—'}
              {item.overnight > 0 && <sup title={t('Przylot następnego dnia')}>+{item.overnight}</sup>}
            </span>
          </div>
        </div>
        <Fields rows={[...fields, ...noteFields(f.notes)]} />
        <Note className="jr-ticket-note" text={f.notes} withFacts={false} />
        <LinkedPhotos refs={f.photos} photosById={photosById} onOpenPhoto={onOpenPhoto} />
      </div>
      {layer && <RouteMap layers={[layer]} className="jr-ticket-map" />}
      <CostStub cost={item.cost} label={t('Bilet')}
        note={f.linkedAttractionPrice ? t('w cenie: {linkedAttractionName}', { linkedAttractionName: f.linkedAttractionName ?? t('aktywność') }) : undefined} />
    </article>
  )
}

// ── train / bus / ferry / … : ticket ────────────────────────────────────────

export function RideTicket({ item, onOpen, gps, photosById, onOpenPhoto }: TicketProps<'transport'>) {
  const transport = item.ride
  const color = TRANSPORT_CONFIG[item.mode]?.color ?? TRANSPORT_CONFIG.other.color
  const Icon = getTransportIcon(item.mode)
  const minutes = transport.duration ?? transport.gpxStats?.durationMin
  const distanceKm = transport.distance ?? transport.gpxStats?.distanceKm
  const duration = formatMinutes(minutes)
  const distance = km(distanceKm)
  const layer = routeLayer(gps, transport.fromCoordinates, transport.toCoordinates, color)
  return (
    <article className={`jr-ticket jr-ride${layer ? ' has-map' : ''}`} style={{ '--tone': color } as React.CSSProperties}>
      <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={t('Szczegóły przejazdu {from}–{to}', { from: transport.from, to: transport.to })} />
      <div className="jr-ticket-main">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><Icon size={14} /> {transportTypeLabel(item.mode)}</span>
          {transport.operator && <span className="jr-ticket-carrier">{transport.operator}</span>}
        </header>
        <div className="jr-pass-route is-ride">
          <div className="jr-pass-end">
            <span className="jr-pass-code num">{item.time ?? '—'}</span>
            <span className="jr-pass-place">{transport.from}</span>
          </div>
          <RoutePath kind={pathStyleFor(item.mode)} icon={<Icon size={16} />} label={[duration, distance].filter(Boolean).join(' · ')} />
          <div className="jr-pass-end is-dest">
            <span className="jr-pass-code num">
              {item.endTime ?? '—'}
              {item.overnight > 0 && <sup title={t('Przyjazd następnego dnia')}>+{item.overnight}</sup>}
            </span>
            <span className="jr-pass-place">{transport.to}</span>
          </div>
        </div>
        <Fields rows={[
          ['calendar', t('Data'), formatDate(item.date, 'd MMM yyyy')],
          ['compass', t('Śr. prędkość'), avgSpeed(distanceKm, minutes)],
          ...noteFields(transport.notes),
        ]} />
        <Note className="jr-ticket-note" text={transport.notes} withFacts={false} />
        <LinkedPhotos refs={transport.photos} photosById={photosById} onOpenPhoto={onOpenPhoto} />
      </div>
      {layer && <RouteMap layers={[layer]} className="jr-ticket-map" />}
      <CostStub cost={item.cost} label={t('Bilet')}
        note={transport.linkedAttractionPrice ? t('w cenie: {linkedAttractionName}', { linkedAttractionName: transport.linkedAttractionName ?? t('aktywność') }) : undefined} />
    </article>
  )
}

// ── car: road strip ─────────────────────────────────────────────────────────

export function CarStrip({ item, onOpen, gps, photosById, onOpenPhoto }: TicketProps<'car'>) {
  const c = item.car
  const color = TRANSPORT_CONFIG.car.color
  const trip = Number(c.tripCost) || 0
  const fuel = Number(c.fuelCost) || 0
  const distanceKm = c.distance ?? c.gpxStats?.distanceKm
  const layer = routeLayer(gps, c.fromCoordinates, c.toCoordinates, color)
  const per100 = item.cost.pln && distanceKm ? (item.cost.pln / distanceKm) * 100 : null
  return (
    <article className={`jr-ticket jr-car${layer ? ' has-map' : ''}`} style={{ '--tone': color } as React.CSSProperties}>
      <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={t('Szczegóły przejazdu {from}–{to}', { from: c.from, to: c.to })} />
      <div className="jr-ticket-main">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><AppIcon name="car" size={14} /> {t('Samochód')}</span>
          {c.vehicle && <span className="jr-ticket-carrier">{c.vehicle}</span>}
        </header>
        <div className="jr-pass-route is-ride">
          <div className="jr-pass-end">
            <span className="jr-pass-code num">{item.time ?? '—'}</span>
            <span className="jr-pass-place">{c.from}</span>
          </div>
          <RoutePath kind={'road'} icon={<AppIcon name="car" size={16} />} label={[c.gpxStats?.durationMin ? formatMinutes(c.gpxStats.durationMin) : null, km(distanceKm)].filter(Boolean).join(' · ')} />
          <div className="jr-pass-end is-dest">
            <span className="jr-pass-code num">{item.endTime ?? '—'}</span>
            <span className="jr-pass-place">{c.to}</span>
          </div>
        </div>
        <Fields rows={[
          ['calendar', t('Data'), formatDate(item.date, 'd MMM yyyy')],
          ['compass', t('Śr. prędkość'), avgSpeed(distanceKm, c.gpxStats?.durationMin)],
          ['wallet', t('Koszt / 100 km'), per100 ? formatCurrency(Math.round(per100)) : null],
          ['people', t('Kierowca'), c.driver],
          ['car', t('Auto'), c.owner],
          ...noteFields(c.notes),
        ]} />
        <Note className="jr-ticket-note" text={c.notes} withFacts={false} />
        <LinkedPhotos refs={c.photos} photosById={photosById} onOpenPhoto={onOpenPhoto} />
      </div>
      {layer && <RouteMap layers={[layer]} className="jr-ticket-map" />}
      <CostStub cost={item.cost} label={t('Przejazd')}>
        {(trip > 0 && fuel > 0) && (
          <span className="jr-stub-split num">
            {formatCurrency(trip, c.tripCurrency || MAIN)} {t('+ paliwo')} {formatCurrency(fuel, c.fuelCurrency || MAIN)}
          </span>
        )}
      </CostStub>
    </article>
  )
}

// ── stay: key card ──────────────────────────────────────────────────────────

const AMENITIES: Array<[keyof Stay['acc'], string]> = [
  ['wifi', 'Wi-Fi'], ['airConditioning', t('Klimatyzacja')], ['kitchen', t('Kuchnia')],
  ['washingMachine', t('Pralka')], ['balcony', t('Balkon')], ['elevator', t('Winda')],
]

export function StayCard({ item, onOpenPhoto, onOpen, photosById, onOpenTripPhoto }: {
  item: Extract<JourneyItem, { kind: 'checkin' }>; onOpenPhoto?: (src: string) => void; onOpen?: () => void
  photosById?: Map<string, Photo>; onOpenTripPhoto?: (photoId: string, ids: string[]) => void
}) {
  const { stay } = item
  const acc = stay.acc
  const photo = acc.photos?.[0]
  const pin = toLatLng(acc.coordinates)
  const amenities = AMENITIES.filter(([k]) => acc[k])
  const lateIn = acc.actualCheckIn && acc.checkIn && acc.actualCheckIn !== acc.checkIn
  return (
    <article className={`jr-ticket jr-stay${pin ? ' has-map' : ''}${photo ? ' has-photo' : ''}`} style={{ '--tone': 'var(--cat-stay)' } as React.CSSProperties}>
      {onOpen && <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={t('Szczegóły noclegu {name}', { name: acc.name })} />}
      {photo && (
        <button type="button" className="jr-stay-photo" onClick={() => onOpenPhoto?.(imgUrl(photo) ?? photo)} aria-label={t('Zdjęcie: {name}', { name: acc.name })}>
          <img src={imgUrl(photo)} alt="" loading="lazy" />
          {acc.photos.length > 1 && <span>{acc.photos.length} {t('zdjęć')}</span>}
        </button>
      )}
      <div className="jr-ticket-main">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><AppIcon name="key" size={14} /> {t('Zameldowanie')} {item.time ? <span className="num">{item.time}</span> : null}</span>
          {(acc.provider || acc.usługodawca) && <ProviderMark name={(acc.provider || acc.usługodawca)!} />}
        </header>
        <h4 className="jr-stay-name">{acc.name}</h4>
        <p className="jr-stay-where">
          <CountryFlag country={acc.country} />
          {[acc.city, acc.address].filter(Boolean).join(', ')}
        </p>
        <Fields rows={[
          ['moon', t('Noce'), stay.nights],
          ['calendar', 'Do', `${formatDate(stay.checkOutDate, 'd MMM')}${stay.checkOut.includes('T') ? `, ${stay.checkOut.split('T')[1].slice(0, 5)}` : ''}`],
          ['clock', t('Rezerwacja od'), lateIn ? acc.checkIn.replace('T', ', ').slice(0, 17) : null],
          ['bed', t('Łóżka'), acc.beds || null],
          ['layers', t('Piętro'), acc.floor != null && acc.floor !== 0 ? acc.floor : null],
          ['key', t('Odbiór kluczy'), t(acc.checkInType ?? '')],
        ]} />
        {(amenities.length > 0 || acc.offerlink) && (
          <ul className="jr-stay-amenities">
            {amenities.map(([k, label]) => <li key={k}>{label}</li>)}
            {acc.offerlink && (
              <li className="is-link">
                <a href={acc.offerlink} target="_blank" rel="noopener noreferrer">{t('Oferta')} <AppIcon name="arrow-up-right" size={11} /></a>
              </li>
            )}
          </ul>
        )}
        <LinkedPhotos refs={acc.linkedPhotos} photosById={photosById} onOpenPhoto={onOpenTripPhoto} />
      </div>
      {pin && <RouteMap layers={[]} pins={[{ at: pin, color: '#2c64a8' }]} className="jr-ticket-map" />}
      <CostStub cost={stay.cost} label={t('Pobyt')}>
        {stay.perNightPln != null && stay.nights > 1 && (
          <span className="jr-stub-split num">{formatCurrency(Math.round(stay.perNightPln))} {t('/ noc')}</span>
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
      <span>{t('Wymeldowanie')}</span>
      <strong>{item.stay.acc.name}</strong>
      <span className="jr-slim-meta">{item.stay.nights} {tn(item.stay.nights, 'noc', 'noce', 'nocy')}</span>
    </div>
  )
}

export function ArrivalRow({ item }: { item: Extract<JourneyItem, { kind: 'arrival' }> }) {
  const Icon = getTransportIcon(item.mode)
  return (
    <div className="jr-slim is-arrival">
      <Icon size={15} />
      <span>{t('Przylot / przyjazd')}</span>
      <strong>{item.place}</strong>
      <span className="jr-slim-meta">{item.label}{t(', wyjazd dzień wcześniej')}</span>
    </div>
  )
}

// ── activity ────────────────────────────────────────────────────────────────

export function ActivityCard({ item, photosById, onOpenPhoto, onOpen }: {
  item: Extract<JourneyItem, { kind: 'activity' }>
  onOpen?: () => void
  photosById: Map<string, Photo>
  onOpenPhoto: (photoId: string, ids: string[]) => void
}) {
  const a = item.item
  const [open, setOpen] = useState(false)
  const Icon = getActivityIcon(a.category)
  const longText = (a.description?.length ?? 0) > 260
  const linked = getLinkedTransports(a)
  return (
    <article className={`jr-card jr-activity is-${item.category}`}>
      {onOpen && <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={t('Szczegóły: {name}', { name: a.name })} />}
      <div className="jr-card-body">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><Icon size={14} /> {[a.category, a.subcategory].filter(Boolean).map(x => t(capitalize(x!))).join(', ') || t('Aktywność')}</span>
          {(a.location || a.address) && <span className="jr-ticket-carrier">{a.location || a.address}</span>}
        </header>
        <div className="jr-card-title">
          <h4>{withoutVenue(a.name, a.location || a.address)}</h4>
        </div>
        {a.description && (
          <div className={`jr-card-text${longText && !open ? ' is-clamped' : ''}`}>
            <MarkdownText text={a.description} />
          </div>
        )}
        {longText && (
          <button type="button" className="jr-card-more" onClick={() => setOpen(v => !v)}>
            {open ? t('Zwiń opis') : t('Czytaj całość')}
          </button>
        )}
        <Note className="jr-ticket-note" text={a.notes} />
        {(linked.length > 0 || (a.tags?.length ?? 0) > 0) && (
          <div className="jr-chips">
            {linked.map(l => (
              <span key={l.id} className="jr-chip is-linked">
                {(() => { const I = getTransportIcon(l.type); return <I size={12} /> })()}
                {l.label || transportTypeLabel(l.type)}
              </span>
            ))}
            {a.tags?.map(entry => <span key={entry} className="jr-chip">#{entry}</span>)}
          </div>
        )}
        <LinkedPhotos refs={a.photos} photosById={photosById} onOpenPhoto={onOpenPhoto} />
      </div>
      <CostStub cost={item.cost} label={a.sharedCost ? t('Z przejazdem') : t('Koszt')} />
    </article>
  )
}

// ── purchase: receipt ───────────────────────────────────────────────────────

export function PurchaseReceipt({ item, onOpen, photosById, onOpenPhoto }: {
  item: Extract<JourneyItem, { kind: 'purchase' }>; onOpen?: () => void
  photosById?: Map<string, Photo>; onOpenPhoto?: (photoId: string, ids: string[]) => void
}) {
  const p = item.item
  const thumb = imgUrl(p.thumbnailPath || p.imagePath)
  return (
    <article className={`jr-receipt${thumb ? ' has-thumb' : ''}`}>
      {onOpen && <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={t('Szczegóły: {name}', { name: p.name })} />}
      {thumb && <img className="jr-receipt-thumb" src={thumb} alt="" loading="lazy" />}
      <div className="jr-receipt-main">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><AppIcon name="gift" size={14} /> {t(capitalize(purchaseCategoryLabel(p.category))) || t('Zakup')}</span>
          {(p.shop || p.location) && <span className="jr-ticket-carrier">{p.shop || p.location}</span>}
        </header>
        <div className="jr-receipt-body">
          <h4>{withoutVenue(p.name, p.shop || p.location)}</h4>
          <p className="jr-card-meta">
            {p.recipient && <span><AppIcon name="people" size={12} /> {t('dla:')} {p.recipient}</span>}
            {p.model3dPath && <span><AppIcon name="layers" size={12} /> {t('model 3D')}</span>}
          </p>
          {p.notes && <p className="jr-receipt-note">{p.notes}</p>}
          <LinkedPhotos refs={p.photos} photosById={photosById} onOpenPhoto={onOpenPhoto} />
        </div>
      </div>
      <CostStub cost={item.cost} label={t('Razem')} />
    </article>
  )
}

