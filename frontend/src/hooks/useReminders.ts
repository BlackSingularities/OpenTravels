import { useQuery } from '@tanstack/react-query'
import { remindersApi } from '../api/reminders'
import { queryKeys } from '../config/queryKeys'
import { useModule } from './useInstance'

export function useReminders() {
  const enabled = useModule('reminders')
  return useQuery({ queryKey: queryKeys.reminders.list(), queryFn: remindersApi.list, enabled, refetchInterval: 60_000 })
}
