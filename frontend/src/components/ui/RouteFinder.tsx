import { useEffect, useMemo, useState } from 'react'
import { MapContainer, TileLayer, Marker, CircleMarker, Polyline, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import { Loader2, Navigation, Save, Trash2, Route as RouteIcon } from 'lucide-react'
import { MAP_PROVIDERS, DEFAULT_MAP_PROVIDER } from '../../config/mapProviders'
import { editorApi } from '../../api/editor'
import { useUIStore } from '../../stores/uiStore'

// Fix Leaflet default marker icons in Vite builds (idempotent — safe if set elsewhere)
delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl
L.Icon.Default.mergeOptions({ iconUrl: markerIcon, iconRetinaUrl: markerIcon2x, shadowUrl: markerShadow })

type LatLon = [number, number]

const MODES: Array<{ value: string; label: string }> = [
  { value: 'car', label: '🚗 Samochód' },
  { value: 'train', label: '🚆 Pociąg' },
  { value: 'metro', label: '🚇 Metro' },
  { value: 'bike', label: '🚲 Rower' },
]

interface RouteFinderProps {
  transportType: 'car_trip' | 'other_transport' | 'flight'
  itemId: string | null
  fromCoords?: string
  toCoords?: string
  defaultMode?: string
  onSaved: (url: string, stats: Record<string, unknown> | undefined) => void
}

function parseCoords(s?: string): LatLon | null {
  if (!s) return null
  const parts = String(s).split(',').map(p => parseFloat(p.trim()))
  if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) return [parts[0], parts[1]]
  return null
}

function formatDuration(min: number | null): string {
  if (!min || min <= 0) return ''
  const h = Math.floor(min / 60)
  const m = min % 60
  return h ? `${h}h ${String(m).padStart(2, '0')}min` : `${m}min`
}

function FitToRoute({ points }: { points: LatLon[] }) {
  const map = useMap()
  useEffect(() => {
    if (points.length >= 2) map.fitBounds(points as unknown as L.LatLngBoundsExpression, { padding: [24, 24] })
  }, [map, points])
  return null
}

function ClickToAddWaypoint({ onAdd }: { onAdd: (p: LatLon) => void }) {
  useMapEvents({ click(e) { onAdd([e.latlng.lat, e.latlng.lng]) } })
  return null
}

/**
 * Route finder for transport records — computes a car/train/metro/bike route
 * between the record's from/to coordinates (plus optional waypoints clicked on
 * the map), previews it, and saves it as the record's GPX track.
 */
