import VideoMark from '../../components/ui/VideoMark'
import { useStoredToggle } from '../../hooks/useStoredToggle'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { weatherApi, mapApi } from '../../api/index'
import { TRANSPORT_CONFIG } from '../../config/constants'
import RouteMap, { greatCircle, toLatLng, type LatLng, type MapLayer, type MapPin } from './RouteMap'
import { queryKeys } from '../../config/queryKeys'
import { useUIStore } from '../../stores/uiStore'
import { formatCurrency, formatDate, pluralize } from '../../utils/formatters'
import { getTransportIcon } from '../../utils/transportIcons'
import { useCountUp } from '../../hooks/useCountUp'
import { useChartPalette } from '../../config/chartTheme'
import { useEntityModal, type OpenEntity } from '../../stores/entityModalStore'
import AppIcon from '../../components/icons/AppIcon'
import WeatherIcon from '../../components/icons/WeatherIcon'
import CountryFlag from '../../components/ui/CountryFlag'
import EmptyState from '../../components/ui/EmptyState'
import ErrorBoundary from '../../components/ui/ErrorBoundary'
import MarkdownText from '../../components/ui/MarkdownText'
import { imgUrl } from '../../utils/imageUrl'
import { knownAspect, masonryColumns } from '../../utils/photoAspect'
import type { CarTrip, ExpenseItem, Flight, OtherTransport, Photo, Travel } from '../../types'
import {
  buildJourney, COST_CATEGORIES, type Journey, type JourneyDay, type JourneyItem, type RouteStop, type WeatherDay,
} from './buildJourney'
import { ActivityCard, ArrivalRow, CarStrip, CheckoutRow, FlightPass, PurchaseReceipt, RideTicket, StayCard, formatMinutes, km } from './tickets'
import QueuedImage from '../../components/ui/QueuedImage'
import { locale, t, tn } from '../../i18n'
import { MAIN } from '../../config/currency'

/** Recorded GPS tracks keyed like journey item ids: flight-<id>, ride-<id>, car-<id>. */
type GpsIndex = Map<string, LatLng[]>
/** Leg ends the map service resolved (from the GPX, its stats or a geocoded address) for records that lack them. */
type EndsIndex = Map<string, [LatLng, LatLng]>

const plnShort = (v: number) => formatCurrency(Math.round(v))

/** Nearest scrolling ancestor — the app scrolls inside <main>, the public page scrolls the window. */
function scrollParent(el: HTMLElement | null): HTMLElement | Window {
  let node = el?.parentElement
  while (node) {
    const { overflowY } = getComputedStyle(node)
    if (/(auto|scroll)/.test(overflowY) && node.scrollHeight > node.clientHeight) return node
    node = node.parentElement
  }
  return window
}

// ── hero ────────────────────────────────────────────────────────────────────

function Figure({ value, label, format }: { value: number; label: string; format?: (v: number) => string }) {
  const v = useCountUp(value, 1500)
  return (
    <div className="jr-figure">
      <strong className="num">{format ? format(v) : Math.round(v).toLocaleString(locale)}</strong>
      <span>{label}</span>
    </div>
  )
}

function FactGroup({ icon, title, children }: { icon: React.ComponentProps<typeof AppIcon>['name']; title: string; children: React.ReactNode }) {
  return (
    <section className="jr-fact">
      <h3 className="jr-fact-title"><AppIcon name={icon} size={14} />{title}</h3>
      {children}
    </section>
  )
}

function FactRows({ rows }: { rows: Array<[boolean, string, React.ReactNode]> }) {
  const shown = rows.filter(r => r[0])
  if (!shown.length) return null
  return (
    <dl className="jr-fact-rows">
      {shown.map(([, label, value]) => (
        <div key={label}><dt>{label}</dt><dd className="num">{value}</dd></div>
      ))}
    </dl>
  )
}

