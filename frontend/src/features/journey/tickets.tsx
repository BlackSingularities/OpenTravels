import { useState } from 'react'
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
import RouteMap, { greatCircle, toLatLng, type LatLng } from './RouteMap'
import type { Photo } from '../../types'
import type { JourneyDetail } from './JourneyDetailModal'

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
function CostStub({ cost, label = 'Koszt', note, children }: {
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
        note && <strong className="jr-stub-amount is-empty">{note}</strong>
      )}
      {children}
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

// ── notes: long free text laid out as facts + short points ─────────────────

// abbreviations that end a "sentence" only seemingly: before a number (ok. 10)
// or before a proper name (ul. Długa, St. George)
const ABBR_NUM = /(?:^|\s)(?:ok|np|nr|godz|min|tj|ew|wg|ca|approx)\.$/i
const ABBR_NAME = /(?:^|\s)(?:ul|al|pl|os|św|im|St|Dr|Mr|Mrs|Ms)\.$/

function splitSentences(text: string): string[] {
  const raw = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-ZĄĆĘŁŃÓŚŹŻ0-9„"(])/)
  const out: string[] = []
  for (const part of raw) {
    const prev = out[out.length - 1]
    if (prev && (ABBR_NAME.test(prev) || (ABBR_NUM.test(prev) && /^\d/.test(part)))) out[out.length - 1] += ` ${part}`
    else out.push(part)
  }
  return out.map(x => x.trim()).filter(Boolean)
}

const FACT = /^([A-ZĄĆĘŁŃÓŚŹŻa-ząćęłńóśźż][^:]{1,38}):\s+(.+?)\.?$/

// every fact label gets an icon, picked from what it talks about
const FACT_ICONS: Array<[RegExp, AppIconName]> = [
  [/metr|stacj|przystan|peron/i, 'metro'],
  [/bilet|wejści|rezerwac|voucher/i, 'ticket'],
  [/potwierdz|numer|kod|id\b|nr\b/i, 'key'],
  [/godzin|czas|otwar|zamkn/i, 'clock'],
  [/data|termin|dzień/i, 'calendar'],
  [/adres|lokalizac|miejsc|wejście/i, 'pin'],
  [/cen|koszt|opłat|płatn|kwot/i, 'wallet'],
  [/osob|dorosł|dzieck|pasażer|gości/i, 'people'],
  [/telefon|mail|kontakt/i, 'mail'],
  [/wifi|internet/i, 'wifi'],
  [/strona|link|www/i, 'link'],
]
const factIcon = (label: string): AppIconName => FACT_ICONS.find(([re]) => re.test(label))?.[1] ?? 'info'

// "Royal Ontario Museum – General Admission" next to the venue "Royal Ontario Museum" → "General Admission"
export function withoutVenue(name: string, venue?: string | null): string {
  const v = venue?.trim().toLowerCase()
  if (!v || !name) return name
  const parts = name.split(/\s+[–—-]\s+/)
  if (parts.length < 2) return name
  const kept = parts.filter(p => {
    const s = p.trim().toLowerCase()
    return !(s === v || s.includes(v) || v.includes(s))
  })
  return kept.length && kept.length < parts.length ? kept.join(' – ') : name
}

function parseNote(text?: string | null): { plain?: string; facts: Array<[string, string]>; points: string[] } {
  const facts: Array<[string, string]> = []
  const points: string[] = []
  if (!text?.trim()) return { facts, points }
  const sentences = splitSentences(text)
  if (sentences.length < 2) return { plain: text, facts, points }
  for (const sentence of sentences) {
    const m = sentence.match(FACT)
    if (m && m[2].length <= 90) facts.push([m[1], m[2]])
    else points.push(sentence.replace(/\.$/, ''))
  }
  return { facts, points }
}

/** Note facts as ticket field rows — tickets show them next to Data / Śr. prędkość. */
const noteFields = (text?: string | null): FieldRow[] =>
  parseNote(text).facts.map(([k, v]) => [factIcon(k), k, v])

/** Free-text notes. "Label: value" sentences become a small fact grid,
 *  the rest a list of points; a one-liner stays a plain line. */
