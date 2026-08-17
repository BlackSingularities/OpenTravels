import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { weatherApi } from '../../api/index'
import WeatherIcon from '../icons/WeatherIcon'
import { queryKeys } from '../../config/queryKeys'
import { imgUrl } from '../../utils/imageUrl'
import type { Travel, Photo, Flight, CarTrip, OtherTransport, TimelineEvent } from '../../types'
import { getFlagEmoji } from '../../utils/countryFlags'
import { getActivityIcon } from '../../utils/activityIcons'
import { getTransportIcon } from '../../utils/transportIcons'
import { effectiveCheckIn, effectiveCheckOut } from '../../utils/accommodation'
import { Camera } from 'lucide-react'

// ─── transport icon helper ────────────────────────────────────────────────────

const TRANSPORT_COLOR_CLASS: Record<string, string> = {
  flight: 'transport-flight', car: 'transport-car', train: 'transport-train',
  bus: 'transport-bus', ferry: 'transport-ferry', tram: 'transport-tram',
  cable_car: 'transport-cable', taxi: 'transport-taxi',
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

// ─── types ────────────────────────────────────────────────────────────────────

interface DayItem {
  type: 'transport' | 'activity' | 'purchase'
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
}

interface WeatherDay {
  date: string
  tempMax: number | null
  tempMin: number | null
  icon: string
  description: string
  city?: string
}

interface Props {
  travel: Travel
  photos: Photo[]
  travelId: string
}

// ─── component ────────────────────────────────────────────────────────────────

export default function TripCalendar({ travel, photos, travelId }: Props) {
  const { data: transport } = useQuery({
    queryKey: queryKeys.travels.transport(travelId),
    queryFn: () => travelsApi.transport(travelId),
    enabled: !!travelId,
  })

  const { data: weatherData = [] } = useQuery<WeatherDay[]>({
    queryKey: queryKeys.weather.travel(travelId),
    queryFn: () => weatherApi.travel(travelId),
    enabled: !!travelId,
    staleTime: 1000 * 60 * 5,  // 5 min — refetch if tab was closed and reopened
    gcTime: 1000 * 60 * 30,    // keep in memory 30 min
    retry: 2,
  })

  // Unified feed (activities + purchases + transport + accommodation, built
  // server-side from the "expenses" table) — the source of truth for both
  // activities and purchases, not the travel blob's frozen "timeline" backup.
  const { data: timelineData = [] } = useQuery<TimelineEvent[]>({
    queryKey: queryKeys.travels.timeline(travelId),
    queryFn: () => travelsApi.timeline(travelId),
    enabled: !!travelId,
  })
  const activityEntries = timelineData.filter(e => e.type === 'activity')
  const purchaseEntries = timelineData.filter(e => e.type === 'purchase')

  if (!travel.startDate || !travel.endDate) return null

  // Day list as YYYY-MM-DD strings via addOneDay (string arithmetic, no
  // `new Date(dateOnlyString)`) — see the timezone-drift note above. Building
  // this with Date objects (as before) showed the wrong day number for anyone
  // viewing from a timezone behind UTC (e.g. the US while traveling there).
  const days: string[] = []
  for (let cur = travel.startDate, guard = 0; cur <= travel.endDate && guard < 400; cur = addOneDay(cur), guard++) {
    days.push(cur)
  }

  // ── weather by date ──
  const weatherByDate: Record<string, WeatherDay> = {}
  for (const w of weatherData) {
    weatherByDate[w.date] = w
  }

  // ── activities by date ──
  const activitiesByDate: Record<string, DayItem[]> = {}
  for (const item of activityEntries) {
    const dateKey = datePart(item.date)
    if (!dateKey) continue
    if (!activitiesByDate[dateKey]) activitiesByDate[dateKey] = []

    const timeLabel = timePart(item.time) || timePart(item.date)
    activitiesByDate[dateKey].push({
      type: 'activity',
      icon: '',
      name: item.name ?? item.description ?? item.location ?? '',
      photos: [],
      time: sortMinutes(timeLabel),
      timeLabel,
      category: item.category,
    })
  }

  // ── purchases (Zakupy) by date — shown on the dashboard like restaurants ──
  const purchasesByDate: Record<string, DayItem[]> = {}
  for (const s of purchaseEntries) {
    const dateKey = datePart(s.date)
    if (!dateKey) continue
    if (!purchasesByDate[dateKey]) purchasesByDate[dateKey] = []

    const timeLabel = timePart(s.time) || timePart(s.date)
    const isFood = s.category === 'jedzenie'
    purchasesByDate[dateKey].push({
      type: 'purchase',
      icon: isFood ? '' : '',
      name: s.name ?? '',
      photos: [],
      time: sortMinutes(timeLabel),
      timeLabel,
      category: isFood ? 'jedzenie' : 'zakupy',
    })
  }

  // ── assign photos to activities ──
  const assignedPhotoIds = new Set<string>()
  for (const item of activityEntries) {
    if (!item.photos?.length) continue
    const dateKey = (item.date ?? '').split('T')[0]
    const activityName = item.name ?? item.description ?? item.location ?? ''
    const acts = activitiesByDate[dateKey] ?? []
    const act = acts.find(a => a.name === activityName)
    if (!act) continue
    act.photos = photos.filter(p => item.photos!.includes(p.id))
    act.photos.forEach(p => assignedPhotoIds.add(p.id))
  }

  // ── unassigned photos by date ──
  const photosByDate: Record<string, Photo[]> = {}
  for (const p of photos) {
    const dateKey = (p.date ?? '').split('T')[0]
    if (!dateKey || assignedPhotoIds.has(p.id)) continue
    if (!photosByDate[dateKey]) photosByDate[dateKey] = []
    photosByDate[dateKey].push(p)
  }

  // ── transport by date ──
  const transportByDate: Record<string, DayItem[]> = {}
  const addTransport = (dateKey: string, item: DayItem) => {
    if (!transportByDate[dateKey]) transportByDate[dateKey] = []
    transportByDate[dateKey].push(item)
  }

  if (transport?.flights) {
    for (const f of transport.flights as Flight[]) {
      const dateKey = datePart(f.departureTime)
      if (!dateKey) continue
      const timeLabel = timePart(f.departureTime)
      addTransport(dateKey, {
        type: 'transport', icon: 'flight',
        colorClass: TRANSPORT_COLOR_CLASS.flight,
        from: f.from?.city ?? String(f.from), to: f.to?.city ?? String(f.to),
        time: sortMinutes(timeLabel), timeLabel, transportType: 'flight',
      })
    }
  }

  if (transport?.carTrips) {
    for (const c of transport.carTrips as CarTrip[]) {
      const dateKey = datePart(c.date)
      if (!dateKey) continue
      const timeLabel = timePart(c.departureTime)
      addTransport(dateKey, {
        type: 'transport', icon: 'car', colorClass: TRANSPORT_COLOR_CLASS.car,
        from: c.from, to: c.to, time: sortMinutes(timeLabel), timeLabel, transportType: 'car',
      })
    }
  }

  if (transport?.other) {
    for (const t of transport.other as OtherTransport[]) {
      const dateField = t.departureTime ?? (t as any).date
      const dateKey = datePart(dateField)
      if (!dateKey) continue
      const timeLabel = timePart(dateField)
      addTransport(dateKey, {
        type: 'transport',
        icon: t.type ?? 'other',
        colorClass: TRANSPORT_COLOR_CLASS[t.type] ?? 'transport-other',
        from: t.from, to: t.to, time: sortMinutes(timeLabel), timeLabel, transportType: t.type,
      })
    }
  }

  // ── accommodation by date ──
  const accByDate: Record<string, { city: string; country?: string }[]> = {}
  for (const acc of (travel.accommodation ?? [])) {
    const ciDate = datePart(effectiveCheckIn(acc))
    const coDate = datePart(effectiveCheckOut(acc))
    if (!ciDate || !coDate || coDate < ciDate) continue
    // iterate calendar days by date string — no timezone drift
    for (let cur = ciDate, guard = 0; cur <= coDate && guard < 400; cur = addOneDay(cur), guard++) {
      if (!accByDate[cur]) accByDate[cur] = []
      accByDate[cur].push({ city: acc.city ?? '', country: acc.country })
    }
  }

  // ── visited cities + countries by date (canonical visitedCities, legacy fallback) ──
  const visitedByDate: Record<string, string[]> = {}
  const countryByDate: Record<string, string[]> = {}
  const cityList = travel.visitedCities
    ?? (travel.odwiedzone_miasta ?? []).map(m => ({ country: m.kraj, city: m.miasto, dates: m.daty }))
  for (const vm of cityList) {
    for (const date of (vm.dates ?? [])) {
      if (!visitedByDate[date]) visitedByDate[date] = []
      visitedByDate[date].push(vm.city)
      if (vm.country) {
        if (!countryByDate[date]) countryByDate[date] = []
        if (!countryByDate[date].includes(vm.country)) countryByDate[date].push(vm.country)
      }
    }
  }

  const dayNames = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota']
  const monthNames = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca',
    'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia']

  return (
    <div className="info-section overview-full-width trip-calendar-outer">
      <div className="trip-calendar-scroll-container">
        <div className="trip-calendar-grid-enhanced">
          {days.map((dateKey) => {
            const [dy, dm, dd] = dateKey.split('-').map(Number)
            // Safe local-time constructor (numeric y/m/d args, no string parsing
            // → no UTC round-trip) — only needed for day-of-week.
            const dayName = dayNames[new Date(dy, dm - 1, dd).getDay()]
            const dayNum = dd
            const monthName = monthNames[dm - 1]

            const accs = accByDate[dateKey] ?? []
            const displayCities = [...new Set(accs.map(a => a.city).filter(Boolean))]
            const cityDisplay = displayCities.join('/')

            const visited = visitedByDate[dateKey] ?? []
            const additionalCities = visited.filter(c => !displayCities.includes(c))

            const dayPhotos = photosByDate[dateKey] ?? []
            const activities = activitiesByDate[dateKey] ?? []
            const transportsToday = transportByDate[dateKey] ?? []
            const purchasesToday = purchasesByDate[dateKey] ?? []
            const weather = weatherByDate[dateKey]

            const timelineItems: DayItem[] = [
              ...activities,
              ...purchasesToday,
              ...transportsToday,
            ].sort((a, b) => {
              // time is minutes-since-midnight; -1 means "no time given" → sort last
              const na = a.time < 0, nb = b.time < 0
              if (na && !nb) return 1
              if (!na && nb) return -1
              if (a.time === b.time) {
                if (a.type === 'transport' && b.type !== 'transport') return -1
                if (a.type !== 'transport' && b.type === 'transport') return 1
              }
              return a.time - b.time
            })

            // Flags: from odwiedzone_miasta.kraj, fallback to accommodation.country
            const countriesForDay = countryByDate[dateKey] ?? []
            const accCountriesForDay = (accByDate[dateKey] ?? [])
              .map(a => a.country).filter((c): c is string => !!c)
            const allCountriesForDay = [...new Set([...countriesForDay, ...accCountriesForDay])]
            const flagsForDay = allCountriesForDay
              .map(c => ({ country: c, emoji: getFlagEmoji(c) }))
              .filter(f => f.emoji !== '')
              .slice(0, 2)

            return (
              <div
                key={dateKey}
                className={[
                  'trip-calendar-day-enhanced',
                  (activities.length > 0 || purchasesToday.length > 0) ? 'has-activity' : '',
                  accs.length > 0 ? 'has-accommodation' : '',
                  transportsToday.length > 0 ? 'has-transport' : '',
                ].filter(Boolean).join(' ')}
                title={`${dayName}, ${dayNum} ${monthName}`}
              >
                {/* Header */}
                <div className="trip-calendar-day-header-enhanced">
                  <div className="trip-calendar-day-date-info">
                    <div className="trip-calendar-day-name">{dayName}</div>
                    <div className="trip-calendar-day-number">{dayNum}</div>
                    <div className="trip-calendar-day-month">{monthName}</div>
                  </div>

                  {/* Weather + flags row */}
                  {(weather || flagsForDay.length > 0) && (
                    <div className="trip-calendar-day-meta-row">
                      {weather ? (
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

                  {cityDisplay && (
                    <div className="trip-calendar-day-location">
                      <span>{cityDisplay}</span>
                    </div>
                  )}

                  {additionalCities.length > 0 && (
                    <div className="trip-calendar-day-additional-cities">
                      {additionalCities.join(', ')}
                    </div>
                  )}
                </div>

                {/* Content */}
                <div className="trip-calendar-day-content">
                  {(timelineItems.length > 0 || dayPhotos.length > 0) && (
                    <div className="trip-calendar-day-timeline">
                      {timelineItems.map((item, i) => {
                        const timeStr = item.timeLabel

                        if (item.type === 'transport') {
                          const TransportIcon = getTransportIcon(item.icon)
                          return (
                            <div key={i} className={`transport-badge ${item.colorClass ?? ''}`} title={`${item.from} → ${item.to}`}>
                              {timeStr && <span className="timeline-time">{timeStr}</span>}
                              <span className="transport-icon-emoji"><TransportIcon size={14} /></span>
                              <span>{item.from} → {item.to}</span>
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
                                  <img
                                    key={p.id}
                                    src={imgUrl(p.thumbnailPath ?? p.imagePath) ?? ''}
                                    alt={p.description ?? p.location ?? ''}
                                    className="activity-photo-thumbnail"
                                    data-photo-id={p.id}
                                  />
                                ))}
                                {actPhotos.length > 6 && (
                                  <div className="activity-photo-more">
                                    <span><Camera size={13} /></span>
                                    <span>+{actPhotos.length - 5}</span>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}

                      {dayPhotos.length > 0 && (
                        <div className="trip-calendar-day-photos">
                          {dayPhotos.slice(0, dayPhotos.length > 4 ? 3 : 4).map(p => (
                            <img
                              key={p.id}
                              src={imgUrl(p.thumbnailPath ?? p.imagePath) ?? ''}
                              alt={p.description ?? p.location ?? ''}
                              className="calendar-photo-thumbnail"
                              data-photo-id={p.id}
                            />
                          ))}
                          {dayPhotos.length > 4 && (
                            <div className="calendar-photo-more" data-date={dateKey}>
                              <span><Camera size={13} /></span>
                              <span>+{dayPhotos.length - 3}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
