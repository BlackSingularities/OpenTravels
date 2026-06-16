import { useEffect } from 'react'
import { MapContainer, TileLayer, Polyline, CircleMarker, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

interface Arc {
  from: [number, number]
  to: [number, number]
}

function BoundsFitter({ arcs }: { arcs: Arc[] }) {
  const map = useMap()
  useEffect(() => {
    const pts: [number, number][] = arcs.flatMap(a => [a.from, a.to])
    if (pts.length > 0) {
      try {
        map.fitBounds(L.latLngBounds(pts), { padding: [18, 18], maxZoom: 8 })
      } catch {}
    }
  }, [map, arcs])
  return null
}

export default function TravelMiniMap({ arcs }: { arcs: Arc[] }) {
  if (arcs.length === 0) return null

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
      <TileLayer
        url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}{r}.png"
      />
      <BoundsFitter arcs={arcs} />
      {arcs.map((arc, i) => (
        <Polyline
          key={i}
          positions={[arc.from, arc.to]}
          color="#e53e3e"
          weight={2}
          opacity={0.85}
          dashArray="6 10"
        />
      ))}
      {arcs.flatMap((arc, i) => [
        <CircleMarker key={`f${i}`} center={arc.from} radius={3.5} color="white" fillColor="#e53e3e" fillOpacity={1} weight={1.5} />,
        <CircleMarker key={`t${i}`} center={arc.to}   radius={3.5} color="white" fillColor="#e53e3e" fillOpacity={1} weight={1.5} />,
      ])}
    </MapContainer>
  )
}
