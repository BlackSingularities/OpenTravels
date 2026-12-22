import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { plannerApi } from '../../api/planner'
import { Compass, Trash2 } from '../../components/icons/symbols'
import { confirm } from '../../components/ui/confirm'
import { queryKeys } from '../../config/queryKeys'
import { t, tn } from '../../i18n'
import type { TravelSummary } from '../../types'
import { formatDate } from '../../utils/formatters'
import { planTripHref } from './askAssistant'

/** Trip plans the Assistant proposed; one that became a trip opens that trip's Plan. */
export default function Plans({ travels, onOpen, onError }: { travels: TravelSummary[]; onOpen: () => void; onError: (e: unknown) => void }) {
  const qc = useQueryClient()
  const { data: plans = [] } = useQuery({ queryKey: queryKeys.planner.plans(), queryFn: plannerApi.list })
  const remove = useMutation({
    mutationFn: (id: string) => plannerApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.planner.plans() }),
    onError,
  })

  return (
    <div className="as-side-block">
      <div className="as-side-head">
        <h3>{t('Plany')}</h3>
        <Link to={planTripHref()} className="icon-btn" onClick={onOpen} title={t('Zaplanuj wyjazd')} aria-label={t('Zaplanuj wyjazd')}><Compass size={16} /></Link>
      </div>
      {plans.length === 0 ? (
        <p className="as-muted">{t('Napisz, dokąd i na ile dni, a Asystent założy podróż z planem dzień po dniu.')}</p>
      ) : (
        <ul className="as-threads">
          {plans.map(plan => {
            const travel = travels.find(x => x.id === plan.convertedTravelId)
            const title = plan.meta?.title || t('Plan bez tytułu')
            return (
              <li key={plan.id}>
                <Link to={travel ? `/travel/${travel.id}/plan` : `/planner/${plan.id}`} className="as-thread" onClick={onOpen} title={title}>
                  <span className="as-thread-title">{title}</span>
                  <small>
                    {plan.dayCount} {tn(plan.dayCount, 'dzień', 'dni', 'dni')}
                    {plan.meta?.startDate && ` · ${formatDate(plan.meta.startDate)}`}
                    {travel && ` · ${t('w podróżach')}`}
                  </small>
                </Link>
                <button type="button" className="icon-btn as-thread-del" title={t('Usuń plan')} aria-label={t('Usuń plan')}
                  onClick={async () => {
                    if (await confirm(t('Zniknie sama propozycja. Podróż, która z niej powstała, zostaje.'), { title: t('Usunąć plan?'), confirmLabel: t('Usuń'), cancelLabel: t('Anuluj') })) remove.mutate(plan.id)
                  }}><Trash2 size={14} /></button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
