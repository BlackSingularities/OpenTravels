import type { PlanViewDoc, PvDay, PvFacts, PvItem, PvMode, PvPoint } from './types'
import { locale, t, tn } from '../../i18n'
import { MAIN } from '../../config/currency'

export const MODE_LABEL: Record<PvMode, string> = {
  walk: t('Pieszo'), train: t('Pociąg'), bus: t('Autobus'), ferry: t('Prom'), metro: t('Metro'), tram: t('Tramwaj'),
  taxi: t('Taksówka'), car: t('Samochód'), bike: t('Rower'), flight: t('Samolot'), other: t('Przejazd'),
}

/** One stroke language for the route strip and the map. */
export const MODE_STROKE: Record<PvMode, { color: string; dash?: string; weight: number }> = {
  walk: { color: 'var(--tpv-walk)', dash: '1 7', weight: 4 },
  train: { color: 'var(--tpv-rail)', weight: 4 },
  metro: { color: 'var(--tpv-rail)', dash: '2 5', weight: 4 },
  tram: { color: 'var(--tpv-rail)', dash: '5 4', weight: 3.5 },
  bus: { color: 'var(--tpv-road)', dash: '10 6', weight: 3.5 },
  taxi: { color: 'var(--tpv-road)', dash: '4 4', weight: 3 },
  car: { color: 'var(--tpv-road)', weight: 3.5 },
  bike: { color: 'var(--tpv-walk)', dash: '6 5', weight: 3 },
  ferry: { color: 'var(--tpv-sea)', dash: '14 8', weight: 3.5 },
  flight: { color: 'var(--tpv-air)', dash: '1 8', weight: 2.5 },
  other: { color: 'var(--ink-3)', dash: '6 6', weight: 2.5 },
}

export const itemMode = (it: PvItem): PvMode | undefined =>
  it.kind === 'flight' ? 'flight' : it.kind === 'transport' ? (it.mode ?? 'other') : undefined

export const isMove = (it: PvItem) => !!itemMode(it)

export function itemTotal(it: PvItem, people: number): number | undefined {
  if (it.priceTotal != null) return it.priceTotal
  if (it.price == null) return undefined
  return it.priceBasis === 'group' ? it.price : it.price * Math.max(1, people)
}

const CUR_SIGN: Record<string, string> = { EUR: '€', USD: '$', GBP: '£', PLN: 'zł', CAD: 'C$' }

export function money(n: number, currency = 'EUR') {
  const v = n.toLocaleString(locale, { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })
  const sign = CUR_SIGN[currency] ?? currency
  return sign === 'zł' || sign === currency ? `${v} ${sign}` : `${v} ${sign}`
}

export function minutes(m?: number) {
  if (m == null) return ''
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60), r = m % 60
  return r ? `${h} h ${r} min` : `${h} h`
}

export const km = (v?: number) => v == null ? '' : v < 10 ? `${v.toLocaleString(locale, { maximumFractionDigits: 1 })} km` : `${Math.round(v)} km`

const D = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`)
export const dayNum = (iso: string) => D(iso).getUTCDate()
export const weekday = (iso: string) => D(iso).toLocaleDateString(locale, { weekday: 'long', timeZone: 'UTC' })
export const weekdayShort = (iso: string) => D(iso).toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' }).replace('.', '')
export const monthName = (iso: string) => D(iso).toLocaleDateString(locale, { month: 'long', timeZone: 'UTC' })
export const longDate = (iso: string) => D(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
export const shortDate = (iso: string) => D(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })

export function located(p?: PvPoint): p is PvPoint & { lat: number; lon: number } {
  return !!p && p.lat != null && p.lon != null
}

/** Stops along the day: transport legs contribute from → to, everything else its place. */
export interface Stop { name: string; lat?: number; lon?: number; itemId: string; kind: PvItem['kind'] }
export interface Hop { mode: PvMode; duration?: number; itemId: string; walkOnSite?: boolean }

export function routeStrip(day: PvDay): { stops: Stop[]; hops: Hop[] } {
  const stops: Stop[] = []
  const hops: Hop[] = []
  const same = (a?: string, b?: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase()
  const push = (p: PvPoint | undefined, it: PvItem) => {
    if (!p?.name) return
    const last = stops[stops.length - 1]
    if (last && same(last.name, p.name)) return
    if (last) hops.push({ mode: 'other', itemId: it.id, walkOnSite: true })
    stops.push({ name: p.name, lat: p.lat, lon: p.lon, itemId: it.id, kind: it.kind })
  }
  for (const it of day.items) {
    if (it.status === 'skipped') continue
    const mode = itemMode(it)
    if (mode && (it.from || it.to)) {
      push(it.from, it)
      if (it.to?.name) {
        const last = stops[stops.length - 1]
        if (!last || !same(last.name, it.to.name)) {
          if (last) hops.push({ mode, duration: it.duration, itemId: it.id })
          stops.push({ name: it.to.name, lat: it.to.lat, lon: it.to.lon, itemId: it.id, kind: it.kind })
        }
      }
    } else if (it.kind !== 'note' && it.kind !== 'free') {
      push(it.place, it)
    }
  }
  return { stops, hops }
}

export interface Budget { currency: string; planned: number; open: number; done: number }

/** Plan costs per currency for the whole group; items already moved to data count as done. */
export function budget(view: PlanViewDoc, people: number): { rows: Budget[]; unknown: number } {
  const map = new Map<string, Budget>()
  let unknown = 0
  for (const day of view.modules.days ?? []) for (const it of day.items) {
    if (it.status === 'skipped' || it.source) continue
    const value = itemTotal(it, people)
    if (value == null) { if (isMove(it) && it.mode !== 'walk') unknown++; continue }
    const cur = it.currency || 'EUR'
    const row = map.get(cur) ?? { currency: cur, planned: 0, open: 0, done: 0 }
    row.planned += value
    if (it.status === 'done') row.done += value; else row.open += value
    map.set(cur, row)
  }
  return { rows: [...map.values()].sort((a, b) => b.planned - a.planned), unknown }
}

/** What is already paid for — the trip's real records. */
export function bookedCosts(facts: PvFacts) {
  const map = new Map<string, number>()
  const add = (p?: number, c?: string) => { if (p) map.set(c || MAIN, (map.get(c || MAIN) ?? 0) + p) }
  facts.flights.forEach(f => add(f.price, f.currency))
  facts.stays.forEach(s => add(s.price, s.currency))
  facts.transports.forEach(value => add(value.price, value.currency))
  facts.activities.forEach(a => add(a.price, a.currency))
  return [...map.entries()].map(([currency, total]) => ({ currency, total }))
}

export function progress(view: PlanViewDoc) {
  let done = 0, all = 0
  for (const d of view.modules.days ?? []) for (const it of d.items) {
    if (it.kind === 'note' || it.kind === 'free') continue
    all++
    if (it.status !== 'planned') done++
  }
  return { done, all }
}

export const ageLabel = (age?: number) => age == null ? '' : `${age} ${tn(age, 'rok', 'lata', 'lat')}`
