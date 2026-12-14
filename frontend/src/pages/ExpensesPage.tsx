import { useQuery } from '@tanstack/react-query'
import { expensesApi, travelsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { fetchAllPages } from '../utils/fetchAllPages'
import ExpensesView from '../features/expenses/ExpensesView'

/** Wydatki registry: every priced record of every travel. Same view as a travel's Wydatki tab. */
export default function ExpensesPage() {
  const { data: expenses = [], isLoading } = useQuery({
    queryKey: queryKeys.expenses.all({ all: true }),
    queryFn: () => fetchAllPages<any>(expensesApi.list),
  })
  const { data: travels = [] } = useQuery({ queryKey: queryKeys.travels.all(), queryFn: () => travelsApi.list() })
  return (
    <div className="page-container" style={{ maxWidth: 'none' }}>
      <ExpensesView expenses={expenses as any[]} isLoading={isLoading} travels={travels as any[]} />
    </div>
  )
}
