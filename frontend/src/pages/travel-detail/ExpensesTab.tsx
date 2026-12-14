import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import ExpensesView from '../../features/expenses/ExpensesView'

interface Props { travelId: string; day?: string | null }

/** A travel's expenses — the Wydatki registry's view, scoped to one trip and in trip order.
 *  Every row opens its record's own modal (stay, leg, activity, purchase). */
export default function ExpensesTab({ travelId, day = null }: Props) {
  const { data: all = [], isLoading } = useQuery({
    queryKey: queryKeys.travels.expenses(travelId),
    queryFn: () => travelsApi.expenses(travelId),
  })
  // a day window picked above narrows everything below to that day
  const expenses = day ? (all as any[]).filter(e => (e.date ?? '').slice(0, 10) === day) : (all as any[])
  return <ExpensesView expenses={expenses} isLoading={isLoading} inline chronological />
}
