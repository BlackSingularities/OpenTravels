import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { weatherApi } from '../../api/index'
import { queryKeys } from '../../config/queryKeys'
import { imgUrl } from '../../utils/imageUrl'
import type { Travel, Photo, Flight, CarTrip, OtherTransport, Souvenir } from '../../types'
import { getFlagEmoji } from '../../utils/countryFlags'
import { getActivityIcon } from '../../utils/activityIcons'

// ─── transport icon helper ────────────────────────────────────────────────────

const TRANSPORT_ICON: Record<string, string> = {
  flight: '✈️', car: '🚗', train: '🚆', bus: '🚌', ferry: '⛴️',
  tram: '🚊', cable_car: '🚡', taxi: '🚕', scooter: '🛵', 'tuk-tuk': '🛺',
  walk: '🚶', bicycle: '🚲', metro: '🚇', other: '🚌',
}

const TRANSPORT_COLOR_CLASS: Record<string, string> = {
  flight: 'transport-flight', car: 'transport-car', train: 'transport-train',
  bus: 'transport-bus', ferry: 'transport-ferry', tram: 'transport-tram',
  cable_car: 'transport-cable', taxi: 'transport-taxi',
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

  const { data: souvenirsData } = useQuery<Souvenir[] | { items: Souvenir[] }>({
    queryKey: queryKeys.travels.souvenirs(travelId),
    queryFn: () => travelsApi.souvenirs(travelId),
    enabled: !!travelId,
  })
  const souvenirs: Souvenir[] = Array.isArray(souvenirsData)
    ? souvenirsData
    : (souvenirsData?.items ?? [])

  if (!travel.startDate || !travel.endDate) return null

  const startDate = new Date(travel.startDate)
  const endDate = new Date(travel.endDate)
  const durationDays = Math.ceil((endDate.getTime() - startDate.getTime()) / 86400000) + 1

  const days: Date[] = []
  for (let i = 0; i < durationDays; i++) {
    const d = new Date(startDate)
    d.setDate(startDate.getDate() + i)
    days.push(d)
  }

  // ── weather by date ──
  const weatherByDate: Record<string, WeatherDay> = {}
  for (const w of weatherData) {
    weatherByDate[w.date] = w
  }

  // ── activities by date ──
  const activitiesByDate: Record<string, DayItem[]> = {}
  for (const item of (travel.timeline ?? [])) {
    if (item.type !== 'activity') continue
    const dateKey = (item.date ?? '').split('T')[0]
    if (!dateKey) continue
    if (!activitiesByDate[dateKey]) activitiesByDate[dateKey] = []

    let timeMs = 0
    if (item.date?.includes('T')) {
      const d = new Date(item.date)
      if (!isNaN(d.getTime())) timeMs = d.getTime()
    } else if (item.time && item.date) {
      const d = new Date(`${item.date.split('T')[0]}T${item.time}`)
      if (!isNaN(d.getTime())) timeMs = d.getTime()
    }

    activitiesByDate[dateKey].push({
      type: 'activity',
      icon: '📍',
      name: item.name ?? item.description ?? item.location ?? '',
      photos: [],
      time: timeMs,
      category: item.category,
    })
  }

  // ── purchases (Zakupy) by date — shown on the dashboard like restaurants ──
  const purchasesByDate: Record<string, DayItem[]> = {}
  for (const s of souvenirs) {
    const dateKey = (s.date ?? '').split('T')[0]
    if (!dateKey) continue
    if (!purchasesByDate[dateKey]) purchasesByDate[dateKey] = []

    let timeMs = 0
    if (s.date?.includes('T')) {
      const d = new Date(s.date)
      if (!isNaN(d.getTime())) timeMs = d.getTime()
    } else if (s.time && dateKey) {
      const d = new Date(`${dateKey}T${s.time}`)
      if (!isNaN(d.getTime())) timeMs = d.getTime()
    }

    const sType = String(s.type ?? '').toLowerCase()
    const isFood = sType === 'jedzenie' || sType === 'food' || sType === 'alkohol' || sType === 'alcohol'
    purchasesByDate[dateKey].push({
      type: 'purchase',
      icon: isFood ? '🍽️' : '🛍️',
      name: s.name ?? '',
      photos: [],
      time: timeMs,
      category: isFood ? 'jedzenie' : 'zakupy',
    })
  }

  // ── assign photos to activities ──
  const assignedPhotoIds = new Set<string>()
  for (const item of (travel.timeline ?? [])) {
    if (item.type !== 'activity' || !item.photos?.length) continue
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
      if (!f.departureTime) continue
      const d = new Date(f.departureTime)
      if (isNaN(d.getTime())) continue
      const dateKey = d.toISOString().split('T')[0]
      addTransport(dateKey, {
        type: 'transport', icon: TRANSPORT_ICON.flight,
        colorClass: TRANSPORT_COLOR_CLASS.flight,
        from: f.from?.city ?? String(f.from), to: f.to?.city ?? String(f.to),
        time: d.getTime(), transportType: 'flight',
      })
    }
  }

  if (transport?.carTrips) {
    for (const c of transport.carTrips as CarTrip[]) {
      if (!c.date) continue
      const dateTimeStr = c.departureTime
        ? `${c.date}T${c.departureTime}`
        : c.date
      const d = new Date(dateTimeStr)
      if (isNaN(d.getTime())) continue
      const dateKey = c.date.split('T')[0]
      addTransport(dateKey, {
        type: 'transport', icon: TRANSPORT_ICON.car, colorClass: TRANSPORT_COLOR_CLASS.car,
        from: c.from, to: c.to, time: c.departureTime ? d.getTime() : 0, transportType: 'car',
      })
    }
  }

  if (transport?.other) {
    for (const t of transport.other as OtherTransport[]) {
      const dateField = t.departureTime ?? (t as any).date
      if (!dateField) continue
      const d = new Date(dateField)
      if (isNaN(d.getTime())) continue
      const dateKey = d.toISOString().split('T')[0]
      addTransport(dateKey, {
        type: 'transport',
        icon: TRANSPORT_ICON[t.type] ?? TRANSPORT_ICON.other,
        colorClass: TRANSPORT_COLOR_CLASS[t.type] ?? 'transport-other',
        from: t.from, to: t.to, time: d.getTime(), transportType: t.type,
      })
    }
  }

  // ── accommodation by date ──
  const accByDate: Record<string, { city: string; country?: string }[]> = {}
  for (const acc of (travel.accommodation ?? [])) {
    if (!acc.checkIn || !acc.checkOut) continue
    const checkIn = new Date(acc.checkIn)
    const checkOut = new Date(acc.checkOut)
    if (isNaN(checkIn.getTime()) || isNaN(checkOut.getTime())) continue
    const checkOutDateOnly = checkOut.toISOString().split('T')[0]
    for (const d = new Date(checkIn); d.toISOString().split('T')[0] <= checkOutDateOnly; d.setDate(d.getDate() + 1)) {
      const dateKey = d.toISOString().split('T')[0]
      if (!accByDate[dateKey]) accByDate[dateKey] = []
      accByDate[dateKey].push({ city: acc.city ?? '', country: acc.country })
    }
  }

  // ── visited cities + countries by date (from odwiedzone_miasta) ──
  const visitedByDate: Record<string, string[]> = {}
  const countryByDate: Record<string, string[]> = {}
  for (const vm of (travel.odwiedzone_miasta ?? [])) {
    for (const date of (vm.daty ?? [])) {
      if (!visitedByDate[date]) visitedByDate[date] = []
      visitedByDate[date].push(vm.miasto)
      if (vm.kraj) {
        if (!countryByDate[date]) countryByDate[date] = []
        if (!countryByDate[date].includes(vm.kraj)) countryByDate[date].push(vm.kraj)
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
          {days.map((day) => {
            const dateKey = day.toISOString().split('T')[0]
            const dayName = dayNames[day.getDay()]
            const dayNum = day.getDate()
            const monthName = monthNames[day.getMonth()]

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
              if (a.time === 0 && b.time !== 0) return 1
              if (a.time !== 0 && b.time === 0) return -1
              if (a.time === b.time) {
                if (a.type === 'transport' && b.type === 'activity') return -1
                if (a.type === 'activity' && b.type === 'transport') return 1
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
                            {weather.icon}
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
                      <span>🏨 {cityDisplay}</span>
                    </div>
                  )}

                  {additionalCities.length > 0 && (
                    <div className="trip-calendar-day-additional-cities">
                      📍 {additionalCities.join(', ')}
                    </div>
                  )}
                </div>

                {/* Content */}
                <div className="trip-calendar-day-content">
                  {timelineItems.length > 0 && (
                    <div className="trip-calendar-day-timeline">
                      {timelineItems.map((item, i) => {
                        const timeStr = item.time > 0
                          ? new Date(item.time).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })
                          : ''

                        if (item.type === 'transport') {
                          return (
                            <div key={i} className={`transport-badge ${item.colorClass ?? ''}`} title={`${item.from} → ${item.to}`}>
                              {timeStr && <span className="timeline-time">{timeStr}</span>}
                              <span className="transport-icon-emoji">{item.icon}</span>
                              <span>{item.from} → {item.to}</span>
                            </div>
                          )
                        }

                        const actPhotos = item.photos ?? []
                        return (
                          <div key={i} className="activity-item-container">
                            <div className="activity-item" title={item.name}>
                              {timeStr && <span className="timeline-time">{timeStr}</span>}
                              <span className="activity-icon-emoji">{getActivityIcon(item.category)}</span>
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
                                    <span>📷</span>
                                    <span>+{actPhotos.length - 5}</span>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {dayPhotos.length > 0 && (
                    <div className="trip-calendar-day-photos">
                      {dayPhotos.slice(0, dayPhotos.length > 9 ? 8 : 9).map(p => (
                        <img
                          key={p.id}
                          src={imgUrl(p.thumbnailPath ?? p.imagePath) ?? ''}
                          alt={p.description ?? p.location ?? ''}
                          className="calendar-photo-thumbnail"
                          data-photo-id={p.id}
                        />
                      ))}
                      {dayPhotos.length > 9 && (
                        <div className="calendar-photo-more" data-date={dateKey}>
                          <span>📷</span>
                          <span>+{dayPhotos.length - 8}</span>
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
