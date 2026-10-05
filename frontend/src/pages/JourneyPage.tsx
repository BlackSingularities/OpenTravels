import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../api/travels'
import { queryKeys } from '../config/queryKeys'
import JourneyView from '../features/journey/JourneyView'
import EmptyState from '../components/ui/EmptyState'
import AppIcon from '../components/icons/AppIcon'
import CountryFlag from '../components/ui/CountryFlag'
import { pluralize } from '../utils/formatters'
import type { TravelSummary } from '../types'

const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b.slice(0, 10)).getTime() - new Date(a.slice(0, 10)).getTime()) / 86400000)

/** Mounts a travel's journey only when it comes near the viewport, so the
 *  continuous timeline does not fetch every travel up front. Once loaded it
 *  stays mounted (scrolling back up must not re-flow the page). */
function LazyTravel({ travel, eager }: { travel: TravelSummary; eager: boolean }) {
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
        ? <JourneyView travelId={travel.id} variant="stream" />
        : <div className="skeleton jrs-placeholder" aria-hidden="true" />}
    </div>
  )
}

export default function JourneyPage() {
  const { travelId } = useParams<{ travelId?: string }>()
  const [active, setActive] = useState<string | null>(null)
  const barRef = useRef<HTMLOListElement>(null)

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

  // keep the active chip visible in the bar
  useEffect(() => {
    const chip = barRef.current?.querySelector<HTMLElement>('[aria-current="true"]')
    const bar = barRef.current
    if (chip && bar) bar.scrollTo({ left: chip.offsetLeft - bar.clientWidth / 2 + chip.clientWidth / 2, behavior: 'smooth' })
  }, [active])

  // /journey/:travelId opens the timeline at that travel
  useEffect(() => {
    if (!travelId || !sorted.length) return
    const t = window.setTimeout(() => {
      document.getElementById(`trip-${travelId}`)?.scrollIntoView({ block: 'start' })
    }, 50)
    return () => window.clearTimeout(t)
  }, [travelId, sorted.length])

  const jump = (id: string) => document.getElementById(`trip-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  if (isLoading) {
    return <div className="jr-page"><div className="skeleton" style={{ height: 360, borderRadius: 18 }} /></div>
  }

  if (sorted.length === 0) {
    return (
      <div className="jr-page">
        <EmptyState icon={() => <AppIcon name="route" size={28} />} title="Brak podróży" description="Dodaj pierwszą podróż w edytorze — tu pojawi się na osi czasu dzień po dniu." />
      </div>
    )
  }

  const targetIndex = travelId ? sorted.findIndex(t => t.id === travelId) : 0

  return (
    <div className="jr-page jrs">
      <nav className="jrs-bar" aria-label="Podróże na osi czasu">
        <ol ref={barRef}>
          {sorted.map(t => (
            <li key={t.id}>
              <button type="button" aria-current={active === t.id} onClick={() => jump(t.id)} title={t.name}>
                <span className="jrs-bar-year num">{t.startDate?.slice(0, 4)}</span>
                <span className="jrs-bar-name">
                  {t.countries[0] && <CountryFlag country={t.countries[0]} />}
                  {t.name}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {sorted.map((t, i) => {
        const older = sorted[i + 1]
        const gap = older?.endDate && t.startDate ? daysBetween(older.endDate, t.startDate) : null
        return (
          <section key={t.id} id={`trip-${t.id}`} data-id={t.id} className="jrs-travel" aria-label={t.name}>
            <LazyTravel travel={t} eager={i === 0 || i === targetIndex} />
            {older && (
              <div className="jrs-gap" aria-hidden={gap == null}>
                <span className="jrs-gap-line" />
                <span className="jrs-gap-label">
                  {gap != null && gap > 0 ? <>{pluralize(gap, 'dzień', 'dni', 'dni')} przerwy między podróżami</> : 'Wcześniejsza podróż'}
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
