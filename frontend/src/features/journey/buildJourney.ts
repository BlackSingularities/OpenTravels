/**
 * Assembles a travel into a day-by-day journey: every flight, ride, stay,
 * activity, purchase and photo placed on the day it happened, with costs
 * attributed to the day they were incurred.
 *
 * Cost rules (they match /travels/{id}/expenses, so the grand total agrees
 * with the Wydatki tab):
 *  - transport, activities and purchases count on their own date;
 *  - a stay's price is spread evenly over its nights, so each day shows what
 *    sleeping there that night cost. The check-in ticket still shows the
 *    full price.
 *  - a transport with no own price but a linked shared-cost activity shows
 *    that activity's price as information only — never added to totals.
 */
import type { Accommodation, CarTrip, ExpenseItem, Flight, OtherTransport, Photo, Travel } from '../../types'
import { effectiveCheckIn, effectiveCheckOut } from '../../utils/accommodation'
import { byTakenTime } from '../../utils/photoOrder'
import { normalizeTransportType } from '../../config/constants'
import { t } from '../../i18n'
import { MAIN } from '../../config/currency'

export type CostCategory = 'transport' | 'stay' | 'activity' | 'food' | 'shopping'

export const COST_CATEGORIES: Array<{ id: CostCategory; label: string; color: string }> = [
  { id: 'transport', label: t('Transport'), color: 'var(--cat-transport)' },
  { id: 'stay', label: t('Noclegi'), color: 'var(--cat-stay)' },
  { id: 'activity', label: t('Aktywności'), color: 'var(--cat-activity)' },
  { id: 'food', label: t('Jedzenie'), color: 'var(--cat-food)' },
  { id: 'shopping', label: t('Zakupy'), color: 'var(--cat-shopping)' },
]

export interface Money {
  /** Amount in PLN used for every sum; null when it could not be converted. */
  pln: number | null
  amount: number | null
  currency: string
}

export interface Stay {
  key: string
  acc: Accommodation
  checkIn: string
  checkOut: string
  checkInDate: string
  checkOutDate: string
  nights: number
  perNightPln: number | null
  cost: Money
}

interface ItemBase {
  id: string
  date: string
  /** "HH:MM" or null when the record has no time of day. */
  time: string | null
}

export type JourneyItem =
  | (ItemBase & { kind: 'flight'; flight: Flight; cost: Money; endTime: string | null; overnight: number })
  | (ItemBase & { kind: 'transport'; ride: OtherTransport; mode: string; cost: Money; endTime: string | null; overnight: number })
  | (ItemBase & { kind: 'car'; car: CarTrip; cost: Money; endTime: string | null })
  | (ItemBase & { kind: 'checkin'; stay: Stay })
  | (ItemBase & { kind: 'checkout'; stay: Stay })
  | (ItemBase & { kind: 'arrival'; label: string; place: string; mode: string; refId: string })
  | (ItemBase & { kind: 'activity'; item: ExpenseItem; cost: Money; category: CostCategory })
  | (ItemBase & { kind: 'purchase'; item: ExpenseItem; cost: Money; category: CostCategory })

export interface WeatherDay {
  date: string
  icon?: string
  tempMax?: number
  tempMin?: number
  description?: string
  precipitation?: number
}

export interface JourneyDay {
  date: string
  /** 1-based day of the trip; days before the official start are ≤ 0. */
  index: number
  inRange: boolean
  items: JourneyItem[]
  /** every photo of the day (counts) */
  photos: Photo[]
  /** the day's photos not already shown at a ticket or a stay (the photo strip) */
  loose: Photo[]
  weather?: WeatherDay
  cities: Array<{ city: string; country?: string }>
  night?: { stay: Stay; nightNo: number }
  cost: { total: number; byCategory: Record<CostCategory, number>; stayShare: number }
  hasUnconverted: boolean
  /** Distance and time spent moving that day (legs departing on it). */
  transit: { km: number; minutes: number; legs: number }
}