function Note({ text, className = 'jr-ticket-note', withFacts = true }: { text?: string | null; className?: string; withFacts?: boolean }) {
  const { plain, facts: all, points } = parseNote(text)
  if (plain) return <p className={className}>{plain}</p>
  const facts = withFacts ? all : []
  if (!points.length && !facts.length) return null
  return (
    <div className={`${className} jr-note`}>
      {points.length > 0 && (
        <ul className={`jr-note-points${points.length > 2 ? ' is-cols' : ''}`}>
          {points.map((pt, i) => <li key={i}>{pt}</li>)}
        </ul>
      )}
      {facts.length > 0 && (
        <dl className="jr-note-facts">
          {facts.map(([k, v], i) => <div key={i}><dt><AppIcon name={factIcon(k)} size={11} />{k}</dt><dd className="num">{v}</dd></div>)}
        </dl>
      )}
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
  const fields: FieldRow[] = [
    ['calendar', 'Data', formatDate(datePart(f.departureTime), 'd MMM yyyy')],
    ['ticket', 'Miejsce', f.seatNumber],
    ['crown', 'Klasa', f.class],
    ['plane', 'Samolot', f.aircraft],
    ['key', 'Rejestracja', f.registration],
    ['wifi', 'Znak wywoławczy', f.callsign],
    ['compass', 'Śr. prędkość', avgSpeed(f.distance, f.duration)],
    ['arrow-up-right', 'Pułap maks.', f.gpxStats?.elevationMaxM ? `${kmFmt.format(f.gpxStats.elevationMaxM)} m` : null],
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
        <Fields rows={[...fields, ...noteFields(f.notes)]} />
        <Note text={f.notes} withFacts={false} />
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
        <div className="jr-pass-route is-ride">
          <div className="jr-pass-end">
            <span className="jr-pass-code num">{item.time ?? '—'}</span>
            <span className="jr-pass-place">{t.from}</span>
          </div>
          <div className="jr-pass-path" aria-hidden="true">
            <svg viewBox="0 0 200 40" preserveAspectRatio="none">
              <path d="M4 20 L196 20" pathLength={100} />
            </svg>
            <span className="jr-pass-plane"><Icon size={16} /></span>
            <span className="jr-pass-dur num">{[duration, distance].filter(Boolean).join(' · ')}</span>
          </div>
          <div className="jr-pass-end is-dest">
            <span className="jr-pass-code num">
              {item.endTime ?? '—'}
              {item.overnight > 0 && <sup title="Przyjazd następnego dnia">+{item.overnight}</sup>}
            </span>
            <span className="jr-pass-place">{t.to}</span>
          </div>
        </div>
        <Fields rows={[
          ['calendar', 'Data', formatDate(item.date, 'd MMM yyyy')],
          ['compass', 'Śr. prędkość', avgSpeed(distanceKm, minutes)],
          ...noteFields(t.notes),
        ]} />
        <Note text={t.notes} withFacts={false} />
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
        <div className="jr-pass-route is-ride">
          <div className="jr-pass-end">
            <span className="jr-pass-code num">{item.time ?? '—'}</span>
            <span className="jr-pass-place">{c.from}</span>
          </div>
          <div className="jr-pass-path" aria-hidden="true">
            <svg viewBox="0 0 200 40" preserveAspectRatio="none">
              <path d="M4 20 L196 20" pathLength={100} />
            </svg>
            <span className="jr-pass-plane"><AppIcon name="car" size={16} /></span>
            <span className="jr-pass-dur num">
              {[c.gpxStats?.durationMin ? formatMinutes(c.gpxStats.durationMin) : null, km(distanceKm)].filter(Boolean).join(' · ')}
            </span>
          </div>
          <div className="jr-pass-end is-dest">
            <span className="jr-pass-code num">{item.endTime ?? '—'}</span>
            <span className="jr-pass-place">{c.to}</span>
          </div>
        </div>
        <Fields rows={[
          ['calendar', 'Data', formatDate(item.date, 'd MMM yyyy')],
          ['compass', 'Śr. prędkość', avgSpeed(distanceKm, c.gpxStats?.durationMin)],
          ['wallet', 'Koszt / 100 km', per100 ? formatCurrency(Math.round(per100)) : null],
          ['people', 'Kierowca', c.driver],
          ['car', 'Auto', c.owner],
          ...noteFields(c.notes),
        ]} />
        <Note text={c.notes} withFacts={false} />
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

export function StayCard({ item, onOpenPhoto, onOpen }: { item: Extract<JourneyItem, { kind: 'checkin' }>; onOpenPhoto?: (src: string) => void; onOpen?: () => void }) {
  const { stay } = item
  const acc = stay.acc
  const photo = acc.photos?.[0]
  const pin = toLatLng(acc.coordinates)
  const amenities = AMENITIES.filter(([k]) => acc[k])
  const lateIn = acc.actualCheckIn && acc.checkIn && acc.actualCheckIn !== acc.checkIn
  return (
    <article className={`jr-ticket jr-stay${pin ? ' has-map' : ''}${photo ? ' has-photo' : ''}`} style={{ '--tone': 'var(--cat-stay)' } as React.CSSProperties}>
      {onOpen && <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={`Szczegóły noclegu ${acc.name}`} />}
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
        <Fields rows={[
          ['moon', 'Noce', stay.nights],
          ['calendar', 'Do', `${formatDate(stay.checkOutDate, 'd MMM')}${stay.checkOut.includes('T') ? `, ${stay.checkOut.split('T')[1].slice(0, 5)}` : ''}`],
          ['clock', 'Rezerwacja od', lateIn ? acc.checkIn.replace('T', ', ').slice(0, 17) : null],
          ['bed', 'Łóżka', acc.beds || null],
          ['layers', 'Piętro', acc.floor != null && acc.floor !== 0 ? acc.floor : null],
          ['key', 'Odbiór kluczy', acc.checkInType],
        ]} />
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

export function ActivityCard({ item, photosById, onOpenPhoto, onOpen }: {
  item: Extract<JourneyItem, { kind: 'activity' }>
  onOpen?: () => void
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
      {onOpen && <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={`Szczegóły: ${a.name}`} />}
      <div className="jr-card-body">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><Icon size={14} /> {capitalize([a.category, a.subcategory].filter(Boolean).join(', ')) || 'Aktywność'}</span>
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
            {open ? 'Zwiń opis' : 'Czytaj całość'}
          </button>
        )}
        <Note text={a.notes} />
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
      <CostStub cost={item.cost} label={a.sharedCost ? 'Z przejazdem' : 'Koszt'} />
    </article>
  )
}

// ── purchase: receipt ───────────────────────────────────────────────────────

export function PurchaseReceipt({ item, onOpen }: { item: Extract<JourneyItem, { kind: 'purchase' }>; onOpen?: () => void }) {
  const p = item.item
  const thumb = imgUrl(p.thumbnailPath || p.imagePath)
  return (
    <article className={`jr-receipt${thumb ? ' has-thumb' : ''}`}>
      {onOpen && <button type="button" className="jr-ticket-hit" onClick={onOpen} aria-label={`Szczegóły: ${p.name}`} />}
      {thumb && <img className="jr-receipt-thumb" src={thumb} alt="" loading="lazy" />}
      <div className="jr-receipt-main">
        <header className="jr-ticket-head">
          <span className="jr-ticket-kind"><AppIcon name="gift" size={14} /> {capitalize(purchaseCategoryLabel(p.category)) || 'Zakup'}</span>
          {(p.shop || p.location) && <span className="jr-ticket-carrier">{p.shop || p.location}</span>}
        </header>
        <div className="jr-receipt-body">
          <h4>{withoutVenue(p.name, p.shop || p.location)}</h4>
          <p className="jr-card-meta">
            {p.country && <span><CountryFlag country={p.country} /> {p.country}</span>}
            {p.recipient && <span><AppIcon name="people" size={12} /> dla: {p.recipient}</span>}
            {p.model3dPath && <span><AppIcon name="layers" size={12} /> model 3D</span>}
          </p>
          {p.notes && <p className="jr-receipt-note">{p.notes}</p>}
        </div>
      </div>
      <CostStub cost={item.cost} label="Razem" />
    </article>
  )
}

// ── detail modal payloads ───────────────────────────────────────────────────

const costText = (cost?: Money): string | null => {
  if (!cost || !cost.amount) return null
  return cost.pln != null ? formatCurrency(cost.pln) : formatCurrency(cost.amount, cost.currency)
}
const urls = (list: Array<string | null | undefined>) => list.map(x => (x ? imgUrl(x) : null)).filter(Boolean) as string[]

export function stayDetail(item: Extract<JourneyItem, { kind: 'checkin' }>): JourneyDetail {
  const acc = item.stay.acc
  return {
    section: 'accommodation',
    data: acc as unknown as Record<string, unknown>,
    title: acc.name,
    subtitle: [acc.city, `${item.stay.nights} ${item.stay.nights === 1 ? 'noc' : item.stay.nights < 5 ? 'noce' : 'nocy'}`].filter(Boolean).join(' · '),
    icon: <AppIcon name="bed" size={24} />,
    color: 'var(--cat-stay)',
    cost: costText(item.stay.cost),
    images: urls(acc.photos ?? []),
  }
}

export function activityDetail(item: Extract<JourneyItem, { kind: 'activity' }>, photosById: Map<string, Photo>): JourneyDetail {
  const a = item.item
  const Icon = getActivityIcon(a.category)
  return {
    section: 'timeline',
    data: a as unknown as Record<string, unknown>,
    title: a.name,
    subtitle: a.location || a.address || undefined,
    icon: <Icon size={24} />,
    color: 'var(--cat-activity)',
    cost: costText(item.cost),
    images: urls((a.photos ?? []).map(ref => { const ph = photosById.get(ref); return ph ? ph.imagePath : ref })),
  }
}

export function purchaseDetail(item: Extract<JourneyItem, { kind: 'purchase' }>): JourneyDetail {
  const p = item.item
  return {
    section: 'souvenir',
    data: p as unknown as Record<string, unknown>,
    title: p.name,
    subtitle: p.shop || p.location || undefined,
    icon: <AppIcon name="gift" size={24} />,
    color: 'var(--cat-shopping)',
    cost: costText(item.cost),
    images: urls([p.imagePath]),
  }
}
