import { useEffect } from 'react'
import { MapContainer, TileLayer, Polyline, CircleMarker, useMap } from '../../lib/leaflet-react'
import L from 'leaflet'
import { useMapTiles } from '../../hooks/useMapTiles'

export interface Route {
  from: [number, number]
  to: [number, number]
  gpsPoints?: [number, number][]
  color?: string
}

interface Arc {
  from: [number, number]
  to: [number, number]
}

interface Props {
  arcs?: Arc[]
  routes?: Route[]
  /** the map fades out on its far side (dashboard cards) */
  fade?: boolean
}

/** Share of the box the fade covers — matches the mask in dashboard.css. */
const FADE_SHARE = 0.4

/** Fit the route, but never zoom out so far that the world no longer fills the
 *  box — a long-haul trip would otherwise leave an empty band above and below. */
function BoundsFitter({ points, fade }: { points: [number, number][]; fade?: boolean }) {
  const map = useMap()
  useEffect(() => {
    if (!points.length) return
    const fit = () => {
      const size = map.getSize()
      if (!size.y) return
      // the world is 256·2^z px tall; keep it at least as tall as the box
      const minZoom = Math.ceil(Math.log2(size.y / 256) * 4) / 4
      map.setMinZoom(Math.max(0, minZoom))
      map.setMaxBounds(L.latLngBounds([-85, -540], [85, 540]))
      // a card map fades out on its far side (right, or bottom when stacked):
      // keep the route inside the part that is still fully visible
      const stacked = window.matchMedia('(max-width: 720px)').matches
      const edge = fade ? (stacked ? [18, size.y * FADE_SHARE + 12] : [size.x * FADE_SHARE + 12, 18]) : [18, 18]
      try {
        map.fitBounds(L.latLngBounds(points), { paddingTopLeft: [18, 18], paddingBottomRight: edge as [number, number], maxZoom: 8 })
      } catch { /* degenerate bounds */ }
    }
    fit()
    const ro = new ResizeObserver(() => { map.invalidateSize(); fit() })
    ro.observe(map.getContainer())
    return () => ro.disconnect()
  }, [map, points, fade])
  return null
}

export default function TravelMiniMap({ arcs, routes, fade }: Props) {
  const provider = useMapTiles()
  const providerKey = provider.key
  const resolved: Route[] = routes
    ?? (arcs ?? []).map(a => ({ from: a.from, to: a.to }))

  if (resolved.length === 0) return null

  const allPoints: [number, number][] = resolved.flatMap(r =>
    r.gpsPoints && r.gpsPoints.length > 1
      ? r.gpsPoints
      : [r.from, r.to]
  )

  const endpoints = resolved.flatMap(r => [r.from, r.to])

  return (
    <MapContainer
      center={[30, 15]}
      zoom={3}
      zoomSnap={0.25}
      maxBoundsViscosity={1}
      style={{ width: '100%', height: '100%', background: 'var(--paper-deep)' }}
      zoomControl={false}
      attributionControl={false}
      dragging={false}
      scrollWheelZoom={false}
      doubleClickZoom={false}
      keyboard={false}
      touchZoom={false}
    >
      <TileLayer key={providerKey} url={provider.url} attribution={provider.attribution} />
      <BoundsFitter points={allPoints} fade={fade} />

      {resolved.map((r, i) => {
        const color = r.color ?? '#e53e3e'
        const hasGps = r.gpsPoints && r.gpsPoints.length > 1
        return hasGps ? (
          <Polyline
            key={i}
            positions={r.gpsPoints!}
            color={color}
            weight={2.5}
            opacity={0.9}
          />
        ) : (
          <Polyline
            key={i}
            positions={[r.from, r.to]}
            color={color}
            weight={2}
            opacity={0.85}
            dashArray="6 10"
          />
        )
      })}

      {endpoints.map((pt, i) => (
        <CircleMarker
          key={i}
          center={pt}
          radius={3.5}
          color="white"
          fillColor={resolved[Math.floor(i / 2)]?.color ?? '#e53e3e'}
          fillOpacity={1}
          weight={1.5}
        />
      ))}
    </MapContainer>
  )
}