export interface RouteStop {
  city: string
  country?: string
  nights: number
  date: string
  /** Mode used to reach this stop from the previous one. */
  via?: string
  /** Length of that main hop, km. */
  viaKm?: number
  /** Last day of a stay (check-out). */
  until?: string
  /** Local wall time of the check-in and check-out ("YYYY-MM-DDTHH:MM"), for the time-scaled ribbon. */
  arrive?: string
  leave?: string
  /** Local departure and arrival of the main hop that leads here. */
  viaFrom?: string
  viaTo?: string
  /** Every movement of that hop in order, so a connection shows its transfer. */
  legs?: RouteLeg[]
  kind: 'origin' | 'stay' | 'end'
}

export interface RouteLeg {
  via: string
  km?: number
  /** Local wall times "YYYY-MM-DDTHH:MM". */
  from: string
  to: string
  fromPlace: string
  toPlace: string
  /** Short name of where this leg lands (airport code when there is one). */
  stop: string
}

export interface Journey {
  days: JourneyDay[]
  stays: Stay[]
  route: RouteStop[]
  totals: {
    costPln: number
    byCategory: Record<CostCategory, number>
    distanceKm: number
    nights: number
    flights: number
    rides: number
    activities: number
    purchases: number
    photos: number
    maxDayCost: number
    busiestDay?: string
    longestLeg?: { label: string; km: number; mode: string }
    transitMinutes: number
  }
}

// ── helpers ─────────────────────────────────────────────────────────────────

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  return Number.isFinite(n) ? n : null
}

function money(amount: unknown, currency: string | undefined, pricePln: unknown): Money {
  const a = num(amount)
  const cur = (currency || MAIN).toUpperCase()
  const pln = num(pricePln) ?? (a != null && cur === MAIN ? a : null)
  return { amount: a, currency: cur, pln: a === 0 ? 0 : pln }
}

export const datePart = (value?: string | null): string => (value ? String(value).slice(0, 10) : '')

export const timePart = (value?: string | null): string | null => {
  if (!value) return null
  const s = String(value)
  if (/^\d{2}:\d{2}/.test(s)) return s.slice(0, 5)
  const entry = s.split('T')[1]
  if (!entry) return null
  const hhmm = entry.slice(0, 5)
  return /^\d{2}:\d{2}$/.test(hhmm) ? hhmm : null
}

function addDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + delta))
  return dt.toISOString().slice(0, 10)
}

function daysBetween(a: string, b: string): number {
  const [y1, m1, d1] = a.split('-').map(Number)
  const [y2, m2, d2] = b.split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000)
}

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)

const FOOD_WORDS = ['jedzenie', 'food', 'restauracja', 'kawiarnia', 'bar', 'street food', 'fast food', 'alkohol', 'dostawa']

function activityCategory(item: ExpenseItem): CostCategory {
  const c = `${item.category ?? ''} ${item.subcategory ?? ''}`.toLowerCase()
  return FOOD_WORDS.some(w => c.includes(w)) ? 'food' : 'activity'
}

function purchaseCategory(item: ExpenseItem): CostCategory {
  const c = (item.category ?? '').toLowerCase()
  return c === 'jedzenie' || c === 'food' || c === 'alkohol' ? 'food' : 'shopping'
}

const emptyByCategory = (): Record<CostCategory, number> => ({ transport: 0, stay: 0, activity: 0, food: 0, shopping: 0 })

const cityOf = (endpoint: Flight['from'] | string | undefined): string =>
  typeof endpoint === 'string' ? endpoint : endpoint?.city || endpoint?.airport || ''

// ── builder ─────────────────────────────────────────────────────────────────

export interface JourneyInput {
  travel: Travel
  flights: Flight[]
  carTrips: CarTrip[]
  other: OtherTransport[]
  expenseItems: ExpenseItem[]
  photos: Photo[]
  weather: WeatherDay[]
}

