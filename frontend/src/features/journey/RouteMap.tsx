import { useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, TileLayer, Polyline, CircleMarker, Marker, useMap } from '../../lib/leaflet-react'
import L from 'leaflet'
import { useMapTiles } from '../../hooks/useMapTiles'
import { imgTag, queuedDivIcon } from '../../components/map/mapVisuals'

export type LatLng = [number, number]

export interface MapLayer {
  id?: string
  points: LatLng[]
  color: string
  dashed?: boolean
}

export interface MapPin {
  id?: string
  at: LatLng
  color: string
  label?: string
  /** Shown as a small thumbnail instead of a dot (day photos). */
  image?: string
  onClick?: () => void
}

// thumbnails are cached per URL — the map bindings replace the icon whenever the object changes
const THUMBS = new Map<string, L.DivIcon>()
function thumbIcon(src: string): L.DivIcon {
  let icon = THUMBS.get(src)
  if (!icon) {
    icon = queuedDivIcon({ className: 'jr-map-thumb', html: imgTag(src), iconSize: [30, 30], iconAnchor: [15, 15] })
    THUMBS.set(src, icon)
  }
  return icon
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

function Fit({ points, focus }: { points: LatLng[]; focus: LatLng[] | null }) {
  const map = useMap()
  const first = useRef(true)
  useEffect(() => {
    const target = focus && focus.length ? focus : points
    if (!target.length) return
    try {
      // first frame snaps into place; later changes (hovering an item) fly
      if (first.current) {
        first.current = false
        if (target.length === 1) map.setView(target[0], 13)
        else map.fitBounds(L.latLngBounds(target), { padding: [22, 22], maxZoom: 14 })
      } else if (target.length === 1) {
        map.flyTo(target[0], Math.max(map.getZoom(), 12), { duration: 0.6 })
      } else {
        map.flyToBounds(L.latLngBounds(target), { padding: [26, 26], maxZoom: 14, duration: 0.6 })
      }
    } catch { /* map not sized yet */ }
  }, [map, points, focus])
  return null
}

/** Small non-interactive map. Leaflet is mounted only once the box scrolls
 *  near the viewport — a long journey can carry dozens of these. */
const NO_PINS: MapPin[] = []

export default function RouteMap({ layers, pins = NO_PINS, className = '', activeId = null }: {
  layers: MapLayer[]
  pins?: MapPin[]
  className?: string
  /** Item to highlight — the map flies to it and dims everything else. */
  activeId?: string | null
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const tiles = useMapTiles()

  // mounted when the box comes within 300 px, unmounted again once it is
  // more than ~2 screens away — a long journey would otherwise keep a hundred
  // Leaflet maps (tiles, SVG, listeners) alive after one scroll through
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = visible
      ? new IntersectionObserver(entries => {
        if (entries.every(e => !e.isIntersecting)) setVisible(false)
      }, { rootMargin: '1600px 0px' })
      : new IntersectionObserver(entries => {
        if (entries.some(e => e.isIntersecting)) setVisible(true)
      }, { rootMargin: '300px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [visible])

  const all = useMemo(() => [...layers.flatMap(l => l.points), ...pins.map(p => p.at)], [layers, pins])
  const focus = useMemo(() => {
    if (!activeId) return null
    const pts = [...layers.filter(l => l.id === activeId).flatMap(l => l.points), ...pins.filter(p => p.id === activeId).map(p => p.at)]
    return pts.length ? pts : null
  }, [activeId, layers, pins])
  const dim = (id?: string) => !!focus && id !== activeId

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
          <Fit points={all} focus={focus} />
          {layers.map((l, i) => (
            <Polyline
              key={i}
              positions={l.points}
              className={l.dashed ? undefined : 'jr-map-route'}
              pathOptions={{
                color: l.color,
                weight: focus && l.id === activeId ? 5 : 3,
                opacity: dim(l.id) ? 0.22 : 0.92,
                dashArray: l.dashed ? '6 7' : undefined,
              }}
            />
          ))}
          {layers.map((l, i) => l.points.length > 1 && (
            <CircleMarker key={`s${i}`} center={l.points[0]} radius={4} pathOptions={{ color: '#fff', weight: 2, fillColor: l.color, fillOpacity: dim(l.id) ? 0.25 : 1, opacity: dim(l.id) ? 0.25 : 1 }} />
          ))}
          {layers.map((l, i) => l.points.length > 1 && (
            <CircleMarker key={`e${i}`} center={l.points[l.points.length - 1]} radius={5} pathOptions={{ color: l.color, weight: 2, fillColor: '#fff', fillOpacity: dim(l.id) ? 0.25 : 1, opacity: dim(l.id) ? 0.25 : 1 }} />
          ))}
          {pins.filter(p => p.image).map((p, i) => (
            <Marker
              key={`t${i}`}
              position={p.at}
              icon={thumbIcon(p.image!)}
              opacity={dim(p.id) ? 0.35 : 1}
              eventHandlers={p.onClick ? { click: p.onClick } : undefined}
            />
          ))}
          {pins.filter(p => !p.image).map((p, i) => (
            <CircleMarker
              key={`p${i}`}
              center={p.at}
              radius={focus && p.id === activeId ? 8 : 5}
              pathOptions={{ color: '#fff', weight: 2, fillColor: p.color, fillOpacity: dim(p.id) ? 0.25 : 1, opacity: dim(p.id) ? 0.3 : 1 }}
            />
          ))}
        </MapContainer>
      )}
    </div>
  )
}
