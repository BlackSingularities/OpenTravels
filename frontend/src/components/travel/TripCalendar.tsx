import VideoMark from '../ui/VideoMark'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTopBarSlot } from '../../hooks/useTopBarSlot'
import { useChartPalette } from '../../config/chartTheme'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { weatherApi } from '../../api/index'
import { planViewApi } from '../../api/planView'
import WeatherIcon from '../icons/WeatherIcon'
import AppIcon from '../icons/AppIcon'
import { queryKeys } from '../../config/queryKeys'
import { imgUrl } from '../../utils/imageUrl'
import type { Travel, Photo, Flight, CarTrip, OtherTransport, TimelineEvent } from '../../types'
import type { PlanViewResponse, PvItem } from '../../features/plan-view/types'
import { getFlagEmoji } from '../../utils/countryFlags'
import { getActivityIcon } from '../../utils/activityIcons'
import { getTransportIcon } from '../../utils/transportIcons'
import { effectiveCheckIn, effectiveCheckOut } from '../../utils/accommodation'
import { formatCurrency } from '../../utils/formatters'
import { useUIStore } from '../../stores/uiStore'
import { Camera } from '../icons/symbols'
import QueuedImage from '../ui/QueuedImage'
import { t } from '../../i18n'
import { MAIN } from '../../config/currency'

/**
 * The strip of day windows shown at the top of every travel tab and of /journey.
 * The window is always the same (fixed width, weekday, date, weather, flags,
 * city); what it holds depends on the tab, and so does the mark under each day
 * of the compact bar it folds into once scrolled away (weather, the day's cost,
 * its first ride, its photo count):
 *   all       — transports, activities, purchases, photos (Przegląd, Oś czasu, Podsumowanie)
 *   plan      — only the items of the generated plan, plus the weather when it is known
 *   transport — only transports
 *   expenses  — only costs, with the day's total
 *   photos    — only photos
 */
export type DayWindowMode = 'all' | 'plan' | 'transport' | 'expenses' | 'photos'

const TRANSPORT_COLOR_CLASS: Record<string, string> = {
  flight: 'transport-flight', car: 'transport-car', train: 'transport-train',
  bus: 'transport-bus', ferry: 'transport-ferry', tram: 'transport-tram',
  cable_car: 'transport-cable', taxi: 'transport-taxi',
  metro: 'transport-train', walk: 'transport-walk',
}

// Times/dates are stored as naive local wall-clock strings (local airport time,
// activity time, purchase time, …). Read them by slicing the string — NEVER via
// `new Date(...)` + UTC (toISOString / timeZone:'UTC'), which shifts the value by
// the viewer's timezone offset and can even push an event onto the wrong day.
function datePart(value?: string): string {
  return String(value ?? '').split('T')[0]
}
function timePart(value?: string): string {
  if (!value) return ''
  const s = String(value)
  if (/^\d{2}:\d{2}/.test(s)) return s.slice(0, 5)
  if (s.includes('T')) return s.split('T')[1]?.slice(0, 5) ?? ''
  return ''
}
// Minutes-since-midnight for intra-day ordering, independent of timezone.
function sortMinutes(timeLabel: string): number {
  if (!/^\d{2}:\d{2}/.test(timeLabel)) return -1
  return parseInt(timeLabel.slice(0, 2), 10) * 60 + parseInt(timeLabel.slice(3, 5), 10)
}
// Next calendar day for a YYYY-MM-DD string, using a UTC anchor so date maths
// never drifts by the viewer's timezone.
function addOneDay(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().split('T')[0]
}

interface DayItem {
  id?: string
  type: 'transport' | 'activity' | 'purchase' | 'cost' | 'plan'
  icon: string
  colorClass?: string
  from?: string
  to?: string
  name?: string
  photos?: Photo[]
  time: number
  timeLabel: string
  transportType?: string
  category?: string
  amount?: string
  value?: number
  done?: boolean
}

interface WeatherDay {
  date: string
  tempMax: number | null
  tempMin: number | null
  icon: string
  description: string
  city?: string
}

interface ExpenseRow {
  id?: string
  date?: string
  name?: string
  category?: string
  amountPln?: number
  _source?: string
}

