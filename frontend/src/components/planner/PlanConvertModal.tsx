import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2, X } from 'lucide-react'
import { plannerApi } from '../../api/planner'
import { travelsApi } from '../../api/travels'
import { formatCurrency, formatDate, pluralize } from '../../utils/formatters'
import OperationAlert from '../ui/OperationAlert'
import type { PlanConvertSelection, TravelPlan } from '../../types/planner'
import type { TravelSummary } from '../../types'
import { t } from '../../i18n'
import { MAIN } from '../../config/currency'

interface Props {
  plan: TravelPlan
  onClose: () => void
  onConverted: (result: { travelId: string; created: Array<{ kind: string; id: string; name?: string }> }) => void
}

type DayPicks = Record<string, { blocks: Set<number>; transportLegs: Set<number> }>

const emptyDay = () => ({ blocks: new Set<number>(), transportLegs: new Set<number>() })

/**
 * Turns a plan into real records — but only the ticked parts.
 *
 * A generated plan is a proposal, so nothing is copied wholesale: the user picks
 * which nights, activities and legs are worth committing to the database.
 */
export default function PlanConvertModal({ plan, onClose, onConverted }: Props) {
  const itinerary = plan.itinerary ?? []
  const accommodationOptions = plan.accommodationOptions ?? []

  const [target, setTarget] = useState<string>('')
  const [accommodations, setAccommodations] = useState<Set<number>>(new Set())
  const [days, setDays] = useState<DayPicks>(() =>
    Object.fromEntries(itinerary.map((_, i) => [String(i), emptyDay()])))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { data: travels = [] } = useQuery<TravelSummary[]>({
    queryKey: ['travels', 'plan-convert-target'],
    queryFn: () => travelsApi.list(),
  })

  const toggleIn = (set: Set<number>, index: number) => {
    const next = new Set(set)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    return next
  }

  const toggleDayItem = (dayIndex: number, key: 'blocks' | 'transportLegs', index: number) =>
    setDays(prev => ({
      ...prev,
      [dayIndex]: { ...prev[dayIndex], [key]: toggleIn(prev[dayIndex]?.[key] ?? new Set(), index) },
    }))

  const toggleWholeDay = (dayIndex: number, on: boolean) => {
    const day = itinerary[dayIndex]
    setDays(prev => ({
      ...prev,
      [dayIndex]: on
        ? {
            blocks: new Set((day.blocks ?? []).map((_, i) => i)),
            transportLegs: new Set((day.transportLegs ?? []).map((_, i) => i)),
          }
        : emptyDay(),
    }))
  }

  const selectAll = (on: boolean) => {
    setAccommodations(on ? new Set(accommodationOptions.map((_, i) => i)) : new Set())
    setDays(Object.fromEntries(itinerary.map((day, i) => [
      String(i),
      on
        ? { blocks: new Set((day.blocks ?? []).map((_, bi) => bi)), transportLegs: new Set((day.transportLegs ?? []).map((_, li) => li)) }
        : emptyDay(),
    ])))
  }

  const counts = useMemo(() => {
    let blocks = 0
    let legs = 0
    for (const picks of Object.values(days)) {
      blocks += picks.blocks.size
      legs += picks.transportLegs.size
    }
    return { blocks, legs, accommodations: accommodations.size }
  }, [days, accommodations])

  const total = counts.blocks + counts.legs + counts.accommodations

  const submit = async () => {
    setSubmitting(true)
    setError(null)
    const selection: PlanConvertSelection = {
      travel: !target,
      travelId: target || undefined,
      accommodations: Array.from(accommodations),
      days: Object.fromEntries(
        Object.entries(days)
          .filter(([, picks]) => picks.blocks.size || picks.transportLegs.size)
          .map(([index, picks]) => [index, {
            blocks: Array.from(picks.blocks),
            transportLegs: Array.from(picks.transportLegs),
          }]),
      ),
    }
    try {
      const result = await plannerApi.convert(plan.id, selection)
      onConverted(result)
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || t('Nie udało się utworzyć podróży.'))
      setSubmitting(false)
    }
  }

  const currency = plan.meta?.currency || MAIN

  return (
    <div className="plan-convert-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="plan-convert" onClick={e => e.stopPropagation()}>
        <header>
          <h3>{t('Utwórz podróż z planu')}</h3>
          <button type="button" onClick={onClose} aria-label={t('Zamknij')}><X size={16} /></button>
        </header>

        <div className="plan-convert-body">
          <div className="field">
            <label htmlFor="convert-target">{t('Gdzie zapisać')}</label>
            <select id="convert-target" value={target} onChange={e => setTarget(e.target.value)}>
              <option value="">{t('Utwórz nową podróż „')}{plan.meta?.title || t('Plan')}”</option>
              {travels.map(travel => (
                <option key={travel.id} value={travel.id}>{t('Dopisz do:')} {travel.name}</option>
              ))}
            </select>
          </div>

          <div className="plan-convert-actions-row">
            <button type="button" onClick={() => selectAll(true)}>{t('Zaznacz wszystko')}</button>
            <button type="button" onClick={() => selectAll(false)}>{t('Wyczyść')}</button>
          </div>

          {accommodationOptions.length > 0 && (
            <section className="plan-convert-group">
              <h4>{t('Noclegi (')}{accommodations.size}/{accommodationOptions.length})</h4>
              {accommodationOptions.map((option, i) => (
                <label key={i}>
                  <input
                    type="checkbox"
                    checked={accommodations.has(i)}
                    onChange={() => setAccommodations(prev => toggleIn(prev, i))}
                  />
                  <span>
                    <strong>{option.area}</strong>
                    {option.type && <> · {option.type}</>}
                    {option.priceBand && <> · {option.priceBand}</>}
                  </span>
                </label>
              ))}
            </section>
          )}

          {itinerary.map((day, dayIndex) => {
            const picks = days[String(dayIndex)] ?? emptyDay()
            const dayTotal = (day.blocks?.length ?? 0) + (day.transportLegs?.length ?? 0)
            const picked = picks.blocks.size + picks.transportLegs.size
            return (
              <section key={dayIndex} className="plan-convert-group">
                <h4>
                  {t('Dzień')} {day.day}
                  {day.city && <> · {day.city}</>}
                  {day.date && <> · {formatDate(day.date)}</>}
                  <span className="plan-convert-count">{picked}/{dayTotal}</span>
                  <button type="button" onClick={() => toggleWholeDay(dayIndex, picked < dayTotal)}>
                    {picked < dayTotal ? t('zaznacz dzień') : 'odznacz'}
                  </button>
                </h4>
                {(day.blocks ?? []).map((block, blockIndex) => (
                  <label key={`b${blockIndex}`}>
                    <input
                      type="checkbox"
                      checked={picks.blocks.has(blockIndex)}
                      onChange={() => toggleDayItem(dayIndex, 'blocks', blockIndex)}
                    />
                    <span>
                      <strong>{block.name}</strong>
                      {block.time && <> · {block.time}</>}
                      {block.costEstimate != null && <> · {formatCurrency(block.costEstimate, block.currency ?? currency)}</>}
                    </span>
                  </label>
                ))}
                {(day.transportLegs ?? []).map((leg, legIndex) => (
                  <label key={`t${legIndex}`}>
                    <input
                      type="checkbox"
                      checked={picks.transportLegs.has(legIndex)}
                      onChange={() => toggleDayItem(dayIndex, 'transportLegs', legIndex)}
                    />
                    <span>{leg.from} → {leg.to}{leg.mode && <> · {leg.mode}</>}</span>
                  </label>
                ))}
              </section>
            )
          })}
        </div>

        {error && <OperationAlert tone="danger" message={error} onClose={() => setError(null)} />}

        <footer>
          <span className="plan-convert-summary">
            {t('Do utworzenia:')} {pluralize(counts.accommodations, 'nocleg', 'noclegi', 'noclegów')},{' '}
            {pluralize(counts.blocks, 'aktywność', 'aktywności', 'aktywności')},{' '}
            {pluralize(counts.legs, 'przejazd', 'przejazdy', 'przejazdów')}.
          </span>
          <div>
            <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>{t('Anuluj')}</button>
            <button type="button" className="btn-primary" onClick={submit} disabled={submitting || (total === 0 && !!target)}>
              {submitting && <Loader2 size={15} className="spin-icon" />}
              {submitting ? t('Tworzenie…') : t('Utwórz')}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
