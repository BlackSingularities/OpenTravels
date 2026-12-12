import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { instanceApi, type ModuleId } from '../api/instance'
import { queryKeys } from '../config/queryKeys'
import { useAuthStore } from '../stores/authStore'

export function useInstance() {
  const token = useAuthStore(s => s.token)
  return useQuery({ queryKey: queryKeys.instance(token), queryFn: instanceApi.get, staleTime: 60_000, placeholderData: keepPreviousData })
}

/** False until the server confirms the module: a disabled feature never flashes on screen. */
export function useModule(id: ModuleId): boolean {
  return useInstance().data?.modules?.[id] ?? false
}