interface Props {
  travel: Travel
  travelId: string
  photos?: Photo[]
  mode?: DayWindowMode
  /** clicking a window — e.g. scroll the tab to that day, or filter it to that day */
  onPick?: (date: string) => void
  /** the day the tab is filtered to (window drawn as selected) */
  selected?: string | null
  /** clicking an entry or a photo inside a window: go to that record in the tab */
  onItem?: (id: string, date: string) => void
  /** pin a compact day bar at the top once the windows scroll away (default on) */
  pinned?: boolean
  /** the bar shows only while this element (the trip's part of a longer page) is on screen */
  scope?: React.RefObject<HTMLElement | null>
}

const byTime = (a: DayItem, b: DayItem) => {
  // time is minutes-since-midnight; -1 means "no time given" → sort last
  const na = a.time < 0, nb = b.time < 0
  if (na && !nb) return 1
  if (!na && nb) return -1
  if (a.time === b.time) {
    if (a.type === 'transport' && b.type !== 'transport') return -1
    if (a.type !== 'transport' && b.type === 'transport') return 1
  }
  return a.time - b.time
}

/** Minutes after midnight but before 4:00 count as the end of the previous evening. */
const lateShift = (timer: number) => (timer >= 0 && timer < 240 ? timer + 1440 : timer)

const PLAN_KIND_ICON: Record<string, string> = { stay: 'bed', sight: 'attraction', activity: 'attraction', free: 'sun', note: 'file' }

function planItem(it: PvItem): DayItem | null {
  if (it.kind === 'note' || it.status === 'skipped') return null
  const timeLabel = it.time ?? ''
  const moving = it.kind === 'transport' || it.kind === 'flight'
  const mode = it.kind === 'flight' ? 'flight' : it.mode
  return {
    type: moving ? 'transport' : 'plan',
    icon: moving ? (mode ?? 'other') : (PLAN_KIND_ICON[it.kind] ?? 'pin'),
    colorClass: moving ? (TRANSPORT_COLOR_CLASS[mode ?? ''] ?? 'transport-other') : undefined,
    name: it.title,
    time: sortMinutes(timeLabel),
    timeLabel,
    done: it.status === 'done',
  }
}

const COST_ICON: Record<string, string> = { transport: 'route', zakwaterowanie: 'bed' }
function useTripDays(start?: string, end?: string): string[] {
  return useMemo(() => {
    const out: string[] = []
    if (start && end) for (let cur = start.slice(0, 10), guard = 0; cur <= end.slice(0, 10) && guard < 400; cur = addOneDay(cur), guard++) out.push(cur)
    return out
  }, [start, end])
}

const kShort = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(v)))

const WD_SHORT = [t('nd'), t('pn'), t('wt'), t('śr'), t('cz'), t('pt'), t('sb')]

const dayEl = (date: string) => document.getElementById(`day-${date}`) ?? document.getElementById(`tpv-day-${date}`)

