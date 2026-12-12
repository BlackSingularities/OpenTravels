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
import { Camera } from 'lucide-react'
import QueuedImage from '../ui/QueuedImage'

/**
 * The strip of day windows shown at the top of every travel tab. The window is
 * always the same (weekday, date, weather, flags, city); what it holds depends
 * on the tab:
 *   all       — transports, activities, purchases, photos (Przegląd, Dzień po dniu, Podsumowanie)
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
  /** clicking a window — e.g. scroll the tab to that day */
  onPick?: (date: string) => void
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

export default function TripCalendar({ travel, travelId, photos: photosProp, mode = 'all', onPick }: Props) {
  const openLightbox = useUIStore(s => s.openLightbox)
  const wants = {
    transport: mode === 'all' || mode === 'transport',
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

  if (!travel.startDate || !travel.endDate) return null

  // Day list as YYYY-MM-DD strings (string arithmetic, no timezone drift).
  const days: string[] = []
  for (let cur = travel.startDate, guard = 0; cur <= travel.endDate && guard < 400; cur = addOneDay(cur), guard++) {
    days.push(cur)
  }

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
        type: 'transport', icon: 'flight', colorClass: TRANSPORT_COLOR_CLASS.flight,
        from: f.from?.city ?? String(f.from), to: f.to?.city ?? String(f.to),
        time: sortMinutes(timeLabel), timeLabel, transportType: 'flight',
      })
    }
    for (const c of (transport.carTrips ?? []) as CarTrip[]) {
      const dateKey = datePart(c.date)
      if (!dateKey) continue
      const timeLabel = timePart(c.departureTime)
      push(itemsByDate, dateKey, {
        type: 'transport', icon: 'car', colorClass: TRANSPORT_COLOR_CLASS.car,
        from: c.from, to: c.to, time: sortMinutes(timeLabel), timeLabel, transportType: 'car',
      })
    }
    for (const t of (transport.other ?? []) as OtherTransport[]) {
      const dateField = t.departureTime ?? (t as any).date
      const dateKey = datePart(dateField)
      if (!dateKey) continue
      const timeLabel = timePart(dateField)
      push(itemsByDate, dateKey, {
        type: 'transport', icon: t.type ?? 'other',
        colorClass: TRANSPORT_COLOR_CLASS[t.type] ?? 'transport-other',
        from: t.from, to: t.to, time: sortMinutes(timeLabel), timeLabel, transportType: t.type,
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
        type: 'cost', icon: COST_ICON[e.category ?? ''] ?? '', category: e.category,
        name: e.name ?? '', amount: formatCurrency(amount, 'PLN'), value: amount, time: -1, timeLabel: '',
      })
    }
    for (const list of Object.values(itemsByDate)) list.sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
  }

  // ── plan ──
  if (mode === 'plan') {
    for (const day of planData?.view?.modules?.days ?? []) {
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

  const dayNames = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota']
  const monthNames = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca',
    'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia']
  const allPhotoIds = photos.map(p => p.id)
  const photoCap = mode === 'photos' ? 12 : 4
  const emptyText: Record<DayWindowMode, string> = {
    all: '', plan: 'Nic nie zaplanowano', transport: 'Bez przejazdów', expenses: 'Bez wydatków', photos: 'Bez zdjęć',
  }

  return (
    <div className={`info-section overview-full-width trip-calendar-outer is-${mode}`}>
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
            // expenses go by amount, plan items keep the plan's own order (a night walk after midnight closes the day)
            if (mode !== 'expenses' && mode !== 'plan') items.sort(byTime)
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
                        <div className="trip-calendar-day-total num">{formatCurrency(dayCost, 'PLN')}</div>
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
                            <div key={i} className={`transport-badge ${item.colorClass ?? ''}${item.done ? ' is-done' : ''}`} title={label}>
                              {timeStr && <span className="timeline-time">{timeStr}</span>}
                              <span className="transport-icon-emoji"><TransportIcon size={14} /></span>
                              <span>{label}</span>
                            </div>
                          )
                        }
                        if (item.type === 'cost' || item.type === 'plan') {
                          const Icon = item.icon ? null : getActivityIcon(item.category)
                          return (
                            <div key={i} className={`activity-item is-${item.type}${item.done ? ' is-done' : ''}`} title={item.name}>
                              {timeStr && <span className="timeline-time">{timeStr}</span>}
                              <span className="activity-icon-emoji">
                                {Icon ? <Icon size={14} /> : <AppIcon name={item.icon as never} size={14} />}
                              </span>
                              <span>{item.name}</span>
                              {item.amount && <strong className="activity-item-amount num">{item.amount}</strong>}
                            </div>
                          )
                        }
                        const actPhotos = item.photos ?? []
                        const ActivityIcon = getActivityIcon(item.category)
                        return (
                          <div key={i} className="activity-item-container">
                            <div className="activity-item" title={item.name}>
                              {timeStr && <span className="timeline-time">{timeStr}</span>}
                              <span className="activity-icon-emoji"><ActivityIcon size={14} /></span>
                              <span>{item.name}</span>
                            </div>
                            {actPhotos.length > 0 && (
                              <div className="activity-item-photos">
                                {actPhotos.slice(0, actPhotos.length > 6 ? 5 : 6).map(p => (
                                  <QueuedImage
                                    key={p.id}
                                    src={imgUrl(p.thumbnailPath ?? p.imagePath) ?? undefined}
                                    alt={p.description ?? p.location ?? ''}
                                    className="activity-photo-thumbnail"
                                    onClick={e => { e.stopPropagation(); openLightbox(p.id, allPhotoIds) }}
                                  />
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
                            <QueuedImage
                              key={p.id}
                              src={imgUrl(p.thumbnailPath ?? p.imagePath) ?? undefined}
                              alt={p.description ?? p.location ?? ''}
                              className="calendar-photo-thumbnail"
                              onClick={e => { e.stopPropagation(); openLightbox(p.id, allPhotoIds) }}
                            />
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
  )
}
