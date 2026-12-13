import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import TransportView from '../../features/transport/TransportView'
import { toLegs } from '../../features/transport/transportItems'

/** A travel's legs — the Transport registry's view, scoped to one trip and in trip order.
 *  The top bar holds the travel manifest here, so the figures and filters sit above the list. */
export default function TransportTab({ travelId, day }: { travelId: string; day?: string | null }) {
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.travels.transport(travelId),
    queryFn: () => travelsApi.transport(travelId),
  })
  const legs = useMemo(
    () => toLegs(data?.flights ?? [], data?.carTrips ?? [], data?.other ?? []).filter(l => !day || l.date?.slice(0, 10) === day),
    [data, day],
  )
  return <TransportView legs={legs} isLoading={isLoading} inline chronological />
}
