import { useEffect, useMemo, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { transportApi, travelsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { useEntityModal } from '../stores/entityModalStore'
import { useTopBarSlot } from '../hooks/useTopBarSlot'
import TransportView from '../features/transport/TransportView'
import { toLegs } from '../features/transport/transportItems'

/** Transport registry: every leg of every travel. Same view as a travel's Transport tab. */
export default function TransportPage() {
  const slot = useTopBarSlot()
  const openEntity = useEntityModal(s => s.openEntity)
  const [searchParams, setSearchParams] = useSearchParams()
  const openIdHandled = useRef(false)

  const flightsQ = useQuery({ queryKey: queryKeys.transport.flights({ per_page: 10000 }), queryFn: () => transportApi.flights({ per_page: 10000 }) })
  const carsQ = useQuery({ queryKey: queryKeys.transport.carTrips(), queryFn: () => transportApi.carTrips() })
  const otherQ = useQuery({ queryKey: queryKeys.transport.other(), queryFn: () => transportApi.other() })
  const { data: travels = [] } = useQuery({ queryKey: queryKeys.travels.all(), queryFn: () => travelsApi.list() })

  const isLoading = flightsQ.isLoading || carsQ.isLoading || otherQ.isLoading
  const legs = useMemo(
    () => toLegs(flightsQ.data?.items ?? [], carsQ.data ?? [], otherQ.data ?? []),
    [flightsQ.data, carsQ.data, otherQ.data],
  )

  // open one leg straight from a link (e.g. an activity's linked transport) — once
  const openId = searchParams.get('openId')
  useEffect(() => {
    if (!openId || openIdHandled.current || isLoading) return
    openIdHandled.current = true
    const leg = legs.find(l => String(l.record.id) === openId)
    if (leg) openEntity({ kind: 'transport', record: leg.record, travelId: leg.travelId })
    setSearchParams(prev => { prev.delete('openId'); return prev }, { replace: true })
  }, [openId, legs, isLoading, openEntity, setSearchParams])

  return (
    <div className="page-container" style={{ maxWidth: 'none' }}>
      <TransportView legs={legs} isLoading={isLoading} travels={travels as Array<{ id: string; name: string }>} statsSlot={slot} />
    </div>
  )
}
