import { useQuery } from '@tanstack/react-query'
import { changesApi } from '../api/changes'
import { queryKeys } from '../config/queryKeys'
import { useModule } from './useInstance'

/** How many proposals wait for approval, in total and per trip. */
export function usePendingChanges() {
  const enabled = useModule('ai')
  const { data } = useQuery({ queryKey: queryKeys.changes.count(), queryFn: changesApi.count, enabled, refetchInterval: 60_000 })
  return (enabled && data) || { total: 0, pools: {} as Record<string, number> }
}
