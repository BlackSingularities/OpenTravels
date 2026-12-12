import { normalizeTransportType, TRANSPORT_CONFIG, transportTypeLabel } from '../../config/constants'
import { MAIN } from '../../config/currency'

/**
 * One shape for every leg — flights, car trips and the "other" transports —
 * so the Transport registry and the travel's Transport tab render the same view.
 * `record` is the untouched API record, handed to the transport detail modal.
 */
export interface TransportLeg {
  id: string
  mode: string
  label: string
  color: string
  record: any
  travelId?: string
  /** YYYY-MM-DD of departure; '' when unknown. */
  date: string
  depTime: string | null
  arrTime: string | null
  /** Arrival on a later day (+1, +2…). */
  overnight: number
  from: string
  to: string
  /** Airport code / station shown under the city. */
  fromSub: string
  toSub: string
  carrier: string
  /** Flight / train / bus number. */
  number: string
  minutes: number | null
  km: number | null
  /** Price in PLN when known, used for sums and sorting. */
  pricePln: number | null
  price: number
  currency: string
  /** Price is a linked activity's, shown for information only. */
  sharedPrice: boolean
}

const datePart = (v?: string | null) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '')
const timePart = (v?: string | null): string | null => {
  if (!v) return null
  if (/^\d{1,2}:\d{2}/.test(v)) return v.slice(0, 5).padStart(5, '0')
  const m = v.match(/T(\d{2}:\d{2})/)
  return m ? m[1] : null
}
const num = (v: unknown): number => {
  const n = typeof v === 'string' ? parseFloat(v) : Number(v)
  return Number.isFinite(n) ? n : 0
}

/** "2h 15min", "135", 135 → minutes. */
export function toMinutes(v: unknown): number | null {
  if (v == null || v === '') return null
  if (typeof v === 'number') return v > 0 ? Math.round(v) : null
  const s = String(v).trim()
  if (/^\d+$/.test(s)) return Number(s) || null
  const m = s.match(/(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?/)
  const total = (Number(m?.[1] ?? 0) * 60) + Number(m?.[2] ?? 0)
  return total > 0 ? total : null
}

const minutesBetween = (date: string, dep: string | null, arrDate: string, arr: string | null): number | null => {
  if (!date || !dep || !arr) return null
  const a = new Date(`${date}T${dep}`).getTime()
  const b = new Date(`${arrDate || date}T${arr}`).getTime()
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  const diff = (b - a) / 60000
  return diff > 0 ? Math.round(diff) : null
}

const dayDiff = (a: string, b: string) => (a && b ? Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000) : 0)

function build(mode: string, record: any, parts: {
  date: string; depTime: string | null; arrDate: string; arrTime: string | null
  from: string; to: string; fromSub?: string; toSub?: string; carrier?: string; number?: string
  minutes?: number | null; price: number; currency?: string
}): TransportLeg {
  const cfg = TRANSPORT_CONFIG[mode] ?? TRANSPORT_CONFIG.other
  const pricePln = record.pricePln != null ? num(record.pricePln) : (parts.currency ?? MAIN) === MAIN && parts.price > 0 ? parts.price : null
  return {
    id: `${mode}-${record.id ?? `${parts.date}-${parts.from}`}`,
    mode,
    label: TRANSPORT_CONFIG[mode] ? cfg.label : transportTypeLabel(mode),
    color: cfg.color,
    record,
    travelId: record.travelId != null ? String(record.travelId) : undefined,
    date: parts.date,
    depTime: parts.depTime,
    arrTime: parts.arrTime,
    overnight: Math.max(0, dayDiff(parts.date, parts.arrDate)),
    from: parts.from || '—',
    to: parts.to || '—',
    fromSub: parts.fromSub ?? '',
    toSub: parts.toSub ?? '',
    carrier: parts.carrier ?? '',
    number: parts.number ?? '',
    minutes: parts.minutes ?? minutesBetween(parts.date, parts.depTime, parts.arrDate, parts.arrTime),
    km: num(record.distance) > 0 ? num(record.distance) : null,
    pricePln: pricePln && pricePln > 0 ? pricePln : null,
    price: parts.price,
    currency: parts.currency ?? MAIN,
    sharedPrice: !(parts.price > 0) && !!record.linkedAttractionPrice,
  }
}

const city = (v: any): string => (typeof v === 'string' ? v : v?.city ?? '')

export function flightLeg(f: any): TransportLeg {
  const date = datePart(f.departureTime) || datePart(f.date)
  return build('flight', { ...f, type: 'flight' }, {
    date, depTime: timePart(f.departureTime), arrDate: datePart(f.arrivalTime) || date, arrTime: timePart(f.arrivalTime),
    from: city(f.from), to: city(f.to), fromSub: f.from?.airport ?? '', toSub: f.to?.airport ?? '',
    carrier: f.airline ?? '', number: f.flightNumber ?? '',
    minutes: toMinutes(f.duration), price: num(f.price), currency: f.currency,
  })
}

export function carLeg(c: any): TransportLeg {
  const date = datePart(c.date) || datePart(c.departureTime)
  const price = num(c.price) || num(c.tripCost) + num(c.fuelCost) || num(c.rentalCost)
  return build('car', { ...c, type: 'car' }, {
    date, depTime: timePart(c.departureTime), arrDate: datePart(c.arrivalDate) || datePart(c.arrivalTime) || date, arrTime: timePart(c.arrivalTime),
    from: city(c.from), to: city(c.to), carrier: c.vehicle ?? c.carModel ?? '',
    minutes: toMinutes(c.duration) ?? toMinutes(c.gpxStats?.durationMin), price, currency: c.currency ?? c.tripCurrency,
  })
}

export function otherLeg(t: any): TransportLeg {
  const mode = normalizeTransportType(t.type)
  const date = datePart(t.departureTime) || datePart(t.date)
  return build(mode, t, {
    date, depTime: timePart(t.departureTime), arrDate: datePart(t.arrivalTime) || date, arrTime: timePart(t.arrivalTime),
    from: city(t.from), to: city(t.to), carrier: t.operator ?? t.company ?? '',
    number: t.trainNumber ?? t.busNumber ?? t.lineNumber ?? '',
    minutes: toMinutes(t.duration), price: num(t.price), currency: t.currency,
  })
}

export function toLegs(flights: any[], cars: any[], others: any[]): TransportLeg[] {
  return [...flights.map(flightLeg), ...cars.map(carLeg), ...others.map(otherLeg)]
}

// rough per-passenger-km emissions, kg CO₂
const CO2_KG_PER_KM: Record<string, number> = { flight: 0.15, car: 0.17, taxi: 0.17, bus: 0.03, train: 0.035, metro: 0.03, tram: 0.03, ferry: 0.12 }

export function legStats(legs: TransportLeg[]) {
  let km = 0, minutes = 0, pln = 0, priced = 0, co2 = 0
  for (const l of legs) {
    km += l.km ?? 0
    minutes += l.minutes ?? 0
    if (l.pricePln && !l.sharedPrice) { pln += l.pricePln; priced++ }
    co2 += (l.km ?? 0) * (CO2_KG_PER_KM[l.mode] ?? 0)
  }
  return { count: legs.length, km: Math.round(km), minutes, pln: Math.round(pln), avg: priced ? Math.round(pln / priced) : 0, co2: Math.round(co2) }
}
