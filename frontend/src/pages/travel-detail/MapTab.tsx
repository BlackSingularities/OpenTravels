import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { mapApi } from '../../api/index'
import { queryKeys } from '../../config/queryKeys'

const WorldMap2D = lazy(() => import('../../components/map/WorldMap2D'))

interface Props { travelId: string }

export default function MapTab({ travelId }: Props) {
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.map.travel(travelId),
    queryFn: () => mapApi.travel(travelId),
  })

  if (isLoading) {
    return <div className="rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" style={{ height: 'calc(100vh - 300px)', minHeight: 480 }} />
  }

  return (
    <Suspense fallback={<div className="rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" style={{ height: 'calc(100vh - 300px)', minHeight: 480 }} />}>
      <WorldMap2D data={data} height="calc(100vh - 300px)" />
    </Suspense>
  )
}
