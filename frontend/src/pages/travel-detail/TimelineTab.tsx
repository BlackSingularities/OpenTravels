import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { weatherApi } from '../../api/index'
import WeatherIcon from '../../components/icons/WeatherIcon'
import { queryKeys } from '../../config/queryKeys'
import {
  Plane, Building, LogOut, Car, MapPin, Utensils, Train,
  Clock, Calendar, Minimize2, Maximize2, Bus, Ship, Bike, ShoppingBag, Footprints
} from 'lucide-react'
import { formatPriceWithPln, formatDuration } from '../../utils/formatters'
import { TRANSPORT_CONFIG } from '../../config/constants'
import { imgUrl } from '../../utils/imageUrl'
import { getActivityIcon } from '../../utils/activityIcons'
import EmptyState from '../../components/ui/EmptyState'
import MarkdownText from '../../components/ui/MarkdownText'
import { useUIStore } from '../../stores/uiStore'
import { useEntityModal, entityFromTimelineEvent } from '../../stores/entityModalStore'
import type { Photo } from '../../types'

interface Props { travelId: string; startDate?: string; endDate?: string }

const EVENT_COLORS: Record<string, string> = {
  flight: '#c2392d',
  'accommodation-checkin': '#2c64a8',
  'accommodation-checkout': '#5b85bf',
  transport: '#138a83',
  activity: '#b7791f',
  food: '#3e8a46',
  purchase: '#8a4fb5',
}

const EVENT_TYPE_LABELS: Record<string, string> = {
  flight: 'Lot',
  'accommodation-checkin': 'Check-in',
  'accommodation-checkout': 'Check-out',
  transport: 'Transport',
  activity: 'Aktywność',
  purchase: 'Zakup',
}

function getEventColor(type: string, category?: string): string {
  if ((type === 'activity' || type === 'purchase') && (category === 'jedzenie' || category === 'food')) return EVENT_COLORS.food
  return EVENT_COLORS[type] ?? '#718096'
}

function getEventTypeLabel(type: string, transportType?: string): string {
  if (type === 'transport' && transportType) {
    return TRANSPORT_CONFIG[transportType]?.label ?? 'Transport'
  }
  return EVENT_TYPE_LABELS[type] ?? type
}

function getEventTitle(event: any): string {
  if (event.type === 'flight') return `${event.airline ?? ''} ${event.flightNumber ?? ''}`.trim() || 'Lot'
  if (event.type === 'accommodation-checkin') return event.name ?? 'Check-in'
  if (event.type === 'accommodation-checkout') return event.name ?? 'Check-out'
  if (event.type === 'transport') {
    return TRANSPORT_CONFIG[event.transportType]?.label ?? 'Transport'
  }
  if (event.type === 'purchase') return event.name ?? 'Zakup'
  return event.name ?? event.description ?? ''
}

function getEventSubtitle(event: any): string {
  if (event.type === 'flight') {
    const from = event.from?.city ?? (typeof event.from === 'string' ? event.from : '')
    const to = event.to?.city ?? (typeof event.to === 'string' ? event.to : '')
    return from && to ? `${from} → ${to}` : ''
  }
  if (event.type === 'transport') {
    const from = event.from ?? ''
    const to = event.to ?? ''
    return from && to ? `${from} → ${to}` : ''
  }
  if (event.type === 'purchase') return event.shop ?? event.location ?? ''
  return event.location ?? ''
}

function EventIcon({ type, transportType }: { type: string; transportType?: string }) {
  if (type === 'flight') return <Plane size={18} />
  if (type === 'accommodation-checkin') return <Building size={18} />
  if (type === 'accommodation-checkout') return <LogOut size={18} />
  if (type === 'transport') {
    if (transportType === 'train' || transportType === 'metro') return <Train size={18} />
    if (transportType === 'bus') return <Bus size={18} />
    if (transportType === 'ferry') return <Ship size={18} />
    if (transportType === 'bicycle') return <Bike size={18} />
    if (transportType === 'walk') return <Footprints size={18} />
    return <Car size={18} />
  }
  if (type === 'activity') {
    const ActivityIcon = getActivityIcon(transportType)
    return <span className="timeline-activity-emoji"><ActivityIcon size={18} /></span>
  }
  if (type === 'purchase') {
    if (transportType === 'jedzenie' || transportType === 'food') return <Utensils size={18} />
    return <ShoppingBag size={18} />
  }
  if (transportType === 'jedzenie' || transportType === 'food') return <Utensils size={18} />
  return <MapPin size={18} />
}