function RouteRibbon({ journey }: { journey: Journey }) {
  if (journey.route.length < 2) return null
  const range = (from: string, to?: string) => {
    if (!to || to === from) return formatDate(from, 'd MMM')
    const sameMonth = from.slice(0, 7) === to.slice(0, 7)
    return `${formatDate(from, sameMonth ? 'd' : 'd MMM')}–${formatDate(to, 'd MMM')}`
  }
  return (
    <div className="jr-route-wrap">
      <ol className="jr-route" aria-label={t('Trasa podróży')}>
        {journey.route.map((stop, i) => {
          const Icon = stop.via ? getTransportIcon(stop.via) : null
          const isStay = stop.kind === 'stay'
          return (
            <li key={`${stop.city}-${i}`} className={`jr-route-stop is-${stop.kind}`} style={{ '--i': i } as React.CSSProperties}>
              {i > 0 && (
                <span className="jr-route-leg" aria-hidden="true">
                  {Icon && <span className={`jr-route-mode${/^(flight|lot|plane)$/i.test(stop.via ?? "") ? " is-plane" : ""}`}><Icon size={13} /></span>}
                  {stop.viaKm ? <span className="jr-route-km num">{km(stop.viaKm)}</span> : null}
                </span>
              )}
              <span className="jr-route-dot" aria-hidden="true" title={isStay && stop.nights ? pluralize(stop.nights, 'noc', 'noce', 'nocy') : undefined}>
                {isStay
                  ? <b className="num">{stop.nights || '·'}</b>
                  : <AppIcon name="home" size={12} />}
              </span>
              <span className="jr-route-city">
                {stop.country && <CountryFlag country={stop.country} />}
                {stop.city}
              </span>
              <span className="jr-route-meta num">
                {stop.kind === 'origin' ? t('start {date}', { date: formatDate(stop.date, 'd MMM') })
                  : stop.kind === 'end' ? t('powrót {date}', { date: formatDate(stop.date, 'd MMM') })
                  : `${range(stop.date, stop.until)}${stop.nights ? `, ${pluralize(stop.nights, 'noc', 'noce', 'nocy')}` : ''}`}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** Which colour each city of the trip wears — the same in the route span and the calendar. */
function useCityColors(journey: Journey) {
  const palette = useChartPalette()
  return useMemo(() => {
    const byCity = new Map<string, string>()
    for (const stop of journey.route) {
      if (stop.kind === 'stay' && !byCity.has(stop.city)) byCity.set(stop.city, palette.seriesAt(byCity.size))
    }
    const byDate = new Map<string, string>()
    for (const stop of journey.route) {
      if (stop.kind !== 'stay') continue
      const color = byCity.get(stop.city)!
      // the nights of the stay; the check-out day already belongs to the next place
      const last = stop.until && stop.until > stop.date ? stop.until : nextDay(stop.date)
      for (let d = stop.date, guard = 0; d < last && guard < 400; d = nextDay(d), guard++) byDate.set(d, color)
    }
    return { byCity, byDate }
  }, [journey, palette])
}

const nextDay = (d: string) => {
  const entry = new Date(`${d}T00:00:00Z`)
  entry.setUTCDate(entry.getUTCDate() + 1)
  return entry.toISOString().slice(0, 10)
}

/** The route as one ribbon on a time scale: the trip runs from midnight of its
 *  first day to midnight after its last, every stay is a band in its city colour
 *  from check-in to check-out (a notch at every midnight), and every hop takes the
 *  part of the day it really takes, so a morning flight sits in the morning. */
function RouteSpan({ journey, colors }: { journey: Journey; colors: ReturnType<typeof useCityColors> }) {
  const stays = journey.route.filter(s => s.kind === 'stay')
  if (!stays.length) return <RouteRibbon journey={journey} />
  const origin = journey.route.find(s => s.kind === 'origin')
  const end = [...journey.route].reverse().find(s => s.kind === 'end')
  const range = (from: string, to?: string) => {
    if (!to || to === from) return formatDate(from, 'd MMM')
    return `${formatDate(from, from.slice(0, 7) === to.slice(0, 7) ? 'd' : 'd MMM')}–${formatDate(to, 'd MMM')}`
  }
  const jump = (date: string) => document.getElementById(`day-${date}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  // Wall times as minutes on one scale (the zone does not matter for a picture of the days).
  const at = (v: string) => Date.parse(`${v.length > 10 ? v.slice(0, 16) : `${v}T12:00`}:00Z`) / 60000
  const DAY = 24 * 60
  type Leg = { from: number; to: number; via: string; stop: string; label: string }
  type Hop = { from: number; to: number; via?: string; km?: number; legs: Leg[] }
  const hopOf = (s: RouteStop, fallback: number): Hop | null => {
    if (!s.via) return null
    // every leg starts no earlier than the previous one landed (wall clocks of different zones)
    let t = -Infinity
    const legs: Leg[] = (s.legs ?? []).map(l => {
      const from = Math.max(at(l.from), t)
      t = Math.max(from + 20, at(l.to))
      return { from, to: t, via: l.via, stop: l.stop, label: `${l.fromPlace} → ${l.toPlace}` }
    })
    if (legs.length) return { from: legs[0].from, to: legs[legs.length - 1].to, via: s.via, km: s.viaKm, legs }
    const from = s.viaFrom ? at(s.viaFrom) : fallback - 120
    const to = Math.max(from + 20, s.viaTo ? at(s.viaTo) : from + 120)
    return { from, to, via: s.via, km: s.viaKm, legs: [{ from, to, via: s.via, stop: '', label: '' }] }
  }
  const bands = stays.map((s, i) => {
    const hop = hopOf(s, at(s.arrive ?? `${s.date}T15:00`))
    const start = Math.max(at(s.arrive ?? `${s.date}T15:00`), hop?.to ?? -Infinity)
    const until = s.leave ? at(s.leave) : at(`${s.until ?? s.date}T10:00`) + (s.until ? 0 : DAY)
    return { stop: s, i, hop, start, end: Math.max(start + 60, until) }
  })
  // a stay ends when the next hop leaves, whatever the check-out said
  bands.forEach((b, i) => {
    const next = bands[i + 1]?.hop?.from ?? (i === bands.length - 1 && end ? hopOf(end, b.end + 120)?.from : undefined)
    if (next !== undefined && next > b.start) b.end = Math.min(b.end, next)
  })
  const last = bands[bands.length - 1]
  const back = end ? hopOf(end, last.end + 120) : null
  const firstAt = bands[0].hop?.from ?? bands[0].start
  const lastAt = back?.to ?? last.end
  const t0 = Math.floor(firstAt / DAY) * DAY
  const t1 = Math.ceil((lastAt + 1) / DAY) * DAY
  const pct = (v: number) => `${((v - t0) / (t1 - t0)) * 100}%`
  const width = (a: number, b: number) => `${((b - a) / (t1 - t0)) * 100}%`
  const days = (t1 - t0) / DAY

  const hops = [...bands.map(b => b.hop), back].filter((h): h is Hop => !!h)
  // the hops from and back home carry their distance in the home label, next to the edge
  const firstHop = origin ? bands[0].hop : null
  const isPlane = (via?: string) => /^(flight|lot|plane)$/i.test(via ?? '')

  return (
    <div className="jr-span" aria-label={t('Trasa podróży')}>
      <div className="jr-span-track" style={{ '--days': days } as React.CSSProperties}>
        <div className="jr-span-row is-labels">
          {bands.map(b => {
            const color = colors.byCity.get(b.stop.city) ?? 'var(--copper)'
            return (
              <button key={`c${b.i}`} type="button" className="jr-span-city"
                style={{ left: pct((b.start + b.end) / 2), '--w': width(b.start, b.end), '--c': color, '--i': b.i } as React.CSSProperties}
                onClick={() => jump(b.stop.date)} title={`${b.stop.city}: ${range(b.stop.date, b.stop.until)}`}>
                <strong>{b.stop.country && <CountryFlag country={b.stop.country} />}<span>{b.stop.city}</span></strong>
                <span className="jr-span-meta num">
                  <b>{range(b.stop.date, b.stop.until)}</b>
                  {b.stop.nights > 0 && <span>{pluralize(b.stop.nights, 'noc', 'noce', 'nocy')}</span>}
                </span>
              </button>
            )
          })}
        </div>
        <div className="jr-span-row is-rail">
          <span className="jr-span-line" aria-hidden="true" />
          {bands.map(b => {
            const color = colors.byCity.get(b.stop.city) ?? 'var(--copper)'
            const notches: number[] = []
            for (let d = Math.floor(b.start / DAY + 1) * DAY; d < b.end; d += DAY) notches.push(((d - b.start) / (b.end - b.start)) * 100)
            return (
              <span key={`b${b.i}`} className="jr-span-bar" style={{ left: pct(b.start), width: width(b.start, b.end), '--c': color, '--i': b.i } as React.CSSProperties}>
                {notches.map(n => <i key={n} style={{ left: `${n}%` }} />)}
              </span>
            )
          })}
          {hops.map((h, i) => {
            const title = h.legs.some(l => l.label)
              ? [h.legs[0].label.split(' → ')[0], ...h.legs.map(l => l.label.split(' → ')[1])].join(' → ') + (h.km ? ` · ${km(h.km)}` : '')
              : undefined
            // centred on the time it really takes, but never narrower than its legs can be drawn:
            // legs and transfers share the width in proportion to their minutes
            return (
              <span key={`h${i}`} className="jr-span-hop" title={title}
                style={{ '--c': pct((h.from + h.to) / 2), '--w': width(h.from, h.to), '--legs': h.legs.length, '--i': i } as React.CSSProperties}>
                {h.legs.map((l, k) => {
                  const Icon = getTransportIcon(l.via)
                  const next = h.legs[k + 1]
                  const wait = next ? Math.round(next.from - l.to) : 0
                  return [
                    <span key={`l${k}`} className={isPlane(l.via) ? 'jr-span-arc' : 'jr-span-leg'} style={{ flexGrow: Math.max(1, l.to - l.from) }}>
                      {isPlane(l.via) && (
                        <svg className="jr-span-sky" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
                          <path d="M0 30 C 18 4, 82 4, 100 30" vectorEffect="non-scaling-stroke" />
                        </svg>
                      )}
                      {isPlane(l.via) && <><i className="jr-span-end is-from" aria-hidden="true" /><i className="jr-span-end is-to" aria-hidden="true" /></>}
                      <span className="jr-span-node"><Icon size={15} /></span>
                    </span>,
                    next && (
                      <span key={`t${k}`} className="jr-span-transfer" style={{ flexGrow: Math.max(1, wait) }}
                        title={`${t('Przesiadka')}: ${l.label.split(' → ')[1] || l.stop}${wait > 0 ? ` · ${Math.floor(wait / 60)} h ${String(wait % 60).padStart(2, '0')} min` : ''}`}>
                        <b>{l.stop}</b>
                      </span>
                    ),
                  ]
                })}
              </span>
            )
          })}
          {origin && <span className="jr-span-node is-home is-start"><AppIcon name="home" size={14} /></span>}
          {end && <span className="jr-span-node is-home is-end"><AppIcon name="home" size={14} /></span>}
        </div>
        <div className="jr-span-row is-under">
          {origin && <span className="jr-span-node-label is-start">{origin.city}<small>start {formatDate(origin.date, 'd MMM')}{firstHop?.km ? ` · ${km(firstHop.km)}` : ''}</small></span>}
          {hops.map((h, i) => h.km && h !== firstHop && h !== back ? <span key={`k${i}`} className="jr-span-node-label num" style={{ left: pct((h.from + h.to) / 2) }}>{km(h.km)}</span> : null)}
          {end && <span className="jr-span-node-label is-end">{end.city}<small>{t('powrót')} {formatDate(end.date, 'd MMM')}{back?.km ? ` · ${km(back.km)}` : ''}</small></span>}
        </div>
      </div>
    </div>
  )
}

function CostBar({ journey }: { journey: Journey }) {
  const total = journey.totals.costPln
  if (total <= 0) return null
  const parts = COST_CATEGORIES.map(c => ({ ...c, value: journey.totals.byCategory[c.id] })).filter(p => p.value > 0)
  return (
    <div className="jr-costbar">
      <div className="jr-costbar-track" role="img" aria-label={parts.map(p => `${p.label}: ${plnShort(p.value)}`).join(', ')}>
        {parts.map((p, i) => (
          <span key={p.id} style={{ '--w': p.value / total, '--c': p.color, '--i': i } as React.CSSProperties} />
        ))}
      </div>
      <ul className="jr-costbar-legend">
        {parts.map(p => (
          <li key={p.id} style={{ '--c': p.color } as React.CSSProperties}>
            <span className="jr-costbar-swatch" />
            <span>{p.label}</span>
            <strong className="num">{plnShort(p.value)}</strong>
            <span className="num jr-costbar-pct">{Math.round((p.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

const WEEKDAYS = [t('pn'), t('wt'), t('śr'), t('cz'), t('pt'), t('sb'), t('nd')]
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Month sheets with the trip's days marked as one continuous band; a day
 *  that has its own section below is a link to it. */
function TripCalendar({ start, end, days, colors }: { start?: string; end?: string; days: JourneyDay[]; colors?: Map<string, string> }) {
  if (!start) return null
  const from = start.slice(0, 10)
  const to = (end || start).slice(0, 10)
  const withSection = new Set(days.map(d => d.date))
  const [y0, m0] = from.split('-').map(Number)
  const [y1, m1] = to.split('-').map(Number)
  const span = (y1 - y0) * 12 + (m1 - m0)
  // one sheet per month; a long trip shows its first and last month
  const months = span <= 1
    ? Array.from({ length: span + 1 }, (_, k) => new Date(y0, m0 - 1 + k, 1))
    : [new Date(y0, m0 - 1, 1), new Date(y1, m1 - 1, 1)]

  const jump = (date: string) => document.getElementById(`day-${date}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <div className="jr-cal" aria-label={`${formatDate(from, 'd MMMM')} – ${formatDate(to, 'd MMMM yyyy')}`}>
      {months.map((first, mi) => {
        const lead = (first.getDay() + 6) % 7
        const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
        const cells: Array<string | null> = [
          ...Array.from({ length: lead }, () => null),
          ...Array.from({ length: count }, (_, k) => iso(new Date(first.getFullYear(), first.getMonth(), k + 1))),
        ]
        return (
          <figure key={mi} className="jr-cal-month" style={{ '--i': mi } as React.CSSProperties}>
            <figcaption>
              <strong>{formatDate(iso(first), 'LLLL')}</strong>
              <span className="num">{first.getFullYear()}</span>
            </figcaption>
            <div className="jr-cal-grid" role="grid">
              {WEEKDAYS.map(w => <span key={w} className="jr-cal-wd" aria-hidden="true">{w}</span>)}
              {cells.map((d, k) => {
                if (!d) return <span key={`e${k}`} className="jr-cal-day is-blank" />
                const col = k % 7
                const inTrip = d >= from && d <= to
                const cls = [
                  'jr-cal-day num',
                  inTrip && 'is-trip',
                  d === from && 'is-first',
                  d === to && 'is-last',
                  inTrip && (col === 0 || d.endsWith('-01')) && 'is-row-start',
                  inTrip && (col === 6 || k === cells.length - 1) && 'is-row-end',
                  col >= 5 && 'is-weekend',
                ].filter(Boolean).join(' ')
                const n = Number(d.slice(8))
                const tint = inTrip ? colors?.get(d) : undefined
                const style = tint ? { '--c': tint } as React.CSSProperties : undefined
                const c2 = tint ? `${cls} is-tinted` : cls
                return inTrip && withSection.has(d)
                  ? <button key={d} type="button" className={c2} style={style} onClick={() => jump(d)} title={formatDate(d, 'EEEE, d MMMM')}><span>{n}</span></button>
                  : <span key={d} className={c2} style={style}><span>{n}</span></span>
              })}
            </div>
          </figure>
        )
      })}
    </div>
  )
}

const Hero = memo(function Hero({ travel, journey }: { travel: Travel; journey: Journey }) {
  const days = journey.days.filter(d => d.inRange).length || journey.days.length
  const timer = journey.totals
  const stays = new Set(journey.route.filter(r => r.kind === 'stay').map(r => r.city)).size
  const colors = useCityColors(journey)
  return (
    <header className="jr-hero">
      <div className="jr-hero-head">
        <div className="jr-hero-intro">
          {travel.description && <div className="jr-hero-lead"><MarkdownText text={travel.description} /></div>}
          <RouteSpan journey={journey} colors={colors} />
        </div>
        <TripCalendar start={travel.startDate} end={travel.endDate} days={journey.days} colors={colors.byDate} />
      </div>

      <div className="jr-facts">
        <FactGroup icon="calendar" title={t('Czas')}>
          <div className="jr-fact-big">
            <Figure value={days} label={tn(days, 'dzień', 'dni', 'dni')} />
            <Figure value={timer.nights} label={tn(timer.nights, 'noc', 'noce', 'nocy')} />
          </div>
          <FactRows rows={[
            [stays > 0, t('Miasta z noclegiem'), String(stays)],
            [timer.transitMinutes > 0, t('Łącznie w drodze'), formatMinutes(timer.transitMinutes)],
          ]} />
        </FactGroup>
        {timer.distanceKm > 0 && (
          <FactGroup icon="route" title={t('Droga')}>
            <div className="jr-fact-big"><Figure value={timer.distanceKm} label={t('km w drodze')} /></div>
            <FactRows rows={[
              [!!timer.longestLeg, t('Najdłuższy odcinek'), timer.longestLeg ? <>{timer.longestLeg.label} <em>{km(timer.longestLeg.km)}</em></> : null],
              [timer.flights > 0, t('Loty'), String(timer.flights)],
              [timer.rides > 0, t('Inne przejazdy'), String(timer.rides)],
            ]} />
          </FactGroup>
        )}
        {timer.costPln > 0 && (
          <FactGroup icon="wallet" title={t('Koszty')}>
            <div className="jr-fact-big"><Figure value={timer.costPln} label={t('łącznie')} format={plnShort} /></div>
            <FactRows rows={[
              [days > 0, t('Średnio na dzień'), plnShort(timer.costPln / days)],
              [!!timer.busiestDay && timer.maxDayCost > 0, t('Najdroższy dzień'), timer.busiestDay ? <>{formatDate(timer.busiestDay, 'd MMM')} <em>{plnShort(timer.maxDayCost)}</em></> : null],
              [timer.nights > 0 && timer.byCategory.stay > 0, t('Średnio za noc'), plnShort(timer.byCategory.stay / Math.max(timer.nights, 1))],
            ]} />
          </FactGroup>
        )}
        {(timer.photos + timer.activities + timer.purchases) > 0 && (
          <FactGroup icon="camera" title={t('Na miejscu')}>
            <div className="jr-fact-big">
              {timer.photos > 0
                ? <Figure value={timer.photos} label={t('zdjęć')} />
                : <Figure value={timer.activities || timer.purchases} label={timer.activities ? t('aktywności') : t('zakupów')} />}
            </div>
            <FactRows rows={[
              [timer.photos > 0 && timer.activities > 0, t('Aktywności'), String(timer.activities)],
              [timer.purchases > 0 && (timer.photos > 0 || timer.activities > 0), t('Zakupy'), String(timer.purchases)],
            ]} />
          </FactGroup>
        )}
      </div>

      <CostBar journey={journey} />
      
    </header>
  )
})

// ── day navigator ───────────────────────────────────────────────────────────

/** Where the day is spent: the night's stay, else the last city it touches. */
const dayCity = (d: JourneyDay): string => d.night?.stay.acc.city || d.cities[d.cities.length - 1]?.city || ''

/** Consecutive days in the same city → one band over the day strip. */
function cityBands(days: JourneyDay[]): Array<{ city: string; country?: string; from: number; span: number }> {
  const bands: Array<{ city: string; country?: string; from: number; span: number }> = []
  days.forEach((d, i) => {
    const city = d.inRange ? dayCity(d) : ''
    const last = bands[bands.length - 1]
    if (last && last.city === city) last.span++
    else bands.push({ city, country: d.cities.find(c => c.city === city)?.country ?? d.cities[0]?.country, from: i + 1, span: 1 })
  })
  return bands
}

const MOVE_KINDS = new Set(['flight', 'transport', 'car'])
const kShort = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(v)))

function DayNav({ days, active, max, onJump }: { days: JourneyDay[]; active: string | null; max: number; onJump: (date: string) => void }) {
  const listRef = useRef<HTMLDivElement>(null)
  const bands = useMemo(() => cityBands(days), [days])
  const activeIdx = days.findIndex(d => d.date === active)

  // keep the active day in view without yanking the page
  useEffect(() => {
    const list = listRef.current
    const chip = list?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!list || !chip) return
    const left = chip.offsetLeft - list.clientWidth / 2 + chip.clientWidth / 2
    list.scrollTo({ left, behavior: 'smooth' })
  }, [active])

  return (
    <nav className="jr-daynav" aria-label={t('Dni podróży')}>
      <div ref={listRef} className="jr-dn" style={{ '--n': days.length } as React.CSSProperties}>
        {bands.map((b, bi) => (
          <span key={b.from} className={`jr-dn-city${b.city ? '' : ' is-blank'}${bi % 2 ? ' is-alt' : ''}`} style={{ gridColumn: `${b.from} / span ${b.span}` }}>
            {b.city && (
              <>
                {b.country && <CountryFlag country={b.country} />}
                <span className="jr-dn-city-name">{b.city}</span>
                {b.span > 1 && <span className="jr-dn-city-len num">{b.span} {t('dni')}</span>}
              </>
            )}
          </span>
        ))}
        {days.map((d, i) => {
          const moves = d.items.filter(it => MOVE_KINDS.has(it.kind))
          const flies = moves.some(it => it.kind === 'flight')
          const stays = d.items.some(it => it.kind === 'checkin')
          const acts = d.items.filter(it => it.kind === 'activity' || it.kind === 'purchase').length
          const first = i === 0 || d.date.slice(5, 7) !== days[i - 1].date.slice(5, 7)
          const wd = new Date(`${d.date}T12:00:00`).getDay()
          const w = d.weather
          const parts = COST_CATEGORIES.map(c => ({ id: c.id, color: c.color, value: d.cost.byCategory[c.id] ?? 0 })).filter(p => p.value > 0)
          return (
            <button
              key={d.date}
              type="button"
              aria-current={active === d.date}
              className={`jr-dn-day${d.inRange ? '' : ' is-outside'}${d.items.length + d.photos.length === 0 ? ' is-empty' : ''}${wd === 0 || wd === 6 ? ' is-weekend' : ''}${first && i > 0 ? ' is-month' : ''}${activeIdx >= 0 && i < activeIdx ? ' is-past' : ''}`}
              style={{ gridColumn: i + 1, '--h': max > 0 ? d.cost.total / max : 0 } as React.CSSProperties}
              onClick={() => onJump(d.date)}
              title={[
                `${d.inRange ? `${t('Dzień {index} ·', { index: d.index })} ` : ''}${formatDate(d.date, 'EEEE, d MMMM')}`,
                d.cost.total ? t('Koszt: {total}', { total: plnShort(d.cost.total) }) : null,
                moves.length ? t('Przejazdy: {moves}', { moves: moves.length }) : null,
                acts ? t('Aktywności i zakupy: {acts}', { acts }) : null,
                d.photos.length ? t('Zdjęcia: {photos}', { photos: d.photos.length }) : null,
                w?.tempMax != null ? t('Pogoda: {tempMax}°{x}', { tempMax: Math.round(w.tempMax), x: w.description ? `, ${w.description}` : '' }) : null,
              ].filter(Boolean).join('\n')}
            >
              <span className="jr-dn-wd">{first ? formatDate(d.date, 'LLL') : formatDate(d.date, 'EEEEEE')}</span>
              <span className="jr-dn-n num">{Number(d.date.slice(8, 10))}</span>
              <span className="jr-dn-wx">
                {w && <WeatherIcon code={w.icon} size={16} />}
                {w?.tempMax != null && <span className="num">{Math.round(w.tempMax)}°</span>}
              </span>
              <span className="jr-dn-mark" aria-hidden="true">
                {flies && <AppIcon name="plane" size={11} />}
                {!flies && moves.length > 0 && <AppIcon name="route" size={11} />}
                {stays && <AppIcon name="key" size={11} />}
                {acts > 0 && <i className="is-act" />}
                {d.photos.length > 0 && <i className="is-photo" />}
              </span>
              <span className="jr-dn-amt num" aria-hidden="true">{d.cost.total > 0 ? kShort(d.cost.total) : ''}</span>
              <span className="jr-dn-cost" aria-hidden="true">
                {parts.map(p => <span key={p.id} style={{ flexGrow: p.value, background: p.color }} />)}
              </span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}

// ── one day ─────────────────────────────────────────────────────────────────

const DayPhotos = memo(function DayPhotos({ photos, onOpen, fill = false }: {
  photos: Photo[]
  onOpen: (id: string, ids: string[]) => void
  /** in the pinned side column the block takes the height left under the map and scrolls on its own */
  fill?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [cols, setCols] = useState(3)
  // as many ~160 px columns as fit — an uneven grid where every photo keeps
  // its own proportions (shortest-column fill keeps the columns level)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setCols(Math.max(1, Math.min(6, Math.round(el.clientWidth / 160))))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const columns = useMemo(() => masonryColumns(photos, cols), [photos, cols])
  if (!photos.length) return null
  const ids = photos.map(p => p.id)
  // past a few rows the block scrolls (styles cap the height)
  return (
    <div ref={ref} className={`jr-photos jr-photos--masonry${fill ? ' is-fill' : photos.length > 9 ? ' is-scroll' : ''}`}>
      {columns.map((column, i) => (
        <div key={i} className="jr-photos-col">
          {column.map(p => (
            <button key={p.id} type="button" className="jr-photo" onClick={() => onOpen(p.id, ids)}
              style={knownAspect(p) ? { aspectRatio: String(knownAspect(p)) } : undefined}
              aria-label={p.description || p.location || t('Zdjęcie')}>
              <QueuedImage src={imgUrl(p.thumbnailPath || p.imagePath)} alt="" decoding="async" />
              <VideoMark photo={p} />
            </button>
          ))}
        </div>
      ))}
    </div>
  )
})

/** Runs of consecutive empty days in the same place collapse into one row. */
function groupEmptyDays(days: JourneyDay[]): { day: JourneyDay; until?: JourneyDay; merged?: string[] }[] {
  const isBlank = (d: JourneyDay) => d.items.length === 0 && d.photos.length === 0 && !d.night
  const place = (d: JourneyDay) => `${d.inRange}|${d.cities.map(c => c.city).join('>')}`
  const out: { day: JourneyDay; until?: JourneyDay; merged?: string[] }[] = []
  for (const d of days) {
    const last = out[out.length - 1]
    if (last && isBlank(d) && isBlank(last.day) && place(d) === place(last.day)) {
      last.until = d
      ;(last.merged ??= []).push(d.date)
    } else out.push({ day: d })
  }
  return out
}

const DayRail = memo(function DayRail({ day, until }: { day: JourneyDay; until?: JourneyDay }) {
  const w = day.weather
  const parts = COST_CATEGORIES.map(c => ({ ...c, value: day.cost.byCategory[c.id] })).filter(p => p.value > 0)
  const counts = {
    move: day.items.filter(i => i.kind === 'flight' || i.kind === 'transport' || i.kind === 'car').length,
    acts: day.items.filter(i => i.kind === 'activity').length,
    buys: day.items.filter(i => i.kind === 'purchase').length,
  }
  return (
    <aside className="jr-rail">
      {day.inRange ? (
        <div className="jr-rail-head">
          <span className="jr-rail-label">{t('Dzień')}</span>
          <span className="jr-rail-num num">{String(day.index).padStart(2, '0')}{until && <>–{String(until.index).padStart(2, '0')}</>}</span>
        </div>
      ) : (
        <div className="jr-rail-head is-outside">
          <span className="jr-rail-outside">{day.index < 1 ? t('Przed podróżą') : t('Po podróży')}</span>
          {day.index < 1 && (
            <span className="jr-rail-label num">{1 - day.index} {tn(1 - day.index, 'dzień', 'dni', 'dni')} {t('przed wyjazdem')}</span>
          )}
        </div>
      )}
      <time className="jr-rail-date" dateTime={day.date}>
        <span>{formatDate(day.date, 'EEEE')}{until && ` – ${formatDate(until.date, 'EEEE')}`}</span>
        {until
          ? (day.date.slice(0, 7) === until.date.slice(0, 7)
            ? `${formatDate(day.date, 'd')}–${formatDate(until.date, 'd MMMM yyyy')}`
            : `${formatDate(day.date, 'd MMMM')} – ${formatDate(until.date, 'd MMMM yyyy')}`)
          : formatDate(day.date, 'd MMMM yyyy')}
      </time>
      {day.cities.length > 0 && (
        <p className="jr-rail-place">
          <CountryFlag country={day.cities[0].country} />
          {[...new Set(day.cities.map(c => c.city))].join(' → ')}
        </p>
      )}
      {w && (
        <p className="jr-rail-weather">
          <WeatherIcon code={w.icon} size={26} />
          {w.tempMax != null && <strong className="num">{Math.round(w.tempMax)}°</strong>}
          {w.tempMin != null && <span className="num">/ {Math.round(w.tempMin)}°</span>}
          {w.description && <em>{w.description}</em>}
        </p>
      )}
      {day.cost.total > 0 && (
        <div className="jr-rail-cost">
          <span>{t('Koszt dnia')}{day.cost.stayShare > 0 ? ` ${t('z noclegiem')}` : ''}</span>
          <strong className="num">{plnShort(day.cost.total)}{day.hasUnconverted ? '*' : ''}</strong>
          <span className="jr-rail-costbar">
            {parts.map(p => <i key={p.id} style={{ '--w': p.value / day.cost.total, '--c': p.color } as React.CSSProperties} title={`${p.label}: ${plnShort(p.value)}`} />)}
          </span>
        </div>
      )}
      {day.transit.legs > 0 && (day.transit.km > 0 || day.transit.minutes > 0) && (
        <p className="jr-rail-transit">
          <AppIcon name="route" size={14} />
          {day.transit.km > 0 && <strong className="num">{km(day.transit.km)}</strong>}
          {day.transit.minutes > 0 && <span className="num">{formatMinutes(day.transit.minutes)} {t('w drodze')}</span>}
        </p>
      )}
      <ul className="jr-rail-counts">
        {counts.move > 0 && <li><AppIcon name="route" size={13} /> {pluralize(counts.move, 'przejazd', 'przejazdy', 'przejazdów')}</li>}
        {counts.acts > 0 && <li><AppIcon name="attraction" size={13} /> {pluralize(counts.acts, 'aktywność', 'aktywności', 'aktywności')}</li>}
        {counts.buys > 0 && <li><AppIcon name="gift" size={13} /> {pluralize(counts.buys, 'zakup', 'zakupy', 'zakupów')}</li>}
        {day.photos.length > 0 && <li><AppIcon name="camera" size={13} /> {pluralize(day.photos.length, 'zdjęcie', 'zdjęcia', 'zdjęć')}</li>}
      </ul>
    </aside>
  )
})

const ItemView = memo(function ItemView({ item, photosById, gps, onOpen, onOpenPhoto, onOpenImage }: {
  item: JourneyItem
  gps: GpsIndex
  photosById: Map<string, Photo>
  onOpen: (entity: OpenEntity) => void
  onOpenPhoto: (id: string, ids: string[]) => void
  onOpenImage: (src: string) => void
}) {
  switch (item.kind) {
    case 'flight': return <FlightPass item={item} gps={gps.get(item.id)} photosById={photosById} onOpenPhoto={onOpenPhoto} onOpen={() => onOpen({ kind: 'transport', record: { ...item.flight, type: 'flight' } })} />
    case 'transport': return <RideTicket item={item} gps={gps.get(item.id)} photosById={photosById} onOpenPhoto={onOpenPhoto} onOpen={() => onOpen({ kind: 'transport', record: item.ride })} />
    case 'car': return <CarStrip item={item} gps={gps.get(item.id)} photosById={photosById} onOpenPhoto={onOpenPhoto} onOpen={() => onOpen({ kind: 'transport', record: { ...item.car, type: 'car' } })} />
    case 'checkin': return <StayCard item={item} onOpenPhoto={onOpenImage} photosById={photosById} onOpenTripPhoto={onOpenPhoto} onOpen={() => onOpen({ kind: 'accommodation', record: item.stay.acc })} />
    case 'checkout': return <CheckoutRow item={item} />
    case 'arrival': return <ArrivalRow item={item} />
    case 'activity': return <ActivityCard item={item} photosById={photosById} onOpenPhoto={onOpenPhoto} onOpen={() => onOpen({ kind: 'activity', record: { ...item.item, photoItems: (item.item.photos ?? []).map(ref => photosById.get(ref)).filter(Boolean) } })} />
    case 'purchase': return <PurchaseReceipt item={item} photosById={photosById} onOpenPhoto={onOpenPhoto} onOpen={() => onOpen({ kind: 'purchase', record: item.item })} />
  }
})

const SLIM = new Set(['checkout', 'arrival'])

/** What sits on the spine next to an item: its kind, in its cost colour. */
function itemMarker(item: JourneyItem): { icon: React.ReactNode; cat: string; label: string } {
  switch (item.kind) {
    case 'flight': return { icon: <AppIcon name="plane" size={14} />, cat: 'transport', label: t('Lot') }
    case 'transport': {
      const Icon = getTransportIcon(item.mode)
      return { icon: <Icon size={14} />, cat: 'transport', label: t('Przejazd') }
    }
    case 'car': return { icon: <AppIcon name="car" size={14} />, cat: 'transport', label: t('Samochód') }
    case 'checkin': return { icon: <AppIcon name="bed" size={14} />, cat: 'stay', label: t('Zameldowanie') }
    case 'checkout': return { icon: <AppIcon name="logout" size={13} />, cat: 'stay', label: t('Wymeldowanie') }
    case 'arrival': return { icon: <AppIcon name="pin" size={13} />, cat: 'other', label: t('Przyjazd') }
    case 'activity': return item.category === 'food'
      ? { icon: <AppIcon name="food" size={14} />, cat: 'food', label: t('Jedzenie') }
      : { icon: <AppIcon name="attraction" size={14} />, cat: 'activity', label: t('Aktywność') }
    case 'purchase': return item.category === 'food'
      ? { icon: <AppIcon name="food" size={14} />, cat: 'food', label: t('Jedzenie') }
      : { icon: <AppIcon name="gift" size={14} />, cat: 'shopping', label: t('Zakup') }
  }
}

function ItemMarker({ item }: { item: JourneyItem }) {
  const m = itemMarker(item)
  return (
    <span className={`jr-item-marker is-${item.kind}`} style={{ '--c': `var(--cat-${m.cat})` } as React.CSSProperties} title={m.label} aria-hidden="true">
      {m.icon}
    </span>
  )
}

const PIN = { stay: '#2c64a8', activity: '#b7791f', food: '#3e8a46', shopping: '#8a4fb5' }

/** Everything that happened on a day on one map: every leg (GPS track or
 *  line), each activity / purchase with coordinates and the place you slept. */
function dayMapData(day: JourneyDay, gps: GpsIndex, ends: EndsIndex, onOpenPhoto?: (id: string, ids: string[]) => void) {
  const layers: MapLayer[] = []
  const pins: MapPin[] = []
  for (const it of day.items) {
    if (it.kind === 'flight') {
      const a = toLatLng(it.flight.from?.coordinates) ?? ends.get(it.id)?.[0]
      const b = toLatLng(it.flight.to?.coordinates) ?? ends.get(it.id)?.[1]
      const track = gps.get(it.id)
      if (track && track.length > 1) layers.push({ id: it.id, points: track, color: TRANSPORT_CONFIG.flight.color })
      else if (a && b) layers.push({ id: it.id, points: greatCircle(a, b), color: TRANSPORT_CONFIG.flight.color })
    } else if (it.kind === 'transport' || it.kind === 'car') {
      const rec = it.kind === 'car' ? it.car : it.ride
      const color = (TRANSPORT_CONFIG[it.kind === 'car' ? 'car' : it.mode] ?? TRANSPORT_CONFIG.other).color
      const track = gps.get(it.id)
      const a = toLatLng(rec.fromCoordinates) ?? ends.get(it.id)?.[0]
      const b = toLatLng(rec.toCoordinates) ?? ends.get(it.id)?.[1]
      if (track && track.length > 1) layers.push({ id: it.id, points: track, color })
      else if (a && b) layers.push({ id: it.id, points: [a, b], color, dashed: true })
    } else if (it.kind === 'activity' || it.kind === 'purchase') {
      const at = toLatLng(it.item.coordinates)
      if (at) pins.push({ id: it.id, at, color: it.kind === 'purchase' ? PIN.shopping : it.category === 'food' ? PIN.food : PIN.activity })
    } else if (it.kind === 'checkin') {
      const at = toLatLng(it.stay.acc.coordinates)
      if (at) pins.push({ id: it.id, at, color: PIN.stay })
    }
  }
  const sleep = day.night ? toLatLng(day.night.stay.acc.coordinates) : null
  if (sleep && !pins.some(p => p.at[0] === sleep[0] && p.at[1] === sleep[1])) pins.push({ at: sleep, color: PIN.stay })
  // photos taken where they have a position — as thumbnails, clickable into the lightbox
  const ids = day.photos.map(p => p.id)
  for (const ph of day.photos) {
    const at = toLatLng(ph.coordinates)
    const src = imgUrl(ph.thumbnailPath || ph.imagePath)
    if (at && src) pins.push({ id: `photo-${ph.id}`, at, color: '#fff', image: src, onClick: onOpenPhoto ? () => onOpenPhoto(ph.id, ids) : undefined })
  }
  return { layers, pins, any: layers.length + pins.length > 0, ids: new Set([...layers.map(l => l.id), ...pins.map(p => p.id)]) }
}

const Day = memo(function Day({ day, until, merged, photosById, gps, ends, onOpen, onOpenPhoto, onOpenImage, noMap = false }: {
  day: JourneyDay
  /** the travel tab shows one pinned map beside the feed instead of a map per day */
  noMap?: boolean
  /** last day of a run of identical empty days shown as one */
  until?: JourneyDay
  merged?: string[]
  photosById: Map<string, Photo>
  gps: GpsIndex
  ends: EndsIndex
  onOpen: (entity: OpenEntity) => void
  onOpenPhoto: (id: string, ids: string[]) => void
  onOpenImage: (src: string) => void
}) {
  const empty = day.items.length === 0 && day.photos.length === 0
  const map = useMemo(() => dayMapData(day, gps, ends, onOpenPhoto), [day, gps, ends, onOpenPhoto])
  // hovering / focusing an item highlights it on the day map
  const [hoverId, setHoverId] = useState<string | null>(null)
  // with the pinned side column both the map and the photos live there
  const showMap = map.any && !noMap
  const hasAside = showMap || (!noMap && day.loose.length > 0)
  return (
    <section className={`jr-day${day.inRange ? '' : ' is-outside'}${empty && !day.night ? ' is-empty' : ''}${hasAside ? ' has-aside' : ''}`} id={`day-${day.date}`} data-date={day.date} aria-label={formatDate(day.date, 'EEEE, d MMMM yyyy')}>
      <span className="jr-node" aria-hidden="true" />
      {merged?.map(d => <span key={d} id={`day-${d}`} aria-hidden="true" />)}
      <DayRail day={day} until={until} />
      <div className="jr-day-body">
        {empty && <p className="jr-day-empty">{until ? t('Te dni nie mają zapisanych wydarzeń.') : t('Ten dzień nie ma zapisanych wydarzeń.')}</p>}
        <ol className="jr-items">
          {day.items.map(item => (
            <li
              key={item.id}
              className={`jr-item is-${item.kind}${SLIM.has(item.kind) ? ' is-slim' : ''}${item.time ? '' : ' is-untimed'}${hoverId === item.id ? ' is-hovered' : ''}`}
              onMouseEnter={() => map.ids.has(item.id) && setHoverId(item.id)}
              onMouseLeave={() => setHoverId(null)}
              onFocusCapture={() => map.ids.has(item.id) && setHoverId(item.id)}
              onBlurCapture={() => setHoverId(null)}
            >
              <ItemMarker item={item} />
              {item.time && <span className="jr-item-time num">{item.time}</span>}
              {/* one malformed record must not take the whole journey down */}
              <ErrorBoundary fallback={<p className="jr-item-error">{t('Nie udało się wyświetlić tego wpisu.')}</p>}>
                <ItemView item={item} photosById={photosById} gps={gps} onOpen={onOpen} onOpenPhoto={onOpenPhoto} onOpenImage={onOpenImage} />
              </ErrorBoundary>
            </li>
          ))}
        </ol>
        {day.night && (
          <div className="jr-night">
            <AppIcon name="moon-stars" size={18} />
            <div>
              <span>{t('Noc')} {day.night.nightNo} z {day.night.stay.nights}</span>
              <strong>{day.night.stay.acc.name}</strong>
              {day.night.stay.acc.city && <em>{day.night.stay.acc.city}</em>}
            </div>
            {day.night.stay.perNightPln != null && day.night.stay.perNightPln > 0 && (
              <span className="jr-night-cost num">{plnShort(day.night.stay.perNightPln)}</span>
            )}
          </div>
        )}
      </div>
      {hasAside && (
        <aside className="jr-day-aside" aria-label={t('Mapa i zdjęcia dnia')}>
        {showMap && (
          <figure className="jr-daymap">
            <figcaption className="jr-daymap-legend">
                {map.layers.length > 0 && <i style={{ '--c': 'var(--cat-transport)' } as React.CSSProperties}>{t('trasy')}</i>}
                {map.pins.some(p => p.color === PIN.stay) && <i style={{ '--c': PIN.stay } as React.CSSProperties}>{t('nocleg')}</i>}
                {map.pins.some(p => p.color === PIN.activity || p.color === PIN.food) && <i style={{ '--c': PIN.activity } as React.CSSProperties}>{t('aktywności')}</i>}
                {map.pins.some(p => p.color === PIN.shopping) && <i style={{ '--c': PIN.shopping } as React.CSSProperties}>{t('zakupy')}</i>}
                {map.pins.some(p => p.image) && <i style={{ '--c': 'var(--ink-4)' } as React.CSSProperties}>{t('zdjęcia')}</i>}
            </figcaption>
            <RouteMap layers={map.layers} pins={map.pins} activeId={hoverId} className="jr-daymap-map" />
          </figure>
        )}
        {!noMap && <DayPhotos photos={day.loose} onOpen={onOpenPhoto} />}
        </aside>
      )}
    </section>
  )
})

// ── one pinned map beside the feed (travel tab) ─────────────────────────────

function SideMap({ journey, active, gps, ends, open, onToggle, onOpenPhoto }: {
  journey: Journey; active: string | null; gps: GpsIndex; ends: EndsIndex; open: boolean; onToggle: () => void; onOpenPhoto: (id: string, ids: string[]) => void
}) {
  const day = journey.days.find(d => d.date === active) ?? journey.days.find(d => d.items.length > 0) ?? journey.days[0]
  const map = useMemo(() => (day ? dayMapData(day, gps, ends, onOpenPhoto) : null), [day, gps, ends, onOpenPhoto])
  return (
    <aside className="jr-side" aria-label={t('Mapa dnia')}>
      <div className="jr-side-sticky">
        {/* the toggle sits on the map; with the map folded away it is all that is left of it */}
        {!open && (
          <button type="button" className="jr-side-toggle is-folded" onClick={onToggle} aria-expanded={false} title={t('Pokaż mapę')}>
            <AppIcon name="map" size={14} />{t('Pokaż mapę')}
          </button>
        )}
        {open && (map?.any ? (
          <figure className="jr-daymap">
            <button type="button" className="jr-side-toggle is-on-map" onClick={onToggle} aria-expanded title={t('Ukryj mapę')}>
              <AppIcon name="eye-off" size={14} />{t('Ukryj mapę')}
            </button>
            <figcaption className="jr-daymap-legend">
              {map.layers.length > 0 && <i style={{ '--c': 'var(--cat-transport)' } as React.CSSProperties}>{t('trasy')}</i>}
              {map.pins.some(p => p.color === PIN.stay) && <i style={{ '--c': PIN.stay } as React.CSSProperties}>{t('nocleg')}</i>}
              {map.pins.some(p => p.color === PIN.activity || p.color === PIN.food) && <i style={{ '--c': PIN.activity } as React.CSSProperties}>{t('aktywności')}</i>}
              {map.pins.some(p => p.color === PIN.shopping) && <i style={{ '--c': PIN.shopping } as React.CSSProperties}>{t('zakupy')}</i>}
              {map.pins.some(p => p.image) && <i style={{ '--c': 'var(--ink-4)' } as React.CSSProperties}>{t('zdjęcia')}</i>}
            </figcaption>
            <RouteMap layers={map.layers} pins={map.pins} className="jr-daymap-map" />
          </figure>
        ) : (
          <div className="jr-side-empty">
            <button type="button" className="jr-side-toggle is-on-map" onClick={onToggle} aria-expanded title={t('Ukryj mapę')}>
              <AppIcon name="eye-off" size={14} />{t('Ukryj mapę')}
            </button>
            {t('Ten dzień nie ma nic do pokazania na mapie.')}
          </div>
        ))}
        {day && day.loose.length > 0 && (
          <section className="jr-side-photos" aria-label={t('Zdjęcia dnia')}>
            <DayPhotos key={day.date} photos={day.loose} onOpen={onOpenPhoto} fill />
          </section>
        )}
      </div>
    </aside>
  )
}

// ── closing receipt ─────────────────────────────────────────────────────────

function TripReceipt({ travel, journey }: { travel: Travel; journey: Journey }) {
  const timer = journey.totals
  if (timer.costPln <= 0) return null
  const days = journey.days.filter(d => d.cost.total > 0)
  const inRange = journey.days.filter(d => d.inRange).length || journey.days.length
  return (
    <section className="jr-receipt-final" aria-label={t('Rachunek podróży')}>
      <div className="jr-paper">
        <header>
          <AppIcon name="receipt" size={22} />
          <h2>{t('Rachunek podróży')}</h2>
          <p>{travel.name}</p>
        </header>
        <table>
          <tbody>
            {days.map(d => (
              <tr key={d.date}>
                <td className="num">{d.inRange ? t('Dz. {index}', { index: d.index }) : '—'}</td>
                <td>{formatDate(d.date, 'd MMM')}{d.cities[0] ? `, ${d.cities[0].city}` : ''}</td>
                <td className="num">{plnShort(d.cost.total)}{d.hasUnconverted ? '*' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <hr />
        <table className="jr-paper-cats">
          <tbody>
            {COST_CATEGORIES.filter(c => timer.byCategory[c.id] > 0).map(c => (
              <tr key={c.id}>
                <td>{c.label}</td>
                <td className="num">{plnShort(timer.byCategory[c.id])}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="jr-paper-total">
          <span>{t('Razem')}</span>
          <strong className="num">{formatCurrency(Math.round(timer.costPln))}</strong>
        </div>
        <dl className="jr-paper-avgs">
          <div><dt>{t('Na dzień')}</dt><dd className="num">{plnShort(timer.costPln / inRange)}</dd></div>
          {timer.nights > 0 && <div><dt>{t('Nocleg / noc')}</dt><dd className="num">{plnShort(timer.byCategory.stay / timer.nights)}</dd></div>}
          {timer.distanceKm > 0 && <div><dt>{t('Transport / km')}</dt><dd className="num">{(timer.byCategory.transport / timer.distanceKm).toLocaleString(locale, { maximumFractionDigits: 2 })} {MAIN}</dd></div>}
        </dl>
        {journey.days.some(d => d.hasUnconverted) && (
          <p className="jr-paper-note">{t('* część pozycji w obcej walucie nie ma przeliczenia na {currency} i nie weszła do sumy.', { currency: MAIN })}</p>
        )}
      </div>
    </section>
  )
}

// ── main ────────────────────────────────────────────────────────────────────

/** `stream` = one travel inside the continuous /journey timeline: smaller
 *  hero, no closing receipt (the hero already carries the totals). */
/** Loads one travel's records and lays them out day by day — shared by the view and the standalone hero. */
function useJourney(travelId: string) {
  const travelQ = useQuery<Travel>({ queryKey: queryKeys.travels.detail(travelId), queryFn: () => travelsApi.get(travelId) })
  const transportQ = useQuery<{ flights: Flight[]; carTrips: CarTrip[]; other: OtherTransport[] }>({
    queryKey: queryKeys.travels.transport(travelId), queryFn: () => travelsApi.transport(travelId),
  })
  const itemsQ = useQuery<ExpenseItem[]>({ queryKey: queryKeys.travels.expenseItems(travelId), queryFn: () => travelsApi.expenseItems(travelId) })
  const photosQ = useQuery<Photo[]>({ queryKey: queryKeys.travels.photos(travelId), queryFn: () => travelsApi.photos(travelId) })
  const weatherQ = useQuery<WeatherDay[]>({
    queryKey: queryKeys.weather.travel(travelId), queryFn: () => weatherApi.travel(travelId), staleTime: 60 * 60 * 1000, retry: 0,
  })

  const loading = travelQ.isLoading || transportQ.isLoading || itemsQ.isLoading

  const journey = useMemo(() => {
    if (!travelQ.data) return null
    return buildJourney({
      travel: travelQ.data,
      flights: transportQ.data?.flights ?? [],
      carTrips: transportQ.data?.carTrips ?? [],
      other: transportQ.data?.other ?? [],
      expenseItems: Array.isArray(itemsQ.data) ? itemsQ.data : [],
      photos: Array.isArray(photosQ.data) ? photosQ.data : [],
      weather: Array.isArray(weatherQ.data) ? weatherQ.data : [],
    })
  }, [travelQ.data, transportQ.data, itemsQ.data, photosQ.data, weatherQ.data])

  return { travelQ, photosQ, loading, journey }
}

/** The collapsible trip summary (route, calendar, figures, cost bar) on its own — the travel's Przegląd tab. */
export function JourneyHero({ travelId }: { travelId: string }) {
  const { travelQ, journey } = useJourney(travelId)
  if (!travelQ.data || !journey) return null
  return <div className="jr jr--hero-only"><Hero travel={travelQ.data} journey={journey} /></div>
}

/** `hero={false}` leaves the trip summary out — a travel's Oś czasu tab shows it in Przegląd instead. */
export default function JourneyView({ travelId, variant = 'full', hero = true, dayNav = true, sideMap = false }: { travelId: string; variant?: 'full' | 'stream'; hero?: boolean; dayNav?: boolean; sideMap?: boolean }) {
  const [mapOpen, toggleMap] = useStoredToggle('jr-side-map')
  const openLightbox = useUIStore(s => s.openLightbox)
  const [image, setImage] = useState<string | null>(null)
  const openEntity = useEntityModal(st => st.openEntity)
  const [active, setActive] = useState<string | null>(null)
  const feedRef = useRef<HTMLDivElement>(null)
  // the pinned day header and side column start under the pinned day strip, whose height depends on the trip
  const rootRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = rootRef.current
    const nav = root?.querySelector<HTMLElement>(':scope > .jr-daynav')
    if (!root || !nav) return
    const set = () => root.style.setProperty('--dn-h', `${nav.offsetHeight}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(nav)
    return () => ro.disconnect()
  })
  const fillRef = useRef<HTMLSpanElement>(null)

  const { travelQ, photosQ, loading, journey } = useJourney(travelId)
  const travelName = travelQ.data?.name
  const openItem = useCallback((entity: OpenEntity) => openEntity({ ...entity, travelId, travelName }), [openEntity, travelId, travelName])

  type MapRow = { id: string; hasGPS?: boolean; gpsCoordinates?: LatLng[]; fromCoordinates?: unknown; toCoordinates?: unknown; from?: unknown; to?: unknown }
  const mapQ = useQuery<{ flights?: MapRow[]; carTrips?: MapRow[]; otherTransports?: MapRow[] }>({
    queryKey: queryKeys.map.travel(travelId), queryFn: () => mapApi.travel(travelId), staleTime: 10 * 60 * 1000,
  })
  const gps = useMemo<GpsIndex>(() => {
    const index: GpsIndex = new Map()
    const add = (prefix: string, rows?: MapRow[]) => {
      for (const r of rows ?? []) {
        if (r.hasGPS && Array.isArray(r.gpsCoordinates) && r.gpsCoordinates.length > 1) index.set(`${prefix}-${r.id}`, r.gpsCoordinates)
      }
    }
    add('flight', mapQ.data?.flights)
    add('car', mapQ.data?.carTrips)
    add('ride', mapQ.data?.otherTransports)
    return index
  }, [mapQ.data])
  const ends = useMemo<EndsIndex>(() => {
    const index: EndsIndex = new Map()
    const add = (prefix: string, rows: MapRow[] | undefined, pick: (r: MapRow) => [unknown, unknown]) => {
      for (const r of rows ?? []) {
        const [from, to] = pick(r)
        const a = toLatLng(from), b = toLatLng(to)
        if (a && b) index.set(`${prefix}-${r.id}`, [a, b])
      }
    }
    const place = (v: unknown) => (v && typeof v === 'object' && 'coordinates' in v ? (v as { coordinates?: unknown }).coordinates : null)
    add('flight', mapQ.data?.flights, r => [place(r.from), place(r.to)])
    add('car', mapQ.data?.carTrips, r => [r.fromCoordinates, r.toCoordinates])
    add('ride', mapQ.data?.otherTransports, r => [r.fromCoordinates, r.toCoordinates])
    return index
  }, [mapQ.data])

  const photosById = useMemo(() => new Map((photosQ.data ?? []).map(p => [p.id, p])), [photosQ.data])

  // scroll-spy: the day whose top crossed the upper third is "active"
  useEffect(() => {
    const feed = feedRef.current
    if (!feed || !journey) return
    const sections = [...feed.querySelectorAll<HTMLElement>('.jr-day')]
    const io = new IntersectionObserver(entries => {
      const visible = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (visible[0]) setActive((visible[0].target as HTMLElement).dataset.date ?? null)
    }, { rootMargin: '-28% 0px -62% 0px' })
    sections.forEach(s => io.observe(s))
    return () => io.disconnect()
  }, [journey])

  // spine fill follows the reading position (rAF-throttled, no React re-render)
  useEffect(() => {
    const feed = feedRef.current
    if (!feed || !journey) return
    const scroller = scrollParent(feed)
    let frame = 0
    let lastP = -1
    const days = [...feed.querySelectorAll<HTMLElement>('.jr-day')]
    const passed = days.map(() => false)
    const update = () => {
      frame = 0
      const rect = feed.getBoundingClientRect()
      const probe = window.innerHeight * 0.38
      const p = Math.min(1, Math.max(0, (probe - rect.top) / Math.max(1, rect.height)))
      // a feed wholly above or below the probe only needs its state set once
      if (p === lastP && (p === 0 || p === 1)) return
      lastP = p
      if (fillRef.current) fillRef.current.style.transform = `scaleY(${p})`
      feed.style.setProperty('--progress', String(p))
      // read every position first, then write — interleaving forces a reflow per day
      const tops = p === 0 || p === 1 ? null : days.map(d => d.getBoundingClientRect().top)
      days.forEach((d, i) => {
        const next = tops ? tops[i] < probe : p === 1
        if (next !== passed[i]) { passed[i] = next; d.classList.toggle('is-passed', next) }
      })
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    scroller.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [journey])

  const jump = useCallback((date: string) => {
    document.getElementById(`day-${date}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  useEffect(() => {
    if (!image) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setImage(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [image])

  if (loading) {
    return (
      <div className="jr jr-loading" aria-busy="true">
        <div className="skeleton" style={{ height: 300, borderRadius: 18 }} />
        <div className="skeleton" style={{ height: 64 }} />
        {[0, 1].map(i => <div key={i} className="skeleton" style={{ height: 260 }} />)}
      </div>
    )
  }

  if (!travelQ.data || !journey) {
    return <EmptyState icon={() => <AppIcon name="route" size={28} />} title={t('Nie udało się wczytać podróży')} description={t('Odśwież stronę albo wybierz inną podróż.')} />
  }

  const travel = travelQ.data
  const hasContent = journey.days.some(d => d.items.length || d.photos.length)

  return (
    <div ref={rootRef} className={variant === 'stream' ? 'jr jr--stream' : 'jr'}>
      {hero && <Hero travel={travel} journey={journey} />}

      {dayNav && journey.days.length > 0 && <DayNav days={journey.days} active={active} max={journey.totals.maxDayCost} onJump={jump} />}

      {!hasContent ? (
        <EmptyState
          icon={() => <AppIcon name="route" size={28} />}
          title={t('Ta podróż nie ma jeszcze zapisanych wydarzeń')}
          description={t('Dodaj loty, noclegi, aktywności lub zdjęcia w edytorze — pojawią się tu dzień po dniu.')}
        />
      ) : (
        <div className={sideMap ? `jr-cols${mapOpen ? '' : ' is-map-hidden'}` : 'jr-cols-off'}>
        <div className={`jr-feed${sideMap ? ' is-sidemap' : ''}`} ref={feedRef}>
          <span className="jr-spine" aria-hidden="true"><span ref={fillRef} className="jr-spine-fill" /></span>
          {groupEmptyDays(journey.days).map(({ day, until, merged }) => (
            <Day
              key={day.date}
              day={day}
              until={until}
              merged={merged}
              photosById={photosById}
              gps={gps}
              ends={ends}
              onOpen={openItem}
              onOpenPhoto={openLightbox}
              onOpenImage={setImage}
              noMap={sideMap}
            />
          ))}
        </div>
        {sideMap && <SideMap journey={journey} active={active} gps={gps} ends={ends} open={mapOpen} onToggle={toggleMap} onOpenPhoto={openLightbox} />}
        </div>
      )}

      {variant === 'full' && <TripReceipt travel={travel} journey={journey} />}

      {image && (
        <div className="jr-viewer" role="dialog" aria-label={t('Podgląd zdjęcia')} onClick={() => setImage(null)}>
          <img src={image} alt="" />
          <button type="button" className="jr-viewer-close" aria-label={t('Zamknij')}><AppIcon name="close" size={18} /></button>
        </div>
      )}
    </div>
  )
}

