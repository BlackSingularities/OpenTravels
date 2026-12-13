import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../api/travels'
import { queryKeys } from '../config/queryKeys'
import JourneyView from '../features/journey/JourneyView'
import EmptyState from '../components/ui/EmptyState'
import AppIcon from '../components/icons/AppIcon'
import CountryFlag from '../components/ui/CountryFlag'
import { formatDate, pluralize } from '../utils/formatters'
import type { TravelSummary } from '../types'
import { t } from '../i18n'

const DAY = 86400000
const ms = (d?: string) => (d ? new Date(d.slice(0, 10)).getTime() : NaN)
const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY)

/** Mounts a travel's journey only when it comes near the viewport, so the
 *  continuous timeline does not fetch every travel up front. Once loaded it
 *  stays mounted (scrolling back up must not re-flow the page). */
const LazyTravel = memo(function LazyTravel({ travel, eager }: { travel: TravelSummary; eager: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(eager)

  useEffect(() => {
    if (visible || !ref.current) return
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { setVisible(true); io.disconnect() }
    }, { rootMargin: '900px 0px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [visible])

  return (
    <div ref={ref} className={visible ? 'jrs-travel-body' : 'jrs-travel-body is-pending'}>
      {visible
        ? <JourneyView travelId={travel.id} variant="stream" sideMap />
        : <div className="skeleton jrs-placeholder" aria-hidden="true" />}
    </div>
  )
})

/**
 * Every trip on one time axis: segment position = start date, length =
 * duration (with a floor so a weekend stays clickable). Years are ticks.
 */
function TimeRuler({ trips, active, onJump }: { trips: TravelSummary[]; active: string | null; onJump: (id: string) => void }) {
  const dated = trips.filter(trip => !Number.isNaN(ms(trip.startDate)))
  if (dated.length < 2) return null
  const min = Math.min(...dated.map(trip => ms(trip.startDate)))
  const max = Math.max(...dated.map(trip => ms(trip.endDate || trip.startDate)))
  const pad = (max - min) * 0.015
  const lo = min - pad
  const span = max + pad - lo
  // newest on the left, matching the feed (newest trip on top)
  const pct = (value: number) => 100 - ((value - lo) / span) * 100
  const hi = lo + span
  const years: Array<{ y: number; tick: number | null; mid: number }> = []
  for (let y = new Date(min).getFullYear(); y <= new Date(max).getFullYear(); y++) {
    const from = Math.max(new Date(y, 0, 1).getTime(), lo)
    const to = Math.min(new Date(y + 1, 0, 1).getTime(), hi)
    years.push({ y, tick: y > new Date(min).getFullYear() ? pct(new Date(y, 0, 1).getTime()) : null, mid: pct((from + to) / 2) })
  }

  return (
    <div className="jrs-ruler" role="list" aria-label={t('Wszystkie podróże na osi czasu, od najnowszej')}>
      <div className="jrs-ruler-track">
        {years.map(({ y, tick, mid }) => (
          <span key={y}>
            {tick != null && <span className="jrs-ruler-year" style={{ left: `${tick}%` }} />}
            <i className="jrs-ruler-label num" style={{ left: `${mid}%` }}>{y}</i>
          </span>
        ))}
        {dated.map(trip => {
          const left = pct(ms(trip.endDate || trip.startDate) + DAY)
          const width = Math.max(pct(ms(trip.startDate)) - left, 0.55)
          return (
            <button
              key={trip.id}
              type="button"
              role="listitem"
              className={`jrs-ruler-trip${active === trip.id ? ' is-active' : ''}`}
              style={{ left: `${left}%`, width: `${width}%` }}
              onClick={() => onJump(trip.id)}
              aria-label={`${trip.name}, ${formatDate(trip.startDate, 'd MMM yyyy')}`}
              data-label={`${trip.name} · ${formatDate(trip.startDate, 'MMM yyyy')}`}
            />
          )
        })}
      </div>
    </div>
  )
}

export default function JourneyPage() {
  const { travelId } = useParams<{ travelId?: string }>()
  const [active, setActive] = useState<string | null>(null)
  // the trip header lives in the app top bar (TopBar renders the slot)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useEffect(() => { setSlot(document.getElementById('topbar-slot')) }, [])

  const { data: travels = [], isLoading } = useQuery<TravelSummary[]>({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })

  // newest trip on top; reading down goes back in time
  const sorted = useMemo(
    () => [...travels].sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? '')),
    [travels],
  )

  // which travel is on screen
  useEffect(() => {
    if (!sorted.length) return
    const sections = [...document.querySelectorAll<HTMLElement>('.jrs-travel')]
    const io = new IntersectionObserver(entries => {
      const hit = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (hit) setActive((hit.target as HTMLElement).dataset.id ?? null)
    }, { rootMargin: '-20% 0px -70% 0px' })
    sections.forEach(s => io.observe(s))
    return () => io.disconnect()
  }, [sorted])

  // /journey/:travelId opens the timeline at that travel
  useEffect(() => {
    if (!travelId || !sorted.length) return
    const value = window.setTimeout(() => {
      document.getElementById(`trip-${travelId}`)?.scrollIntoView({ block: 'start' })
    }, 50)
    return () => window.clearTimeout(value)
  }, [travelId, sorted.length])

  const jump = useCallback((id: string) => {
    document.getElementById(`trip-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  const current = sorted.find(trip => trip.id === active) ?? sorted[0]
  const idx = current ? sorted.indexOf(current) : -1
  const newer = idx > 0 ? sorted[idx - 1] : null
  const older = idx >= 0 && idx < sorted.length - 1 ? sorted[idx + 1] : null

  // keyboard: J / K walk days, [ / ] walk trips
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable) return
      const key = e.key.toLowerCase()
      if (key === ']' && older) { e.preventDefault(); jump(older.id) }
      if (key === '[' && newer) { e.preventDefault(); jump(newer.id) }
      if (key === 'j' || key === 'k') {
        const probe = window.innerHeight * 0.3
        const days = [...document.querySelectorAll<HTMLElement>('.jr-day')]
        const target = key === 'j'
          ? days.find(d => d.getBoundingClientRect().top > probe + 8)
          : [...days].reverse().find(d => d.getBoundingClientRect().top < probe - 8)
        if (target) { e.preventDefault(); target.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [jump, newer, older])

  if (isLoading) {
    return <div className="jr-page"><div className="skeleton" style={{ height: 360, borderRadius: 18 }} /></div>
  }

  if (sorted.length === 0) {
    return (
      <div className="jr-page">
        <EmptyState icon={() => <AppIcon name="route" size={28} />} title={t('Brak podróży')} description={t('Dodaj pierwszą podróż w edytorze — tu pojawi się na osi czasu dzień po dniu.')} />
      </div>
    )
  }

  const targetIndex = travelId ? sorted.findIndex(trip => trip.id === travelId) : 0

  const header = (
        <header className="jrs-head">
          <div className="jrs-current" aria-live="polite">
            <span className="jrs-current-count num">{idx + 1}<i>/{sorted.length}</i></span>
            <div className="jrs-current-text" key={current?.id}>
              <strong>
                {current?.countries.slice(0, 3).map(c => <CountryFlag key={c} country={c} />)}
                {current?.name}
              </strong>
              <span className="num">
                {formatDate(current?.startDate, 'd MMM')} – {formatDate(current?.endDate, 'd MMM yyyy')}
                {current?.durationDays ? `, ${pluralize(current.durationDays, 'dzień', 'dni', 'dni')}` : ''}
              </span>
            </div>
          </div>

          <TimeRuler trips={sorted} active={current?.id ?? null} onJump={jump} />

          <div className="jrs-nav">
            <button type="button" className="icon-btn" disabled={!newer} onClick={() => newer && jump(newer.id)} title={newer ? `Nowsza: ${newer.name} ( [ )` : undefined} aria-label={t('Nowsza podróż')}>
              <AppIcon name="chevron-up" size={16} />
            </button>
            <button type="button" className="icon-btn" disabled={!older} onClick={() => older && jump(older.id)} title={older ? `Starsza: ${older.name} ( ] )` : undefined} aria-label={t('Starsza podróż')}>
              <AppIcon name="chevron-down" size={16} />
            </button>
            <span className="jrs-keys" title={t('Skróty klawiszowe')}><kbd>J</kbd><kbd>K</kbd> {t('dni')} <kbd>[</kbd><kbd>]</kbd> {t('podróże')}</span>
          </div>
        </header>
  )

  return (
    <div className="jr-page jrs">
      {slot ? createPortal(header, slot) : header}

      {sorted.map((trip, i) => {
        const prevOlder = sorted[i + 1]
        const gap = prevOlder?.endDate && trip.startDate ? daysBetween(prevOlder.endDate, trip.startDate) : null
        return (
          <section key={trip.id} id={`trip-${trip.id}`} data-id={trip.id} className="jrs-travel" aria-label={trip.name}>
            <LazyTravel travel={trip} eager={i === 0 || i === targetIndex} />
            {prevOlder && (
              <div className="jrs-gap">
                <span className="jrs-gap-line" />
                <span className="jrs-gap-label">
                  <AppIcon name="home" size={14} />
                  {gap != null && gap > 0 ? <>{pluralize(gap, 'dzień', 'dni', 'dni')} {t('przerwy')}</> : t('Wcześniejsza podróż')}
                  <em><AppIcon name="arrow-right" size={13} />{prevOlder.name}</em>
                </span>
                <span className="jrs-gap-line" />
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}
