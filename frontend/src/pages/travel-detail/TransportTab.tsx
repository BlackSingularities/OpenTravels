import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import TransportView from '../../features/transport/TransportView'
import { toLegs } from '../../features/transport/transportItems'

/** A travel's legs — the Transport registry's view, scoped to one trip and in trip order.
 *  The top bar holds the travel manifest here, so the figures sit above the list. */
export default function TransportTab({ travelId }: { travelId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.travels.transport(travelId),
    queryFn: () => travelsApi.transport(travelId),
  })
  const legs = useMemo(
    () => toLegs(data?.flights ?? [], data?.carTrips ?? [], data?.other ?? []),
    [data],
  )
  return <TransportView legs={legs} isLoading={isLoading} defaultSort="date-asc" />
}