export default function RouteFinder({ transportType, itemId, fromCoords, toCoords, defaultMode, onSaved }: RouteFinderProps) {
  const { mapProvider } = useUIStore()
  const provider = MAP_PROVIDERS[mapProvider] ?? MAP_PROVIDERS[DEFAULT_MAP_PROVIDER]
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState(defaultMode ?? 'car')
  const [waypoints, setWaypoints] = useState<LatLon[]>([])
  const [geometry, setGeometry] = useState<LatLon[]>([])
  const [distanceKm, setDistanceKm] = useState<number | null>(null)
  const [durationMin, setDurationMin] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const from = parseCoords(fromCoords)
  const to = parseCoords(toCoords)
  const ready = !!from && !!to
  const points = useMemo<LatLon[]>(
    () => [from, ...waypoints, to].filter((p): p is LatLon => !!p),
    [fromCoords, toCoords, waypoints], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const center: LatLon = from ?? to ?? [52, 19]

  // Reset a stale preview whenever the inputs change
  useEffect(() => { setGeometry([]); setDistanceKm(null); setDurationMin(null) }, [mode, fromCoords, toCoords, waypoints])

  const preview = async () => {
    if (!ready) { setError('Ustaw współrzędne „skąd" i „dokąd", aby wyznaczyć trasę.'); return }
    setLoading(true); setError(null)
    try {
      const res = await editorApi.routePreview(mode, points)
      setGeometry(res.geometry as LatLon[])
      setDistanceKm(res.distanceKm)
      setDurationMin(res.durationMin)
      if (!res.geometry?.length) setError('Nie udało się wyznaczyć trasy dla tych punktów.')
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Nie udało się wyznaczyć trasy.')
      setGeometry([])
    } finally {
      setLoading(false)
    }
  }

  const save = async () => {
    if (!itemId) { setError('Najpierw zapisz transport, aby dodać trasę.'); return }
    if (!geometry.length) { setError('Najpierw wyznacz trasę.'); return }
    setSaving(true); setError(null)
    try {
      const res = await editorApi.routeSaveGpx(transportType, itemId, mode, points)
      onSaved(res.url, res.stats)
      setOpen(false)
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Nie udało się zapisać trasy.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="route-finder">
      <button type="button" className="route-finder-toggle" onClick={() => setOpen(o => !o)}>
        <RouteIcon size={15} />
        {open ? 'Ukryj wyznaczanie trasy' : 'Wyznacz trasę (samochód / pociąg / metro)'}
      </button>

      {open && (
        <div className="route-finder-body">
          <div className="route-finder-modes">
            {MODES.map(m => (
              <button
                key={m.value}
                type="button"
                className={`route-finder-mode${mode === m.value ? ' active' : ''}`}
                onClick={() => setMode(m.value)}
              >
                {m.label}
              </button>
            ))}
          </div>

          {!ready && (
            <div className="route-finder-hint">
              Ustaw współrzędne „skąd" i „dokąd" powyżej — trasa zostanie wyznaczona między nimi.
              Kliknij mapę, aby dodać punkty pośrednie.
            </div>
          )}

          <MapContainer center={center} zoom={ready ? 8 : 4} style={{ height: 280, borderRadius: 8 }} scrollWheelZoom>
            <TileLayer url={provider.url} attribution={provider.attribution} />
            <ClickToAddWaypoint onAdd={p => setWaypoints(w => [...w, p])} />
            {from && <Marker position={from} />}
            {to && <Marker position={to} />}
            {waypoints.map((w, i) => (
              <CircleMarker key={i} center={w} radius={6} pathOptions={{ color: '#6366f1', fillColor: '#6366f1', fillOpacity: 0.9 }} />
            ))}
            {geometry.length > 1 && <Polyline positions={geometry} color="#6366f1" weight={4} opacity={0.85} />}
            {geometry.length > 1 && <FitToRoute points={geometry} />}
          </MapContainer>

          <div className="route-finder-controls">
            {waypoints.length > 0 && (
              <button type="button" className="route-finder-clear" onClick={() => setWaypoints([])}>
                <Trash2 size={13} /> Wyczyść punkty pośrednie ({waypoints.length})
              </button>
            )}
            <button type="button" className="btn-primary route-finder-go" onClick={preview} disabled={loading || !ready}>
              {loading ? <Loader2 size={15} className="spin-icon" /> : <Navigation size={15} />}
              {loading ? 'Wyznaczanie...' : 'Wyznacz trasę'}
            </button>
            {geometry.length > 1 && (
              <button type="button" className="btn-primary route-finder-save" onClick={save} disabled={saving || !itemId} title={!itemId ? 'Najpierw zapisz transport' : undefined}>
                {saving ? <Loader2 size={15} className="spin-icon" /> : <Save size={15} />}
                {saving ? 'Zapisywanie...' : 'Zapisz jako trasę GPX'}
              </button>
            )}
          </div>

          {geometry.length > 1 && (
            <div className="route-finder-stats">
              {distanceKm != null && <span>📏 {distanceKm} km</span>}
              {durationMin != null && durationMin > 0 && <span>⏱ {formatDuration(durationMin)}</span>}
            </div>
          )}

          {error && <div className="route-finder-error">{error}</div>}
        </div>
      )}
    </div>
  )
}
