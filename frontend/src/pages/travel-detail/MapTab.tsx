import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { mapApi } from '../../api/index'
import type { MapFocus } from '../../components/map/WorldMap2D'
import { queryKeys } from '../../config/queryKeys'

const WorldMap2D = lazy(() => import('../../components/map/WorldMap2D'))

interface Props { travelId: string; focus?: MapFocus | null }

/**
 * The map fills the rest of the view: from where the tab content starts down
 * to the bottom edge, and out to the right edge — bleeding over the content
 * area's own padding so there is no gutter around it.
 */
function useBleed() {
  const ref = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ height: number; right: number; bottom: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const scroller = el.closest('.main-content') as HTMLElement | null
      if (!scroller) return
      // undo the previous bleed before measuring the natural box
      el.style.marginRight = el.style.marginBottom = '0px'
      const area = scroller.getBoundingClientRect()
      const rect = el.getBoundingClientRect()
      const right = Math.max(0, area.left + scroller.clientWidth - rect.right)
      const height = Math.max(360, area.top + scroller.clientHeight - rect.top + scroller.scrollTop)
      el.style.height = `${height}px`
      // whatever still sits below the map (wrapper paddings) is pulled back up
      const bottom = Math.max(0, scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop)
      setBox({ height, right, bottom })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  return { ref, box }
}

export default function MapTab({ travelId, focus }: Props) {
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.map.travel(travelId),
    queryFn: () => mapApi.travel(travelId),
  })
  const { ref, box } = useBleed()
  const height = box ? `${box.height}px` : 'calc(100vh - 160px)'

  return (
    <div
      ref={ref}
      className="travel-map-bleed"
      style={box ? { marginRight: -box.right, marginBottom: -box.bottom, height } : { height }}
    >
      {isLoading
        ? <div className="skeleton" style={{ height: '100%' }} />
        : (
          <Suspense fallback={<div className="skeleton" style={{ height: '100%' }} />}>
            <WorldMap2D data={data} height="100%" focus={focus} travelId={travelId} />
          </Suspense>
        )}
    </div>
  )
}
