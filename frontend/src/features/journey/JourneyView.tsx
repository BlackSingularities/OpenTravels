import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { weatherApi } from '../../api/index'
import { queryKeys } from '../../config/queryKeys'
import { useUIStore } from '../../stores/uiStore'
import { formatCurrency, formatDate, pluralize } from '../../utils/formatters'
import { getTransportIcon } from '../../utils/transportIcons'
import { useCountUp } from '../../hooks/useCountUp'
import { TransportModal } from '../../components/transport/TransportModal'
import AppIcon from '../../components/icons/AppIcon'
import WeatherIcon from '../../components/icons/WeatherIcon'
import CountryFlag from '../../components/ui/CountryFlag'
import EmptyState from '../../components/ui/EmptyState'
import MarkdownText from '../../components/ui/MarkdownText'
import { imgUrl } from '../../utils/imageUrl'
import type { CarTrip, ExpenseItem, Flight, OtherTransport, Photo, Travel } from '../../types'
import {
  buildJourney, COST_CATEGORIES, type Journey, type JourneyDay, type JourneyItem, type WeatherDay,
} from './buildJourney'
import { ActivityCard, ArrivalRow, CarStrip, CheckoutRow, FlightPass, PurchaseReceipt, RideTicket, StayCard } from './tickets'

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
      <dd className="num">{format ? format(v) : Math.round(v).toLocaleString('pl-PL')}</dd>
      <dt>{label}</dt>
    </div>
  )
}