export function buildJourney({ travel, flights, carTrips, other, expenseItems, photos, weather }: JourneyInput): Journey {
  const items: JourneyItem[] = []

  // photos pinned to a record show at its ticket; the day strip leaves them out
  const pinned = new Set<string>()
  const pin = (refs?: unknown) => { if (Array.isArray(refs)) for (const r of refs) if (typeof r === 'string') pinned.add(r) }
  for (const r of [...flights, ...carTrips, ...other, ...expenseItems] as Array<{ photos?: unknown }>) pin(r.photos)
  for (const a of travel.accommodation ?? []) pin(a.linkedPhotos)

  // stays
  const stays: Stay[] = (travel.accommodation ?? [])
    .map((acc, i) => {
      const checkIn = effectiveCheckIn(acc)
      const checkOut = effectiveCheckOut(acc)
      const checkInDate = datePart(checkIn)
      const checkOutDate = datePart(checkOut)
      const nights = checkInDate && checkOutDate ? Math.max(0, daysBetween(checkInDate, checkOutDate)) : 0
      const cost = money(acc.price, acc.currency, acc.pricePln)
      return {
        key: `stay-${i}`,
        acc,
        checkIn,
        checkOut,
        checkInDate,
        checkOutDate,
        nights,
        cost,
        perNightPln: cost.pln != null && nights > 0 ? cost.pln / nights : cost.pln,
      }
    })
    .filter(s => s.checkInDate)
    .sort((a, b) => a.checkIn.localeCompare(b.checkIn))

  for (const stay of stays) {
    items.push({ kind: 'checkin', id: `${stay.key}-in`, date: stay.checkInDate, time: timePart(stay.checkIn), stay })
    if (stay.checkOutDate) {
      items.push({ kind: 'checkout', id: `${stay.key}-out`, date: stay.checkOutDate, time: timePart(stay.checkOut), stay })
    }
  }

  // flights
  for (const f of flights) {
    const date = datePart(f.departureTime)
    if (!date) continue
    const arrDate = datePart(f.arrivalTime)
    const overnight = arrDate && isDate(arrDate) ? Math.max(0, daysBetween(date, arrDate)) : 0
    items.push({
      kind: 'flight', id: `flight-${f.id}`, date, time: timePart(f.departureTime), endTime: timePart(f.arrivalTime),
      overnight, flight: f, cost: money(f.price, f.currency, f.pricePln),
    })
    if (overnight > 0) {
      items.push({
        kind: 'arrival', id: `arrival-flight-${f.id}`, date: arrDate, time: timePart(f.arrivalTime),
        label: [f.airline, f.flightNumber].filter(Boolean).join(' ') || t('Lot'),
        place: cityOf(f.to), mode: 'flight', refId: `flight-${f.id}`,
      })
    }
  }

  // other transports
  for (const tr of other) {
    const date = datePart(tr.departureTime) || datePart((tr as { date?: string }).date)
    if (!date) continue
    const arrDate = datePart(tr.arrivalTime)
    const overnight = arrDate && isDate(arrDate) ? Math.max(0, daysBetween(date, arrDate)) : 0
    const mode = normalizeTransportType(tr.type)
    items.push({
      kind: 'transport', id: `ride-${tr.id}`, date, time: timePart(tr.departureTime), endTime: timePart(tr.arrivalTime),
      overnight, ride: tr, mode, cost: money(tr.price, tr.currency, tr.pricePln),
    })
    if (overnight > 0) {
      items.push({
        kind: 'arrival', id: `arrival-ride-${tr.id}`, date: arrDate, time: timePart(tr.arrivalTime),
        label: tr.operator || mode, place: tr.to, mode, refId: `ride-${tr.id}`,
      })
    }
  }

  // car trips (price = trip + fuel; pricePln already sums both when converted)
  for (const c of carTrips) {
    const date = datePart(c.departureTime && c.departureTime.includes('T') ? c.departureTime : c.date)
    if (!date) continue
    const total = (num(c.tripCost) ?? 0) + (num(c.fuelCost) ?? 0)
    const sameCurrency = !c.fuelCost || (c.tripCurrency || MAIN) === (c.fuelCurrency || MAIN)
    items.push({
      kind: 'car', id: `car-${c.id}`, date, time: timePart(c.departureTime), endTime: timePart(c.arrivalTime),
      car: c,
      cost: money(total, sameCurrency ? c.tripCurrency : MAIN, c.pricePln ?? (sameCurrency && (c.tripCurrency || MAIN) === MAIN ? total : null)),
    })
  }

  // activities + purchases
  for (const e of expenseItems) {
    const date = datePart(e.date)
    if (!date) continue
    const base = { id: `${e.kind}-${e.id}`, date, time: timePart(e.time) ?? timePart(e.date), item: e, cost: money(e.price, e.currency, e.pricePln) }
    if (e.kind === 'purchase') items.push({ ...base, kind: 'purchase', category: purchaseCategory(e) })
    else items.push({ ...base, kind: 'activity', category: activityCategory(e) })
  }

  // ── day range ──
  const start = isDate(datePart(travel.startDate)) ? datePart(travel.startDate) : ''
  const end = isDate(datePart(travel.endDate)) ? datePart(travel.endDate) : ''
  const photoDates = photos.map(p => datePart(p.date)).filter(isDate)
  const allDates = [...items.map(i => i.date), ...photoDates].filter(isDate).sort()
  const first = [start, allDates[0]].filter(Boolean).sort()[0]
  const last = [end, allDates[allDates.length - 1]].filter(Boolean).sort().reverse()[0]
  // Every day of the trip itself is shown (empty ones included, they are part
  // of the itinerary); days before or after it only when something happened
  // on them — a visa bought two weeks earlier must not drag in two weeks of
  // empty days.
  const contentDates = new Set(allDates)
  const dates: string[] = []
  if (first && last) {
    for (let d = first; d <= last && dates.length < 400; d = addDays(d, 1)) {
      const inTrip = (!start || d >= start) && (!end || d <= end)
      if (inTrip || contentDates.has(d)) dates.push(d)
    }
  }

  const weatherByDate = new Map(weather.map(w => [w.date, w]))
  const cityDates = new Map<string, Array<{ city: string; country?: string }>>()
  for (const vc of travel.visitedCities ?? []) {
    for (const d of vc.dates ?? []) {
      const key = datePart(d)
      if (!cityDates.has(key)) cityDates.set(key, [])
      cityDates.get(key)!.push({ city: vc.city, country: vc.country })
    }
  }

  const ORDER: Record<JourneyItem['kind'], number> = {
    checkout: 0, arrival: 1, flight: 2, transport: 2, car: 2, activity: 3, purchase: 4, checkin: 5,
  }

  const days: JourneyDay[] = dates.map(date => {
    const dayItems = items
      .filter(i => i.date === date)
      .sort((a, b) => {
        // Timed items in clock order; untimed ones fall back to a sensible slot:
        // checkout in the morning, check-in mid-afternoon, and undated-in-time
        // activities/purchases in the evening — after the day's travel, which
        // is what an untimed "we arrived and walked around" entry describes.
        const slot = (i: JourneyItem) =>
          i.time ?? (i.kind === 'checkout' ? '10:00' : i.kind === 'checkin' ? '15:00' : i.kind === 'arrival' ? '09:00' : '19:00')
        return slot(a).localeCompare(slot(b)) || ORDER[a.kind] - ORDER[b.kind]
      })

    const night = stays
      .map(stay => ({ stay, n: daysBetween(stay.checkInDate, date) }))
      .find(({ stay, n }) => n >= 0 && n < stay.nights && !!stay.checkOutDate)

    const byCategory = emptyByCategory()
    let hasUnconverted = false
    for (const it of dayItems) {
      if (it.kind === 'flight' || it.kind === 'transport' || it.kind === 'car') {
        if (it.cost.pln != null) byCategory.transport += it.cost.pln
        else if (it.cost.amount) hasUnconverted = true
      } else if (it.kind === 'activity' || it.kind === 'purchase') {
        if (it.cost.pln != null) byCategory[it.category] += it.cost.pln
        else if (it.cost.amount) hasUnconverted = true
      }
    }
    const stayShare = night?.stay.perNightPln ?? 0
    byCategory.stay += stayShare
    if (night && night.stay.cost.pln == null && night.stay.cost.amount) hasUnconverted = true

    const cities = cityDates.get(date) ?? (night ? [{ city: night.stay.acc.city, country: night.stay.acc.country }] : [])

    const transit = { km: 0, minutes: 0, legs: 0 }
    for (const it of dayItems) {
      if (it.kind === 'flight') {
        transit.legs++; transit.km += num(it.flight.distance) ?? 0; transit.minutes += num(it.flight.duration) ?? 0
      } else if (it.kind === 'transport') {
        transit.legs++
        transit.km += num(it.ride.distance) ?? num(it.ride.gpxStats?.distanceKm) ?? 0
        transit.minutes += num(it.ride.duration) ?? num(it.ride.gpxStats?.durationMin) ?? 0
      } else if (it.kind === 'car') {
        transit.legs++
        transit.km += num(it.car.distance) ?? num(it.car.gpxStats?.distanceKm) ?? 0
        transit.minutes += num(it.car.gpxStats?.durationMin) ?? 0
      }
    }

    const dayPhotos = photos.filter(p => datePart(p.date) === date).sort(byTakenTime)
    return {
      transit,
      date,
      index: start ? daysBetween(start, date) + 1 : dates.indexOf(date) + 1,
      inRange: (!start || date >= start) && (!end || date <= end),
      items: dayItems,
      photos: dayPhotos,
      loose: dayPhotos.filter(p => !pinned.has(p.id)),
      weather: weatherByDate.get(date),
      cities,
      night: night ? { stay: night.stay, nightNo: night.n + 1 } : undefined,
      cost: { total: Object.values(byCategory).reduce((s, v) => s + v, 0), byCategory, stayShare },
      hasUnconverted,
    }
  })

  // undated photos still belong to the travel — park them on no day
  // (the gallery tab shows them); journey only shows dated material.

  // ── route ribbon ──
  const route: RouteStop[] = []
  const movers = items
    .filter((i): i is Extract<JourneyItem, { kind: 'flight' | 'transport' | 'car' }> => i.kind === 'flight' || i.kind === 'transport' || i.kind === 'car')
    .sort((a, b) => `${a.date}T${a.time ?? '12:00'}`.localeCompare(`${b.date}T${b.time ?? '12:00'}`))
  const modeOf = (m: (typeof movers)[number]) => (m.kind === 'flight' ? 'flight' : m.kind === 'car' ? 'car' : m.mode)
  const fromOf = (m: (typeof movers)[number]) => (m.kind === 'flight' ? cityOf(m.flight.from) : m.kind === 'car' ? m.car.from : m.ride.from)
  const toOf = (m: (typeof movers)[number]) => (m.kind === 'flight' ? cityOf(m.flight.to) : m.kind === 'car' ? m.car.to : m.ride.to)

  const legKm = (m: (typeof movers)[number]) =>
    m.kind === 'flight' ? num(m.flight.distance) ?? 0
      : m.kind === 'car' ? num(m.car.distance) ?? num(m.car.gpxStats?.distanceKm) ?? 0
        : num(m.ride.distance) ?? num(m.ride.gpxStats?.distanceKm) ?? 0
  /** Departure and arrival of a movement as local wall times. A missing arrival is estimated from the distance. */
  const legTimes = (m: (typeof movers)[number]) => {
    const from = `${m.date}T${m.time ?? '12:00'}`
    const arrival = m.kind === 'flight' ? m.flight.arrivalTime : m.kind === 'car' ? m.car.arrivalTime : m.ride.arrivalTime
    const endDate = datePart(arrival)
    if (m.endTime) return { viaFrom: from, viaTo: `${endDate && isDate(endDate) ? endDate : m.date}T${m.endTime}` }
    const km = legKm(m)
    const hours = km ? (m.kind === 'flight' ? 1 + km / 750 : km / 70) : 2
    const at = new Date(`${from}:00Z`)
    at.setUTCMinutes(at.getUTCMinutes() + Math.round(hours * 60))
    return { viaFrom: from, viaTo: at.toISOString().slice(0, 16) }
  }
  const withTime = (value: string | undefined, date: string, clock: string) =>
    value && /T\d\d:\d\d/.test(value) ? value.slice(0, 16) : `${date}T${clock}`
  /** Longest movement of a group; flights win ties (no distance recorded). */
  const mainLeg = (group: typeof movers) => {
    if (!group.length) return undefined
    return [...group].sort((a, b) => (legKm(b) - legKm(a)) || ((b.kind === 'flight' ? 1 : 0) - (a.kind === 'flight' ? 1 : 0)))[0]
  }

  if (stays.length) {
    const firstStay = stays[0]
    const inbound = movers.filter(m => m.date <= firstStay.checkInDate)
    if (inbound.length) {
      const origin = fromOf(inbound[0])
      if (origin && origin !== firstStay.acc.city) route.push({ city: origin, nights: 0, date: inbound[0].date, kind: 'origin' })
    }
    let lastDep = '0000'
    const stamp = (m: (typeof movers)[number]) => `${m.date}T${m.time ?? '12:00'}`
    const place = (v?: string) => (v ?? '').toLocaleLowerCase('pl-PL').trim()
    const mins = (v: string) => Date.parse(`${v}:00Z`) / 60000
    /** Landing in a city we are staying in at that moment ends a journey; it is never a transfer. */
    const staying = (city: string, when: string) => stays.some(st =>
      place(st.acc.city) === place(city) && withTime(st.checkIn, st.checkInDate, '15:00') <= when
      && (!st.checkOutDate || when <= withTime(st.checkOut, st.checkOutDate, '10:00')))
    /** `b` continues `a`: it leaves where `a` landed, within half a day (wall clocks, so a few hours of slack). */
    const continues = (a: (typeof movers)[number], b: (typeof movers)[number]) => {
      const sameAirport = a.kind === 'flight' && b.kind === 'flight' && !!a.flight.to?.airport && a.flight.to.airport === b.flight.from?.airport
      const samePlace = !!place(toOf(a)) && place(toOf(a)) === place(fromOf(b))
      if (!sameAirport && !samePlace) return false
      const landed = legTimes(a).viaTo
      if (staying(toOf(a), landed)) return false
      const gap = (mins(stamp(b)) - mins(landed)) / 60
      return gap > -3 && gap < 12
    }
    /** The connection `leg` belongs to: the movements it continues and the ones that continue it, none before `after`. */
    const chainOf = (leg: (typeof movers)[number], after: string) => {
      const chain = [leg]
      for (;;) {
        const head = chain[0]
        const prev = movers.filter(m => !chain.includes(m) && stamp(m) > after && stamp(m) < stamp(head) && continues(m, head)).pop()
        if (!prev) break
        chain.unshift(prev)
      }
      for (;;) {
        const tail = chain[chain.length - 1]
        const next = movers.find(m => !chain.includes(m) && stamp(m) > stamp(tail) && continues(tail, m))
        if (!next) return chain
        chain.push(next)
      }
    }
    const shortStop = (m: (typeof movers)[number]) => {
      const code = m.kind === 'flight' ? (m.flight.to?.airport ?? '').trim() : ''
      return /^[A-Z]{3,4}$/.test(code) ? code : toOf(m) || code
    }
    /** Route fields of a hop made of `chain`: the main leg names the mode, times run from the first to the last leg. */
    const hopFields = (chain: (typeof movers)[number][]) => {
      const main = mainLeg(chain)!
      const legs: RouteLeg[] = chain.map(m => ({
        via: modeOf(m), km: legKm(m) || undefined, from: legTimes(m).viaFrom, to: legTimes(m).viaTo,
        fromPlace: fromOf(m), toPlace: toOf(m), stop: shortStop(m),
      }))
      const total = legs.reduce((s, l) => s + (l.km ?? 0), 0)
      return { via: modeOf(main), viaKm: total || undefined, viaFrom: legs[0].from, viaTo: legs[legs.length - 1].to, legs }
    }
    stays.forEach(stay => {
      const last = route[route.length - 1]
      if (last && last.kind === 'stay' && last.city === stay.acc.city) {
        last.nights += stay.nights
        last.until = stay.checkOutDate || last.until
        if (stay.checkOutDate) last.leave = withTime(stay.checkOut, stay.checkOutDate, '10:00')
        return
      }
      // The hop that brings us here: after the previous hop left and before this stay's check-out
      // (a plane may land after the nominal check-in). A movement into this city wins over day trips.
      const leave = stay.checkOutDate ? withTime(stay.checkOut, stay.checkOutDate, '10:00') : '9999'
      const win = movers.filter(m => stamp(m) > lastDep && stamp(m) < leave)
      const into = win.filter(m => place(toOf(m)) === place(stay.acc.city))
      const leg = mainLeg(into.length ? into : win)
      const chain = leg ? (into.length ? chainOf(leg, lastDep) : [leg]) : []
      const hop = chain.length ? hopFields(chain) : {}
      if (chain.length) lastDep = stamp(chain[chain.length - 1])
      route.push({
        city: stay.acc.city || stay.acc.name, country: stay.acc.country, nights: stay.nights, date: stay.checkInDate, until: stay.checkOutDate || undefined,
        ...hop,
        arrive: withTime(stay.checkIn, stay.checkInDate, '15:00'),
        leave: stay.checkOutDate ? withTime(stay.checkOut, stay.checkOutDate, '10:00') : undefined,
        kind: 'stay',
      })
    })
    const lastStay = stays[stays.length - 1]
    const outbound = movers.filter(m => m.date >= (lastStay.checkOutDate || lastStay.checkInDate) && `${m.date}T${m.time ?? '12:00'}` > lastDep)
    if (outbound.length) {
      const final = outbound[outbound.length - 1]
      const dest = toOf(final)
      if (dest && dest !== route[route.length - 1]?.city) {
        route.push({ city: dest, nights: 0, date: final.date, ...hopFields(chainOf(mainLeg(outbound)!, lastDep)), kind: 'end' })
      }
    }
  } else if (movers.length) {
    route.push({ city: fromOf(movers[0]), nights: 0, date: movers[0].date, kind: 'origin' })
    for (const m of movers) route.push({ city: toOf(m), nights: 0, date: m.date, via: modeOf(m), kind: 'stay' })
  } else {
    for (const vc of travel.visitedCities ?? []) {
      route.push({ city: vc.city, country: vc.country, nights: Math.max(0, (vc.dates?.length ?? 1) - 1), date: datePart(vc.dates?.[0]), kind: 'stay' })
    }
  }

  // ── totals ──
  const byCategory = emptyByCategory()
  for (const d of days) for (const c of COST_CATEGORIES) byCategory[c.id] += d.cost.byCategory[c.id]
  // a stay whose nights fall outside the day range still counts once
  const costPln = Object.values(byCategory).reduce((s, v) => s + v, 0)
  const maxDay = days.reduce((m, d) => (d.cost.total > m.cost ? { cost: d.cost.total, date: d.date } : m), { cost: 0, date: '' })
  const distanceKm =
    flights.reduce((s, f) => s + (num(f.distance) ?? 0), 0) +
    other.reduce((s, tr) => s + (num(tr.distance) ?? num(tr.gpxStats?.distanceKm) ?? 0), 0) +
    carTrips.reduce((s, c) => s + (num(c.distance) ?? 0), 0)

  const legs = [
    ...flights.map(f => ({ km: num(f.distance) ?? 0, mode: 'flight', label: `${cityOf(f.from)} → ${cityOf(f.to)}` })),
    ...other.map(tr => ({ km: num(tr.distance) ?? num(tr.gpxStats?.distanceKm) ?? 0, mode: normalizeTransportType(tr.type), label: `${tr.from} → ${tr.to}` })),
    ...carTrips.map(c => ({ km: num(c.distance) ?? num(c.gpxStats?.distanceKm) ?? 0, mode: 'car', label: `${c.from} → ${c.to}` })),
  ].sort((a, b) => b.km - a.km)

  return {
    days,
    stays,
    route,
    totals: {
      longestLeg: legs[0]?.km ? legs[0] : undefined,
      transitMinutes: days.reduce((s, d) => s + d.transit.minutes, 0),
      costPln,
      byCategory,
      distanceKm,
      nights: stays.reduce((s, x) => s + x.nights, 0),
      flights: flights.length,
      rides: other.length + carTrips.length,
      activities: expenseItems.filter(e => e.kind !== 'purchase').length,
      purchases: expenseItems.filter(e => e.kind === 'purchase').length,
      photos: photos.length,
      maxDayCost: maxDay.cost,
      busiestDay: maxDay.date || undefined,
    },
  }
}