/** True once the full strip has scrolled away under the top bar. */
function useScrolledPast(ref: React.RefObject<HTMLElement | null>) {
  const [past, setPast] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setPast(!e.isIntersecting && e.boundingClientRect.top < 0), { rootMargin: '-64px 0px 0px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])
  return past
}

/** False once the element has scrolled out of view (no element: always true). */
function useOnScreen(ref?: React.RefObject<HTMLElement | null>) {
  const [on, setOn] = useState(true)
  useEffect(() => {
    const el = ref?.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { rootMargin: '-64px 0px 0px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])
  return on
}

/** The day whose section is under the top of the page (tabs laid out day by day). */
function useDayInView(dates: string[], enabled: boolean) {
  const [active, setActive] = useState<string | null>(null)
  useEffect(() => {
    if (!enabled) return
    const root = document.querySelector('.main-content') ?? window
    let frame = 0
    const measure = () => {
      frame = 0
      let hit: string | null = null
      for (const d of dates) {
        const el = dayEl(d)
        if (!el) continue
        if (el.getBoundingClientRect().top <= 150) hit = d
        else break
      }
      setActive(hit)
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(measure) }
    root.addEventListener('scroll', onScroll, { passive: true })
    measure()
    return () => { root.removeEventListener('scroll', onScroll); if (frame) cancelAnimationFrame(frame) }
  }, [dates, enabled])
  return active
}

export default function TripCalendar({ travel, travelId, photos: photosProp, mode = 'all', onPick, selected, onItem, pinned = true, scope }: Props) {
  const openLightbox = useUIStore(s => s.openLightbox)
  const outerRef = useRef<HTMLDivElement>(null)
  const inScope = useOnScreen(scope)
  const scrolledPast = useScrolledPast(outerRef) && inScope
  const topSlot = useTopBarSlot()
  const palette = useChartPalette()
  const wants = {
    // the plan shows the real transports and stays next to its own points (never photos or costs)
    transport: mode === 'all' || mode === 'transport' || mode === 'plan',
    activities: mode === 'all',
    photos: mode === 'all' || mode === 'photos',
  }

  const { data: transport } = useQuery({
    queryKey: queryKeys.travels.transport(travelId),
    queryFn: () => travelsApi.transport(travelId),
    enabled: !!travelId && wants.transport,
  })

  const { data: weatherData = [] } = useQuery<WeatherDay[]>({
    queryKey: queryKeys.weather.travel(travelId),
    queryFn: () => weatherApi.travel(travelId),
    enabled: !!travelId,
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 30,
    retry: 2,
  })

  // Unified feed (activities + purchases), built server-side from the "expenses" table.
  const { data: timelineData = [] } = useQuery<TimelineEvent[]>({
    queryKey: queryKeys.travels.timeline(travelId),
    queryFn: () => travelsApi.timeline(travelId),
    enabled: !!travelId && wants.activities,
  })

  const { data: fetchedPhotos = [] } = useQuery<Photo[]>({
    queryKey: queryKeys.travels.photos(travelId),
    queryFn: () => travelsApi.photos(travelId),
    enabled: !!travelId && wants.photos && !photosProp,
  })
  const photos = photosProp ?? fetchedPhotos

  const { data: expenses = [] } = useQuery<ExpenseRow[]>({
    queryKey: queryKeys.travels.expenses(travelId),
    queryFn: () => travelsApi.expenses(travelId),
    enabled: !!travelId && mode === 'expenses',
  })

  const { data: planData } = useQuery<PlanViewResponse>({
    queryKey: queryKeys.travels.planView(travelId),
    queryFn: () => planViewApi.get(travelId),
    enabled: !!travelId && mode === 'plan',
  })

  // Day list as YYYY-MM-DD strings (string arithmetic, no timezone drift).
  const days = useTripDays(travel.startDate, travel.endDate)
  const activeDay = useDayInView(days, !!onPick && pinned && scrolledPast)

  if (!travel.startDate || !travel.endDate) return null

  const weatherByDate: Record<string, WeatherDay> = {}
  for (const w of weatherData) weatherByDate[w.date] = w

  const push = (map: Record<string, DayItem[]>, date: string, item: DayItem) => { (map[date] ??= []).push(item) }
  const itemsByDate: Record<string, DayItem[]> = {}

  // ── activities + purchases ──
  const assignedPhotoIds = new Set<string>()
  if (wants.activities) {
    for (const item of timelineData) {
      if (item.type !== 'activity' && item.type !== 'purchase') continue
      const dateKey = datePart(item.date)
      if (!dateKey) continue
      const timeLabel = timePart(item.time) || timePart(item.date)
      const isActivity = item.type === 'activity'
      const actPhotos = isActivity && item.photos?.length ? photos.filter(p => item.photos!.includes(p.id)) : []
      actPhotos.forEach(p => assignedPhotoIds.add(p.id))
      push(itemsByDate, dateKey, {
        id: item.id,
        type: isActivity ? 'activity' : 'purchase',
        icon: '',
        name: isActivity ? (item.name ?? item.description ?? item.location ?? '') : (item.name ?? ''),
        photos: actPhotos,
        time: sortMinutes(timeLabel),
        timeLabel,
        category: isActivity ? item.category : (item.category === 'jedzenie' ? 'jedzenie' : 'zakupy'),
      })
    }
  }

  // ── transport ──
  if (wants.transport && transport) {
    for (const f of (transport.flights ?? []) as Flight[]) {
      const dateKey = datePart(f.departureTime)
      if (!dateKey) continue
      const timeLabel = timePart(f.departureTime)
      push(itemsByDate, dateKey, {
        id: f.id, type: 'transport', icon: 'flight', colorClass: TRANSPORT_COLOR_CLASS.flight,
        from: f.from?.city ?? String(f.from), to: f.to?.city ?? String(f.to),
        time: sortMinutes(timeLabel), timeLabel, transportType: 'flight',
      })
    }
    for (const c of (transport.carTrips ?? []) as CarTrip[]) {
      const dateKey = datePart(c.date)
      if (!dateKey) continue
      const timeLabel = timePart(c.departureTime)
      push(itemsByDate, dateKey, {
        id: c.id, type: 'transport', icon: 'car', colorClass: TRANSPORT_COLOR_CLASS.car,
        from: c.from, to: c.to, time: sortMinutes(timeLabel), timeLabel, transportType: 'car',
      })
    }
    for (const ride of (transport.other ?? []) as OtherTransport[]) {
      const dateField = ride.departureTime ?? (ride as any).date
      const dateKey = datePart(dateField)
      if (!dateKey) continue
      const timeLabel = timePart(dateField)
      push(itemsByDate, dateKey, {
        id: ride.id, type: 'transport', icon: ride.type ?? 'other',
        colorClass: TRANSPORT_COLOR_CLASS[ride.type] ?? 'transport-other',
        from: ride.from, to: ride.to, time: sortMinutes(timeLabel), timeLabel, transportType: ride.type,
      })
    }
  }

  // ── costs ──
  const costByDate: Record<string, number> = {}
  if (mode === 'expenses') {
    for (const e of expenses) {
      const dateKey = datePart(e.date)
      if (!dateKey) continue
      const amount = e.amountPln ?? 0
      costByDate[dateKey] = (costByDate[dateKey] ?? 0) + amount
      push(itemsByDate, dateKey, {
        id: e.id, type: 'cost', icon: COST_ICON[e.category ?? ''] ?? '', category: e.category,
        name: e.name ?? '', amount: formatCurrency(amount, MAIN), value: amount, time: -1, timeLabel: '',
      })
    }
    for (const list of Object.values(itemsByDate)) list.sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
  }

  // ── plan ──
  if (mode === 'plan') {
    const planDays = planData?.view?.modules?.days ?? []
    // records the plan already shows as its own points are not repeated
    const linked = new Set(planDays.flatMap(d => d.items.flatMap(it => [it.source?.id, it.recordRef?.id])).filter(Boolean) as string[])
    for (const list of Object.values(itemsByDate)) {
      for (let i = list.length - 1; i >= 0; i--) if (list[i].id && linked.has(list[i].id!)) list.splice(i, 1)
    }
    for (const acc of travel.accommodation ?? []) {
      const accId = (acc as { id?: string }).id
      if (accId && linked.has(accId)) continue
      const ci = effectiveCheckIn(acc), co = effectiveCheckOut(acc)
      if (datePart(ci)) push(itemsByDate, datePart(ci), { type: 'plan', icon: 'bed', name: t('Zameldowanie: {name}', { name: acc.name ?? '' }), time: sortMinutes(timePart(ci)), timeLabel: timePart(ci) })
      if (datePart(co)) push(itemsByDate, datePart(co), { type: 'plan', icon: 'bed', name: t('Wymeldowanie: {name}', { name: acc.name ?? '' }), time: sortMinutes(timePart(co)), timeLabel: timePart(co) })
    }
    for (const day of planDays) {
      for (const it of day.items) {
        const di = planItem(it)
        if (di) push(itemsByDate, day.date, di)
      }
    }
  }

  // ── photos not attached to an activity ──
  const photosByDate: Record<string, Photo[]> = {}
  if (wants.photos) {
    for (const p of photos) {
      const dateKey = datePart(p.date)
      if (!dateKey || assignedPhotoIds.has(p.id)) continue
      ;(photosByDate[dateKey] ??= []).push(p)
    }
  }

  // ── accommodation by date ──
  const accByDate: Record<string, { city: string; country?: string }[]> = {}
  for (const acc of (travel.accommodation ?? [])) {
    const ciDate = datePart(effectiveCheckIn(acc))
    const coDate = datePart(effectiveCheckOut(acc))
    if (!ciDate || !coDate || coDate < ciDate) continue
    for (let cur = ciDate, guard = 0; cur <= coDate && guard < 400; cur = addOneDay(cur), guard++) {
      ;(accByDate[cur] ??= []).push({ city: acc.city ?? '', country: acc.country })
    }
  }

  // ── visited cities + countries by date (canonical visitedCities, legacy fallback) ──
  const visitedByDate: Record<string, string[]> = {}
  const countryByDate: Record<string, string[]> = {}
  const cityList = travel.visitedCities
    ?? (travel.odwiedzone_miasta ?? []).map(m => ({ country: m.kraj, city: m.miasto, dates: m.daty }))
  for (const vm of cityList) {
    for (const date of (vm.dates ?? [])) {
      ;(visitedByDate[date] ??= []).push(vm.city)
      if (vm.country) {
        const list = (countryByDate[date] ??= [])
        if (!list.includes(vm.country)) list.push(vm.country)
      }
    }
  }

  const dayNames = [t('niedziela'), t('poniedziałek'), t('wtorek'), t('środa'), t('czwartek'), t('piątek'), t('sobota')]
  const monthNames = [t('stycznia'), t('lutego'), t('marca'), t('kwietnia'), t('maja'), t('czerwca'),
    t('lipca'), t('sierpnia'), t('września'), t('października'), t('listopada'), t('grudnia')]
  const allPhotoIds = photos.map(p => p.id)
  const photoCap = mode === 'photos' ? 12 : 4
  const emptyText: Record<DayWindowMode, string> = {
    all: '', plan: t('Nic nie zaplanowano'), transport: t('Bez przejazdów'), expenses: t('Bez wydatków'), photos: t('Bez zdjęć'),
  }

  // compact bar pinned to the top once the windows scroll away: day numbers, cities, a dot where something happens
  const cityOf = (d: string) => [...new Set((accByDate[d] ?? []).map(a => a.city).filter(Boolean))].pop() ?? ''
  // runs of days in one city: the name sits centred over its run, the run is underlined in the city colour
  const runs: { city: string; days: string[] }[] = []
  for (const d of days) {
    const city = cityOf(d)
    const last = runs[runs.length - 1]
    if (last && last.city === city) last.days.push(d)
    else runs.push({ city, days: [d] })
  }
  const cityColor = new Map<string, string>()
  for (const r of runs) if (r.city && !cityColor.has(r.city)) cityColor.set(r.city, palette.seriesAt(cityColor.size))
  // what the compact bar says under each day, by tab
  const miniMark = (d: string): React.ReactNode => {
    if (mode === 'expenses') return costByDate[d] ? <span className="num">{kShort(costByDate[d])}</span> : null
    if (mode === 'photos') {
      const n = photos.filter(p => datePart(p.date) === d).length
      return n ? <><Camera size={10} /><span className="num">{n}</span></> : null
    }
    if (mode === 'transport') {
      const ride = (itemsByDate[d] ?? []).filter(i => i.type === 'transport').sort(byTime)[0]
      if (!ride) return null
      const Icon = getTransportIcon(ride.icon)
      return <Icon size={12} />
    }
    const w = weatherByDate[d]
    return w ? <><WeatherIcon code={w.icon} size={13} />{w.tempMax != null && <span className="num">{Math.round(w.tempMax)}°</span>}</> : null
  }
  const miniNav = (
    <nav className={`tdw-mini${scrolledPast ? ' is-shown' : ''}${topSlot ? ' is-in-bar' : ''}`} aria-label={t('Dni podróży')} aria-hidden={!scrolledPast}>
      {runs.map((r, ri) => (
        <span key={`${r.days[0]}-${ri}`} className={`tdw-mini-run${r.city ? '' : ' is-transit'}`}
          style={r.city ? { '--c': cityColor.get(r.city) } as React.CSSProperties : undefined}>
          <span className="tdw-mini-city" title={r.city || undefined}>{r.city || '\u00a0'}</span>
          <span className="tdw-mini-days">
            {r.days.map(d => {
              const busy = (itemsByDate[d]?.length ?? 0) + (photosByDate[d]?.length ?? 0) > 0
              const [y, m, dd] = d.split('-').map(Number)
              const mark = miniMark(d)
              return (
                <button key={d} type="button" tabIndex={scrolledPast ? 0 : -1}
                  className={`tdw-mini-day${d === activeDay ? ' is-active' : ''}${busy ? ' is-busy' : ''}${selected === d ? ' is-selected' : ''}`}
                  onClick={() => onPick?.(d)} title={`${dayNames[new Date(y, m - 1, dd).getDay()]}, ${dd} ${monthNames[m - 1]}${r.city ? ` · ${r.city}` : ''}`}>
                  <span>{WD_SHORT[new Date(y, m - 1, dd).getDay()]}</span><b className="num">{dd}</b>
                  <em className="tdw-mini-mark" aria-hidden="true">{mark}</em><i aria-hidden="true" />
                </button>
              )
            })}
          </span>
        </span>
      ))}
    </nav>
  )
  // on wide screens the bar takes the place of the trip's figures in the app's top bar
  const mini = topSlot ? createPortal(miniNav, topSlot) : <div className="tdw-mini-wrap">{miniNav}</div>

  return (<>
    {onPick && pinned && mini}
    <div ref={outerRef} className={`info-section overview-full-width trip-calendar-outer is-${mode}`}>
      <div className="trip-calendar-scroll-container">
        <div className="trip-calendar-grid-enhanced">
          {days.map((dateKey) => {
            const [dy, dm, dd] = dateKey.split('-').map(Number)
            const dayName = dayNames[new Date(dy, dm - 1, dd).getDay()]
            const monthName = monthNames[dm - 1]

            const accs = accByDate[dateKey] ?? []
            const displayCities = [...new Set(accs.map(a => a.city).filter(Boolean))]
            const cityDisplay = displayCities.join('/')
            const additionalCities = (visitedByDate[dateKey] ?? []).filter(c => !displayCities.includes(c))

            const dayPhotos = mode === 'photos'
              ? photos.filter(p => datePart(p.date) === dateKey)
              : photosByDate[dateKey] ?? []
            const items = (itemsByDate[dateKey] ?? []).slice()
            // expenses go by amount; in the plan a walk home after midnight still closes the day
            if (mode === 'plan') items.sort((a, b) => byTime({ ...a, time: lateShift(a.time) }, { ...b, time: lateShift(b.time) }))
            else if (mode !== 'expenses') items.sort(byTime)
            const weather = weatherByDate[dateKey]
            const dayCost = costByDate[dateKey]

            const flagsForDay = [...new Set([
              ...(countryByDate[dateKey] ?? []),
              ...accs.map(a => a.country).filter((c): c is string => !!c),
            ])]
              .map(c => ({ country: c, emoji: getFlagEmoji(c) }))
              .filter(f => f.emoji !== '')
              .slice(0, 2)

            const hasContent = items.length > 0 || dayPhotos.length > 0
            const Tag = onPick ? 'button' : 'div'

            return (
              <Tag
                key={dateKey}
                {...(onPick ? { type: 'button' as const, onClick: () => onPick(dateKey) } : {})}
                className={[
                  'trip-calendar-day-enhanced',
                  onPick ? 'is-pickable' : '',
                  selected === dateKey ? 'is-selected' : '',
                  items.some(i => i.type === 'activity' || i.type === 'purchase') ? 'has-activity' : '',
                  accs.length > 0 ? 'has-accommodation' : '',
                  items.some(i => i.type === 'transport') ? 'has-transport' : '',
                ].filter(Boolean).join(' ')}
                title={`${dayName}, ${dd} ${monthName}`}
              >
                <div className="trip-calendar-day-header-enhanced">
                  <div className="trip-calendar-day-date-info">
                    <div className="trip-calendar-day-name">{dayName}</div>
                    <div className="trip-calendar-day-number">{dd}</div>
                    <div className="trip-calendar-day-month">{monthName}</div>
                  </div>

                  {(weather || flagsForDay.length > 0 || dayCost != null) && (
                    <div className="trip-calendar-day-meta-row">
                      {dayCost != null ? (
                        <div className="trip-calendar-day-total num">{formatCurrency(dayCost, MAIN)}</div>
                      ) : weather ? (
                        <div className="trip-calendar-day-weather">
                          <span className="weather-icon" title={`${weather.description} (${weather.tempMin}° – ${weather.tempMax}°)`}>
                            <WeatherIcon code={weather.icon} size={21} />
                          </span>
                          <span className="weather-temp">{weather.tempMax}° / {weather.tempMin}°</span>
                        </div>
                      ) : (
                        <div className="trip-calendar-day-weather-placeholder" />
                      )}
                      {flagsForDay.length > 0 && (
                        <div className="trip-calendar-day-flags">
                          {flagsForDay.map(f => (
                            <span key={f.country} className={`country-flag-small ${f.emoji}`} title={f.country}></span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {cityDisplay && <div className="trip-calendar-day-location"><span>{cityDisplay}</span></div>}
                  {additionalCities.length > 0 && <div className="trip-calendar-day-additional-cities">{additionalCities.join(', ')}</div>}
                </div>

                <div className="trip-calendar-day-content">
                  {!hasContent && emptyText[mode] && <p className="trip-calendar-day-empty">{emptyText[mode]}</p>}
                  {hasContent && (
                    <div className="trip-calendar-day-timeline">
                      {items.map((item, i) => {
                        const timeStr = item.timeLabel
                        if (item.type === 'transport') {
                          const TransportIcon = getTransportIcon(item.icon)
                          const label = item.name ?? `${item.from} → ${item.to}`
                          return (
                            <div key={i} className={`transport-badge ${item.colorClass ?? ''}${item.done ? ' is-done' : ''}${onItem && item.id ? ' is-link' : ''}`} title={label}
                              {...(onItem && item.id ? { onClick: (ev: React.MouseEvent) => { ev.stopPropagation(); onItem(item.id!, dateKey) } } : {})}>
                              {timeStr && <span className="timeline-time">{timeStr}</span>}
                              <span className="transport-icon-emoji"><TransportIcon size={14} /></span>
                              <span>{label}</span>
                              {item.done && <AppIcon name="check" size={12} className="calendar-done" title={t('Zrealizowano')} />}
                            </div>
                          )
                        }
                        if (item.type === 'cost' || item.type === 'plan') {
                          const Icon = item.icon ? null : getActivityIcon(item.category)
                          return (
                            <div key={i} className={`activity-item is-${item.type}${item.done ? ' is-done' : ''}${onItem && item.id ? ' is-link' : ''}`} title={item.name}
                              {...(onItem && item.id ? { onClick: (ev: React.MouseEvent) => { ev.stopPropagation(); onItem(item.id!, dateKey) } } : {})}>
                              {timeStr && <span className="timeline-time">{timeStr}</span>}
                              <span className="activity-icon-emoji">
                                {Icon ? <Icon size={14} /> : <AppIcon name={item.icon as never} size={14} />}
                              </span>
                              <span>{item.name}</span>
                              {item.done && <AppIcon name="check" size={12} className="calendar-done" title={t('Zrealizowano')} />}
                              {item.amount && <strong className="activity-item-amount num">{item.amount}</strong>}
                            </div>
                          )
                        }
                        const actPhotos = item.photos ?? []
                        const ActivityIcon = getActivityIcon(item.category)
                        return (
                          <div key={i} className="activity-item-container">
                            <div className={`activity-item${onItem && item.id ? ' is-link' : ''}`} title={item.name}
                              {...(onItem && item.id ? { onClick: (ev: React.MouseEvent) => { ev.stopPropagation(); onItem(item.id!, dateKey) } } : {})}>
                              {timeStr && <span className="timeline-time">{timeStr}</span>}
                              <span className="activity-icon-emoji"><ActivityIcon size={14} /></span>
                              <span>{item.name}</span>
                            </div>
                            {actPhotos.length > 0 && (
                              <div className="activity-item-photos">
                                {actPhotos.slice(0, actPhotos.length > 6 ? 5 : 6).map(p => (
                                  <span key={p.id} className="video-thumb">
                                    <QueuedImage
                                      src={imgUrl(p.thumbnailPath ?? p.imagePath) ?? undefined}
                                      alt={p.description ?? p.location ?? ''}
                                      className="activity-photo-thumbnail"
                                      onClick={e => { e.stopPropagation(); openLightbox(p.id, allPhotoIds) }}
                                    />
                                    <VideoMark photo={p} compact />
                                  </span>
                                ))}
                                {actPhotos.length > 6 && (
                                  <div className="activity-photo-more"><span><Camera size={13} /></span><span>+{actPhotos.length - 5}</span></div>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}

                      {dayPhotos.length > 0 && (
                        <div className="trip-calendar-day-photos">
                          {dayPhotos.slice(0, dayPhotos.length > photoCap ? photoCap - 1 : photoCap).map(p => (
                            <span key={p.id} className="video-thumb">
                              <QueuedImage
                                src={imgUrl(p.thumbnailPath ?? p.imagePath) ?? undefined}
                                alt={p.description ?? p.location ?? ''}
                                className="calendar-photo-thumbnail"
                                onClick={e => { e.stopPropagation(); if (onItem) onItem(p.id, dateKey); else openLightbox(p.id, allPhotoIds) }}
                              />
                              <VideoMark photo={p} compact />
                            </span>
                          ))}
                          {dayPhotos.length > photoCap && (
                            <div className="calendar-photo-more"><span><Camera size={13} /></span><span>+{dayPhotos.length - photoCap + 1}</span></div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </Tag>
            )
          })}
        </div>
      </div>
    </div>
  </>)
}
