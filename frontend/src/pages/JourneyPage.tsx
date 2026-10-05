import { useEffect, useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { flushSync } from 'react-dom'
import { travelsApi } from '../api/travels'
import { queryKeys } from '../config/queryKeys'
import JourneyView from '../features/journey/JourneyView'
import EmptyState from '../components/ui/EmptyState'
import AppIcon from '../components/icons/AppIcon'
import type { TravelSummary } from '../types'

type DocWithTransitions = Document & { startViewTransition?: (cb: () => void) => unknown }

export default function JourneyPage() {
  const { travelId } = useParams<{ travelId?: string }>()
  const navigate = useNavigate()

  const { data: travels = [], isLoading } = useQuery<TravelSummary[]>({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })

  const sorted = useMemo(
    () => [...travels].sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? '')),
    [travels],
  )

  // no id in the URL → open the most recent travel
  useEffect(() => {
    if (!travelId && sorted[0]) navigate(`/journey/${sorted[0].id}`, { replace: true })
  }, [travelId, sorted, navigate])

  const index = sorted.findIndex(t => t.id === travelId)
  const newer = index > 0 ? sorted[index - 1] : null
  const older = index >= 0 && index < sorted.length - 1 ? sorted[index + 1] : null

  /** Cross-fade between travels where the browser supports view transitions. */
  const go = (id: string) => {
    const doc = document as DocWithTransitions
    const run = () => {
      flushSync(() => navigate(`/journey/${id}`))
      document.querySelector('.main-content')?.scrollTo({ top: 0 })
    }
    if (doc.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) doc.startViewTransition(run)
    else run()
  }

  if (!isLoading && sorted.length === 0) {
    return (
      <div className="jr-page">
        <EmptyState icon={() => <AppIcon name="route" size={28} />} title="Brak podróży" description="Dodaj pierwszą podróż w edytorze — tu zobaczysz ją dzień po dniu." />
      </div>
    )
  }

  return (
    <div className="jr-page">
      <div className="jr-picker">
        <label className="jr-picker-select">
          <span>Podróż</span>
          <select className="field-select" value={travelId ?? ''} onChange={e => go(e.target.value)} aria-label="Wybierz podróż">
            {sorted.map(t => (
              <option key={t.id} value={t.id}>{t.name}{t.startDate && !t.name.includes(t.startDate.slice(0, 4)) ? ` (${t.startDate.slice(0, 4)})` : ''}</option>
            ))}
          </select>
        </label>
        <div className="jr-picker-nav">
          <button type="button" className="btn-secondary" disabled={!newer} onClick={() => newer && go(newer.id)}>
            <AppIcon name="chevron-left" size={15} /> Nowsza
          </button>
          <button type="button" className="btn-secondary" disabled={!older} onClick={() => older && go(older.id)}>
            Starsza <AppIcon name="chevron-right" size={15} />
          </button>
          {travelId && (
            <>
              <button type="button" className="btn-quiet" onClick={() => navigate(`/travel/${travelId}`)}>
                <AppIcon name="arrow-up-right" size={15} /> Karta podróży
              </button>
              <button type="button" className="btn-quiet" onClick={() => window.print()}>
                <AppIcon name="printer" size={15} /> Drukuj
              </button>
            </>
          )}
        </div>
      </div>
      {travelId && <JourneyView key={travelId} travelId={travelId} />}
    </div>
  )
}
