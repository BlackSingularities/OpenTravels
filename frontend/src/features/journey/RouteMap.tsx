import { useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, TileLayer, Polyline, CircleMarker, useMap } from 'react-leaflet'
import L from 'leaflet'
import { useMapTiles } from '../../hooks/useMapTiles'

export type LatLng = [number, number]

export interface MapLayer {
  points: LatLng[]
  color: string
  dashed?: boolean
}

export interface MapPin {
  at: LatLng
  color: string
  label?: string
}

/** Coordinates come as [lat, lng] arrays or legacy "lat, lng" strings. */
export function toLatLng(value: unknown): LatLng | null {
  if (Array.isArray(value) && value.length >= 2) {
    const [a, b] = value.map(Number)
    return Number.isFinite(a) && Number.isFinite(b) && (a !== 0 || b !== 0) ? [a, b] : null
  }
  if (typeof value === 'string') {
    const [a, b] = value.split(',').map(v => parseFloat(v.trim()))
    return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null
  }
  return null
}

/** Great-circle path between two points; longitudes are unwrapped so a
 *  trans-Pacific flight draws one arc instead of a line across the map. */
export function greatCircle(from: LatLng, to: LatLng, steps = 64): LatLng[] {
  const rad = Math.PI / 180
  const [lat1, lon1] = [from[0] * rad, from[1] * rad]
  const [lat2, lon2] = [to[0] * rad, to[1] * rad]
  const d = 2 * Math.asin(Math.sqrt(Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2))
  if (!d) return [from, to]
  const out: LatLng[] = []
  let prevLon: number | null = null
  for (let i = 0; i <= steps; i++) {
    const f = i / steps
    const A = Math.sin((1 - f) * d) / Math.sin(d)
    const B = Math.sin(f * d) / Math.sin(d)
    const x = A * Math.cos(lat1) * Math.cos(lon1) + B * Math.cos(lat2) * Math.cos(lon2)
    const y = A * Math.cos(lat1) * Math.sin(lon1) + B * Math.cos(lat2) * Math.sin(lon2)
    const z = A * Math.sin(lat1) + B * Math.sin(lat2)
    const lat = Math.atan2(z, Math.sqrt(x * x + y * y)) / rad
    let lon = Math.atan2(y, x) / rad
    if (prevLon != null) {
      while (lon - prevLon > 180) lon -= 360
      while (lon - prevLon < -180) lon += 360
    }
    prevLon = lon
    out.push([lat, lon])
  }
  return out
}

function Fit({ points }: { points: LatLng[] }) {
  const map = useMap()
  useEffect(() => {
    if (!points.length) return
    try {
      if (points.length === 1) map.setView(points[0], 13)
      else map.fitBounds(L.latLngBounds(points), { padding: [18, 18], maxZoom: 14 })
    } catch { /* map not sized yet */ }
  }, [map, points])
  return null
}

/** Small non-interactive map. Leaflet is mounted only once the box scrolls
 *  near the viewport — a long journey can carry dozens of these. */
export default function RouteMap({ layers, pins = [], className = '' }: { layers: MapLayer[]; pins?: MapPin[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const tiles = useMapTiles()

  useEffect(() => {
    if (visible || !ref.current) return
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { setVisible(true); io.disconnect() }
    }, { rootMargin: '300px 0px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [visible])

  const all = useMemo(() => [...layers.flatMap(l => l.points), ...pins.map(p => p.at)], [layers, pins])

  return (
    <div ref={ref} className={`jr-map ${className}`.trim()} aria-hidden="true">
      {visible && all.length > 0 && (
        <MapContainer
          center={all[0]}
          zoom={5}
          zoomControl={false}
          attributionControl={false}
          dragging={false}
          scrollWheelZoom={false}
          doubleClickZoom={false}
          touchZoom={false}
          keyboard={false}
          boxZoom={false}
          style={{ width: '100%', height: '100%' }}
        >
          <TileLayer key={tiles.key} url={tiles.url} />
          <Fit points={all} />
          {layers.map((l, i) => (
            <Polyline key={i} positions={l.points} pathOptions={{ color: l.color, weight: 3, opacity: 0.9, dashArray: l.dashed ? '6 7' : undefined }} />
          ))}
          {layers.map((l, i) => l.points.length > 1 && (
            <CircleMarker key={`s${i}`} center={l.points[0]} radius={4} pathOptions={{ color: '#fff', weight: 2, fillColor: l.color, fillOpacity: 1 }} />
          ))}
          {layers.map((l, i) => l.points.length > 1 && (
            <CircleMarker key={`e${i}`} center={l.points[l.points.length - 1]} radius={5} pathOptions={{ color: l.color, weight: 2, fillColor: '#fff', fillOpacity: 1 }} />
          ))}
          {pins.map((p, i) => (
            <CircleMarker key={`p${i}`} center={p.at} radius={5} pathOptions={{ color: '#fff', weight: 2, fillColor: p.color, fillOpacity: 1 }} />
          ))}
        </MapContainer>
      )}
    </div>
  )
}