function RouteRibbon({ journey }: { journey: Journey }) {
  if (journey.route.length < 2) return null
  return (
    <ol className="jr-route" aria-label="Trasa podróży">
      {journey.route.map((stop, i) => {
        const Icon = stop.via ? getTransportIcon(stop.via) : null
        return (
          <li key={`${stop.city}-${i}`} className={`jr-route-stop is-${stop.kind}`} style={{ '--i': i } as React.CSSProperties}>
            {i > 0 && (
              <span className="jr-route-leg" aria-hidden="true">
                {Icon && <span className="jr-route-mode"><Icon size={13} /></span>}
              </span>
            )}
            <span className="jr-route-dot" aria-hidden="true" />
            <span className="jr-route-city">
              {stop.country && <CountryFlag country={stop.country} />}
              {stop.city}
            </span>
            <span className="jr-route-meta">
              {stop.kind === 'origin' ? 'start' : stop.kind === 'end' ? 'powrót' : stop.nights ? pluralize(stop.nights, 'noc', 'noce', 'nocy') : 'przejazdem'}
            </span>
          </li>
        )
      })}
    </ol>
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

function Hero({ travel, journey }: { travel: Travel; journey: Journey }) {
  const days = journey.days.filter(d => d.inRange).length || journey.days.length
  const t = journey.totals
  return (
    <header className="jr-hero">
      <div className="jr-hero-top">
        <span className="jr-hero-flags">
          {(travel.countries ?? []).map(c => <span key={c}><CountryFlag country={c} /> {c}</span>)}
        </span>
        <span className="jr-hero-dates num">
          {formatDate(travel.startDate, 'd MMMM')} – {formatDate(travel.endDate, 'd MMMM yyyy')}
        </span>
      </div>
      <h1 className="jr-hero-title">{travel.name}</h1>
      {travel.description && <div className="jr-hero-lead"><MarkdownText text={travel.description} /></div>}

      <RouteRibbon journey={journey} />

      <dl className="jr-figures">
        <Figure value={days} label={days === 1 ? 'dzień' : 'dni'} />
        <Figure value={t.nights} label="nocy" />
        {t.distanceKm > 0 && <Figure value={t.distanceKm} label="km w drodze" />}
        {t.costPln > 0 && <Figure value={t.costPln} label="koszt całkowity" format={plnShort} />}
        {t.costPln > 0 && days > 0 && <Figure value={t.costPln / days} label="średnio na dzień" format={plnShort} />}
        {t.photos > 0 && <Figure value={t.photos} label="zdjęć" />}
      </dl>

      <CostBar journey={journey} />
    </header>
  )
}

// ── day navigator ───────────────────────────────────────────────────────────

function DayNav({ days, active, max, onJump }: { days: JourneyDay[]; active: string | null; max: number; onJump: (date: string) => void }) {
  const listRef = useRef<HTMLOListElement>(null)

  // keep the active chip in view without yanking the page
  useEffect(() => {
    const list = listRef.current
    const chip = list?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!list || !chip) return
    const left = chip.offsetLeft - list.clientWidth / 2 + chip.clientWidth / 2
    list.scrollTo({ left, behavior: 'smooth' })
  }, [active])

  return (
    <nav className="jr-daynav" aria-label="Dni podróży">
      <ol ref={listRef}>
        {days.map(d => (
          <li key={d.date}>
            <button
              type="button"
              aria-current={active === d.date}
              className={`${d.inRange ? '' : 'is-outside'}${d.items.length + d.photos.length === 0 ? ' is-empty' : ''}`}
              onClick={() => onJump(d.date)}
              title={`${formatDate(d.date, 'EEEE, d MMMM')}${d.cost.total ? ` — ${plnShort(d.cost.total)}` : ''}`}
            >
              <span className="jr-daynav-bar" style={{ '--h': max > 0 ? d.cost.total / max : 0 } as React.CSSProperties} />
              <span className="jr-daynav-n num">{d.inRange ? d.index : '·'}</span>
              <span className="jr-daynav-d num">{formatDate(d.date, 'dd.MM')}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}

// ── one day ─────────────────────────────────────────────────────────────────

function DayPhotos({ photos, onOpen }: { photos: Photo[]; onOpen: (id: string, ids: string[]) => void }) {
  if (!photos.length) return null
  const ids = photos.map(p => p.id)
  const shown = photos.slice(0, 7)
  return (
    <div className="jr-photos" data-count={Math.min(shown.length, 7)}>
      {shown.map((p, i) => (
        <button key={p.id} type="button" className="jr-photo" onClick={() => onOpen(p.id, ids)} aria-label={p.description || p.location || 'Zdjęcie'}>
          <img src={imgUrl(p.thumbnailPath || p.imagePath)} alt="" loading="lazy" />
          {p.mediaType === 'video' && <span className="jr-photo-video"><AppIcon name="play" size={18} /></span>}
          {i === shown.length - 1 && photos.length > shown.length && <span className="jr-photo-more">+{photos.length - shown.length}</span>}
        </button>
      ))}
    </div>
  )
}

function DayRail({ day }: { day: JourneyDay }) {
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
          <span className="jr-rail-label">Dzień</span>
          <span className="jr-rail-num num">{String(day.index).padStart(2, '0')}</span>
        </div>
      ) : (
        <div className="jr-rail-head is-outside">
          <span className="jr-rail-outside">{day.index < 1 ? 'Przed podróżą' : 'Po podróży'}</span>
          {day.index < 1 && (
            <span className="jr-rail-label num">{1 - day.index} {1 - day.index === 1 ? 'dzień' : 'dni'} przed wyjazdem</span>
          )}
        </div>
      )}
      <time className="jr-rail-date" dateTime={day.date}>
        <span>{formatDate(day.date, 'EEEE')}</span>
        {formatDate(day.date, 'd MMMM yyyy')}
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
          <span>Koszt dnia{day.cost.stayShare > 0 ? ' z noclegiem' : ''}</span>
          <strong className="num">{plnShort(day.cost.total)}{day.hasUnconverted ? '*' : ''}</strong>
          <span className="jr-rail-costbar">
            {parts.map(p => <i key={p.id} style={{ '--w': p.value / day.cost.total, '--c': p.color } as React.CSSProperties} title={`${p.label}: ${plnShort(p.value)}`} />)}
          </span>
        </div>
      )}
      <ul className="jr-rail-counts">
        {counts.move > 0 && <li><AppIcon name="route" size={13} /> {pluralize(counts.move, 'przejazd', 'przejazdy', 'przejazdów')}</li>}
        {counts.acts > 0 && <li><AppIcon name="attraction" size={13} /> {pluralize(counts.acts, 'aktywność', 'aktywności', 'aktywności')}</li>}
        {counts.buys > 0 && <li><AppIcon name="gift" size={13} /> {pluralize(counts.buys, 'zakup', 'zakupy', 'zakupów')}</li>}
        {day.photos.length > 0 && <li><AppIcon name="camera" size={13} /> {pluralize(day.photos.length, 'zdjęcie', 'zdjęcia', 'zdjęć')}</li>}
      </ul>
    </aside>
  )
}

