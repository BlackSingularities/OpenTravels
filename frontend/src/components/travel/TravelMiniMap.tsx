import { useEffect } from 'react'
import { MapContainer, TileLayer, Polyline, CircleMarker, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useUIStore } from '../../stores/uiStore'
import { getMapProvider } from '../../config/mapProviders'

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
}

function BoundsFitter({ points }: { points: [number, number][] }) {
  const map = useMap()
  useEffect(() => {
    if (points.length > 0) {
      try {
        map.fitBounds(L.latLngBounds(points), { padding: [18, 18], maxZoom: 8 })
      } catch {}
    }
  }, [map, points])
  return null
}

export default function TravelMiniMap({ arcs, routes }: Props) {
  const providerKey = useUIStore(s => s.mapProvider)
  const provider = getMapProvider(providerKey)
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
      style={{ width: '100%', height: '100%', background: '#c8d8e8' }}
      zoomControl={false}
      attributionControl={false}
      dragging={false}
      scrollWheelZoom={false}
      doubleClickZoom={false}
      keyboard={false}
      touchZoom={false}
    >
      <TileLayer key={providerKey} url={provider.url} attribution={provider.attribution} />
      <BoundsFitter points={allPoints} />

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
