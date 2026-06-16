import { useState, useMemo, lazy, Suspense } from 'react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { mapApi, travelsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'

const WorldMap2D = lazy(() => import('../components/map/WorldMap2D'))

export default function Map2DPage() {
  const [yearFilter, setYearFilter] = useState<number | undefined>()
  const [travelIdFilter, setTravelIdFilter] = useState<string | undefined>()

  const filters = useMemo(
    () => ({ year: yearFilter, travel_id: travelIdFilter }),
    [yearFilter, travelIdFilter]
  )

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.map.world(filters),
    queryFn: () => mapApi.world(filters),
    placeholderData: keepPreviousData,
  })

  const { data: travelsData } = useQuery({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })

  const travels: { id: string; name: string; startDate?: string }[] =
    Array.isArray(travelsData) ? travelsData : []

  const availableYears = useMemo(() => {
    const years = new Set<number>()
    travels.forEach(t => {
      if (t.startDate) years.add(new Date(t.startDate).getFullYear())
    })
    return [...years].sort((a, b) => b - a)
  }, [travels])

  const loadingFallback = (
    <div style={{ flex: 1, background: 'var(--bg-secondary)', animation: 'pulse 2s infinite' }} />
  )

  if (isLoading) return loadingFallback

  return (
    <Suspense fallback={loadingFallback}>
      <WorldMap2D
        data={data}
        availableYears={availableYears}
        availableTravels={travels}
        yearFilter={yearFilter}
        travelIdFilter={travelIdFilter}
        onYearFilter={setYearFilter}
        onTravelFilter={setTravelIdFilter}
      />
    </Suspense>
  )
}