function ItemView({ item, photosById, onOpenTransport, onOpenPhoto, onOpenImage }: {
  item: JourneyItem
  photosById: Map<string, Photo>
  onOpenTransport: (record: object) => void
  onOpenPhoto: (id: string, ids: string[]) => void
  onOpenImage: (src: string) => void
}) {
  switch (item.kind) {
    case 'flight': return <FlightPass item={item} onOpen={() => onOpenTransport({ ...item.flight, type: 'flight' })} />
    case 'transport': return <RideTicket item={item} onOpen={() => onOpenTransport({ ...item.ride })} />
    case 'car': return <CarStrip item={item} onOpen={() => onOpenTransport({ ...item.car, type: 'car' })} />
    case 'checkin': return <StayCard item={item} onOpenPhoto={onOpenImage} />
    case 'checkout': return <CheckoutRow item={item} />
    case 'arrival': return <ArrivalRow item={item} />
    case 'activity': return <ActivityCard item={item} photosById={photosById} onOpenPhoto={onOpenPhoto} />
    case 'purchase': return <PurchaseReceipt item={item} />
  }
}

const SLIM = new Set(['checkout', 'arrival'])

function Day({ day, photosById, onOpenTransport, onOpenPhoto, onOpenImage }: {
  day: JourneyDay
  photosById: Map<string, Photo>
  onOpenTransport: (record: object) => void
  onOpenPhoto: (id: string, ids: string[]) => void
  onOpenImage: (src: string) => void
}) {
  const empty = day.items.length === 0 && day.photos.length === 0
  return (
    <section className={`jr-day${day.inRange ? '' : ' is-outside'}${empty && !day.night ? ' is-empty' : ''}`} id={`day-${day.date}`} data-date={day.date} aria-label={formatDate(day.date, 'EEEE, d MMMM yyyy')}>
      <span className="jr-node" aria-hidden="true" />
      <DayRail day={day} />
      <div className="jr-day-body">
        {empty && <p className="jr-day-empty">Ten dzień nie ma zapisanych wydarzeń.</p>}
        <ol className="jr-items">
          {day.items.map(item => (
            <li key={item.id} className={`jr-item is-${item.kind}${SLIM.has(item.kind) ? ' is-slim' : ''}`}>
              <span className="jr-item-time num">{item.time ?? ''}</span>
              <ItemView item={item} photosById={photosById} onOpenTransport={onOpenTransport} onOpenPhoto={onOpenPhoto} onOpenImage={onOpenImage} />
            </li>
          ))}
        </ol>
        <DayPhotos photos={day.photos} onOpen={onOpenPhoto} />
        {day.night && (
          <div className="jr-night">
            <AppIcon name="moon-stars" size={18} />
            <div>
              <span>Noc {day.night.nightNo} z {day.night.stay.nights}</span>
              <strong>{day.night.stay.acc.name}</strong>
              {day.night.stay.acc.city && <em>{day.night.stay.acc.city}</em>}
            </div>
            {day.night.stay.perNightPln != null && day.night.stay.perNightPln > 0 && (
              <span className="jr-night-cost num">{plnShort(day.night.stay.perNightPln)}</span>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

// ── closing receipt ─────────────────────────────────────────────────────────

function TripReceipt({ travel, journey }: { travel: Travel; journey: Journey }) {
  const t = journey.totals
  if (t.costPln <= 0) return null
  const days = journey.days.filter(d => d.cost.total > 0)
  const inRange = journey.days.filter(d => d.inRange).length || journey.days.length
  return (
    <section className="jr-receipt-final" aria-label="Rachunek podróży">
      <div className="jr-paper">
        <header>
          <AppIcon name="receipt" size={22} />
          <h2>Rachunek podróży</h2>
          <p>{travel.name}</p>
        </header>
        <table>
          <tbody>
            {days.map(d => (
              <tr key={d.date}>
                <td className="num">{d.inRange ? `Dz. ${d.index}` : '—'}</td>
                <td>{formatDate(d.date, 'd MMM')}{d.cities[0] ? `, ${d.cities[0].city}` : ''}</td>
                <td className="num">{plnShort(d.cost.total)}{d.hasUnconverted ? '*' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <hr />
        <table className="jr-paper-cats">
          <tbody>
            {COST_CATEGORIES.filter(c => t.byCategory[c.id] > 0).map(c => (
              <tr key={c.id}>
                <td>{c.label}</td>
                <td className="num">{plnShort(t.byCategory[c.id])}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="jr-paper-total">
          <span>Razem</span>
          <strong className="num">{formatCurrency(Math.round(t.costPln))}</strong>
        </div>
        <dl className="jr-paper-avgs">
          <div><dt>Na dzień</dt><dd className="num">{plnShort(t.costPln / inRange)}</dd></div>
          {t.nights > 0 && <div><dt>Nocleg / noc</dt><dd className="num">{plnShort(t.byCategory.stay / t.nights)}</dd></div>}
          {t.distanceKm > 0 && <div><dt>Transport / km</dt><dd className="num">{(t.byCategory.transport / t.distanceKm).toLocaleString('pl-PL', { maximumFractionDigits: 2 })} zł</dd></div>}
        </dl>
        {journey.days.some(d => d.hasUnconverted) && (
          <p className="jr-paper-note">* część pozycji w obcej walucie nie ma przeliczenia na PLN i nie weszła do sumy.</p>
        )}
      </div>
    </section>
  )
}

// ── main ────────────────────────────────────────────────────────────────────

/** `stream` = one travel inside the continuous /journey timeline: smaller
 *  hero, no closing receipt (the hero already carries the totals). */
export default function JourneyView({ travelId, variant = 'full' }: { travelId: string; variant?: 'full' | 'stream' }) {
  const openLightbox = useUIStore(s => s.openLightbox)
  const [selected, setSelected] = useState<object | null>(null)
  const [image, setImage] = useState<string | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const feedRef = useRef<HTMLDivElement>(null)
  const fillRef = useRef<HTMLSpanElement>(null)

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
    const update = () => {
      frame = 0
      const rect = feed.getBoundingClientRect()
      const probe = window.innerHeight * 0.38
      const p = Math.min(1, Math.max(0, (probe - rect.top) / Math.max(1, rect.height)))
      if (fillRef.current) fillRef.current.style.transform = `scaleY(${p})`
      feed.style.setProperty('--progress', String(p))
      for (const s of feed.querySelectorAll<HTMLElement>('.jr-day')) {
        s.classList.toggle('is-passed', s.getBoundingClientRect().top < probe)
      }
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
    return <EmptyState icon={() => <AppIcon name="route" size={28} />} title="Nie udało się wczytać podróży" description="Odśwież stronę albo wybierz inną podróż." />
  }

  const travel = travelQ.data
  const hasContent = journey.days.some(d => d.items.length || d.photos.length)

  return (
    <div className={variant === 'stream' ? 'jr jr--stream' : 'jr'}>
      <Hero travel={travel} journey={journey} />

      {journey.days.length > 0 && <DayNav days={journey.days} active={active} max={journey.totals.maxDayCost} onJump={jump} />}

      {!hasContent ? (
        <EmptyState
          icon={() => <AppIcon name="route" size={28} />}
          title="Ta podróż nie ma jeszcze zapisanych wydarzeń"
          description="Dodaj loty, noclegi, aktywności lub zdjęcia w edytorze — pojawią się tu dzień po dniu."
        />
      ) : (
        <div className="jr-feed" ref={feedRef}>
          <span className="jr-spine" aria-hidden="true"><span ref={fillRef} className="jr-spine-fill" /></span>
          {journey.days.map(day => (
            <Day
              key={day.date}
              day={day}
              photosById={photosById}
              onOpenTransport={setSelected}
              onOpenPhoto={openLightbox}
              onOpenImage={setImage}
            />
          ))}
        </div>
      )}

      {variant === 'full' && <TripReceipt travel={travel} journey={journey} />}

      {selected && <TransportModal item={selected} travelName={travel.name} travelId={travelId} onClose={() => setSelected(null)} />}
      {image && (
        <div className="jr-viewer" role="dialog" aria-label="Podgląd zdjęcia" onClick={() => setImage(null)}>
          <img src={image} alt="" />
          <button type="button" className="jr-viewer-close" aria-label="Zamknij"><AppIcon name="close" size={18} /></button>
        </div>
      )}
    </div>
  )
}