function getTimePart(value?: string) {
  if (!value) return ''
  const normalized = String(value)
  if (/^\d{2}:\d{2}/.test(normalized)) return normalized.slice(0, 5)
  if (normalized.includes('T')) return normalized.split('T')[1]?.slice(0, 5) ?? ''
  return ''
}

function getEventTimeDisplay(event: any) {
  if (event.type === 'accommodation-checkin' || event.type === 'accommodation-checkout') {
    return event.time ?? '—'
  }

  const start = getTimePart(event.time)
    || getTimePart(event.startTime)
    || getTimePart(event.departureTime)
    || getTimePart(event.date)
  const end = getTimePart(event.endTime)
    || getTimePart(event.timeEnd)
    || getTimePart(event.toTime)
    || getTimePart(event.arrivalTime)

  if (start && end && start !== end) return `${start}–${end}`
  return start || event.time || '—'
}

export default function TimelineTab({ travelId, startDate, endDate }: Props) {
  const openEntity = useEntityModal(s => s.openEntity)
  const showEvent = (event: any) => {
    const entity = entityFromTimelineEvent(event)
    if (entity) openEntity({ ...entity, travelId })
  }
  const [collapsed, setCollapsed] = useState(false)
  const { timelineLayout } = useUIStore()

  const { data: timeline = [], isLoading } = useQuery({
    queryKey: queryKeys.travels.timeline(travelId),
    queryFn: () => travelsApi.timeline(travelId),
  })
  const { data: photos = [] } = useQuery<Photo[]>({
    queryKey: queryKeys.travels.photos(travelId),
    queryFn: () => travelsApi.photos(travelId),
  })
  const { data: weatherData = [] } = useQuery<any[]>({
    queryKey: queryKeys.weather.travel(travelId),
    queryFn: () => weatherApi.travel(travelId),
    staleTime: 60 * 60 * 1000,
  })

  const weatherByDate = new Map(weatherData.map((w: any) => [w.date, w]))
  const photosById = new Map(photos.map(photo => [photo.id, photo]))
  const resolveEventPhoto = (photoRef: string) => {
    const photo = photosById.get(photoRef)
    return photo ? imgUrl(photo.thumbnailPath || photo.imagePath) : imgUrl(photoRef)
  }

  if (isLoading) {
    return (
      <div className="timeline-modern-container">
        <div style={{ height: 56, background: 'var(--bg-tertiary)', borderRadius: 8, animation: 'pulse 2s infinite', marginBottom: '1.5rem' }} />
        <div style={{ display: 'flex', gap: '2rem', overflow: 'hidden', paddingTop: '5rem' }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} style={{ minWidth: 280, height: 200, background: 'var(--bg-tertiary)', borderRadius: 12, animation: 'pulse 2s infinite', flexShrink: 0 }} />
          ))}
        </div>
      </div>
    )
  }

  if (!timeline.length) {
    return <EmptyState icon={Calendar} title="Brak wydarzeń" description="Brak wydarzeń w timeline tej podróży" />
  }

  // Group by date, sorted chronologically
  const grouped: Record<string, any[]> = {}
  for (const event of timeline) {
    const date = event.date ?? 'Brak daty'
    if (!grouped[date]) grouped[date] = []
    grouped[date].push(event)
  }

  // Generate full date range (fill empty days between first and last event, or use travel dates)
  const eventDates = Object.keys(grouped).filter(d => !isNaN(new Date(d).getTime())).sort()
  const rangeStart = startDate ?? eventDates[0]
  const rangeEnd = endDate ?? eventDates[eventDates.length - 1]
  const allDatesInRange: string[] = []
  if (rangeStart && rangeEnd) {
    const cur = new Date(rangeStart)
    const last = new Date(rangeEnd)
    while (cur <= last) {
      allDatesInRange.push(cur.toISOString().split('T')[0])
      cur.setDate(cur.getDate() + 1)
    }
  }
  // Include any event dates outside the range (e.g. "Brak daty")
  const sortedDates = [
    ...allDatesInRange,
    ...Object.keys(grouped).filter(d => !allDatesInRange.includes(d)),
  ]
  if (!allDatesInRange.length) {
    // Fallback: just use event dates sorted
    sortedDates.length = 0
    sortedDates.push(...Object.keys(grouped).sort((a, b) => new Date(a).getTime() - new Date(b).getTime()))
  }

  // Sort events within each day by time
  for (const date of Object.keys(grouped)) {
    grouped[date].sort((a, b) => {
      const ta = a.time ?? '00:00'
      const tb = b.time ?? '00:00'
      return ta.localeCompare(tb)
    })
  }

  const totalDays = allDatesInRange.length || sortedDates.length
  const totalEvents = timeline.length

  if (timelineLayout === 'table') {
    return (
      <div className="tab-table-container">
        <table className="tab-table">
          <thead>
            <tr>
              <th>Data</th>
              <th>Czas</th>
              <th>Typ</th>
              <th>Tytuł</th>
              <th>Lokalizacja / Trasa</th>
              <th style={{ textAlign: 'right' }}>Kwota</th>
            </tr>
          </thead>
          <tbody>
            {[...timeline].sort((a: any, b: any) => {
              const da = (a.date ?? '') + (a.time ?? '')
              const db = (b.date ?? '') + (b.time ?? '')
              return da < db ? -1 : da > db ? 1 : 0
            }).map((event: any, i: number) => {
              const color = getEventColor(event.type, event.category)
              return (
                <tr key={i} onClick={() => showEvent(event)} style={{ cursor: 'pointer' }}>
                  <td style={{ whiteSpace: 'nowrap' }}>{event.date ?? '—'}</td>
                  <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{getEventTimeDisplay(event)}</td>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.78rem', padding: '2px 8px', borderRadius: 99, background: `${color}22`, color }}>
                      {getEventTypeLabel(event.type, event.transportType ?? event.category)}
                    </span>
                  </td>
                  <td style={{ fontWeight: 500 }}>{getEventTitle(event)}</td>
                  <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{getEventSubtitle(event) || (event.location ?? '—')}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {event.price > 0 ? formatPriceWithPln(event.price, event.currency, event.pricePln) : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <div className="timeline-modern-container">

      {/* ── Filter bar ── */}
      <div className="timeline-filter-bar">
        <div className="timeline-stats">
          <div className="timeline-stat">
            <Calendar size={15} />
            <span>{totalDays} {totalDays === 1 ? 'dzień' : 'dni'}</span>
          </div>
          <div className="timeline-stat">
            <MapPin size={15} />
            <span>{totalEvents} {totalEvents === 1 ? 'wydarzenie' : 'wydarzeń'}</span>
          </div>
        </div>
        <button className="timeline-collapse-toggle" onClick={() => setCollapsed(c => !c)}>
          {collapsed ? <Maximize2 size={14} /> : <Minimize2 size={14} />}
          <span>{collapsed ? 'Rozwiń wszystko' : 'Zwiń wszystko'}</span>
        </button>
      </div>

      {/* ── Horizontal axis ── */}
      <div className="timeline-axis-container">
        <div className="timeline-axis-wrapper">
          {sortedDates.map((date, dayIndex) => {
            const events = grouped[date] ?? []
            // Parse the YYYY-MM-DD string directly rather than `new Date(date)`,
            // which parses as UTC midnight — reading it back with local getters
            // (.getDate()/.toLocaleDateString() without a timeZone) then shows the
            // wrong day for anyone viewing from a timezone behind UTC.
            const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
            const dayOfMonth = dateMatch ? Number(dateMatch[3]) : '?'
            const dayOfWeek = dateMatch
              ? new Date(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]))
                  .toLocaleDateString('pl-PL', { weekday: 'short' })
              : ''

            return (
              <div key={date} className="timeline-day-block" data-date={date}>
                <div className="timeline-day-marker">
                  <div className="timeline-day-dot" />
                  <div className="timeline-day-label">
                    <div className="timeline-day-number">{dayOfMonth}</div>
                    <div className="timeline-day-name">{dayOfWeek}</div>
                  </div>
                </div>

                {weatherByDate.has(date) && (() => {
                  const w = weatherByDate.get(date)
                  return (
                    <div className="timeline-weather-chip">
                      <span className="timeline-weather-icon"><WeatherIcon code={w.icon} size={24} /></span>
                      {w.tempMax != null && (
                        <span className="timeline-weather-temp">
                          {w.tempMax}° / {w.tempMin}°
                        </span>
                      )}
                      <span className="timeline-weather-desc">{w.description}</span>
                    </div>
                  )
                })()}

                <div className="timeline-events-column">
                  {events.map((event: any, eventIndex: number) => {
                    const color = getEventColor(event.type, event.category)
                    const title = getEventTitle(event)
                    const subtitle = getEventSubtitle(event)
                    const typeLabel = getEventTypeLabel(event.type, event.transportType)

                    const meta: string[] = []
                    if (event.price != null && event.price > 0)
                      meta.push(formatPriceWithPln(event.price, event.currency, event.pricePln))
                    if (event.duration)
                      meta.push(formatDuration(event.duration))

                    return (
                      <div
                        key={eventIndex}
                        className={`timeline-event-card${collapsed ? ' collapsed' : ''}`}
                        data-type={event.type}
                        data-day={dayIndex}
                        data-event={eventIndex}
                        style={{ '--event-color': color, cursor: 'pointer' } as React.CSSProperties}
                        onClick={() => showEvent(event)}
                      >
                        <div className="timeline-event-indicator" />
                        <div className="timeline-event-icon" style={{ backgroundColor: color }}>
                          <EventIcon type={event.type} transportType={event.transportType ?? event.category} />
                        </div>
                        <div className="timeline-event-body">
                          <div className="timeline-event-header">
                            <span
                              className="timeline-event-type-badge"
                              style={{ backgroundColor: `${color}22`, color }}
                            >
                              {typeLabel}
                            </span>
                            <span className="timeline-event-time">
                              <Clock size={10} /> {getEventTimeDisplay(event)}
                            </span>
                          </div>
                          {title && <h4 className="timeline-event-title">{title}</h4>}
                          {subtitle && <p className="timeline-event-subtitle">{subtitle}</p>}
                          {event.type === 'purchase' && event.recipient && (
                            <p className="timeline-event-subtitle">dla: {event.recipient}</p>
                          )}
                          {event.type === 'purchase' && (event.thumbnailPath || event.imagePath) && (
                            <div className="timeline-event-photos">
                              <div className="timeline-event-photo">
                                <img src={imgUrl(event.thumbnailPath || event.imagePath)} alt="" loading="lazy" />
                              </div>
                            </div>
                          )}
                          {!collapsed && event.description && event.description !== title && (
                            <MarkdownText className="timeline-event-description" text={event.description} />
                          )}
                          {!collapsed && event.notes && (
                            <MarkdownText className="timeline-event-description" text={event.notes} />
                          )}
                          {meta.length > 0 && (
                            <div className="timeline-event-meta">{meta.join(' · ')}</div>
                          )}
                          {!collapsed && event.photos?.length > 0 && (
                            <div className="timeline-event-photos">
                              {(event.photos as string[]).slice(0, 4).map((p, pi) => (
                                <div key={pi} className="timeline-event-photo">
                                  <img src={resolveEventPhoto(p)} alt="" loading="lazy" />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
        <div className="timeline-axis-line" />
      </div>
    </div>
  )
}
