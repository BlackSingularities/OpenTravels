import { useState, useEffect, useCallback, useRef } from 'react'
import { MapContainer, TileLayer, Polyline, Marker, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MAP_PROVIDERS, DEFAULT_MAP_PROVIDER } from '../../config/mapProviders'
import { useUIStore } from '../../stores/uiStore'
import { editorApi } from '../../api/editor'
import client from '../../api/client'
import { withBase } from '../../config/env'
import type { GpxStats } from '../../types'
import { FileUp, Link2, Loader2, Pencil, Redo2, RefreshCw, Route, Ruler, Save, Trash2, Undo2, X } from 'lucide-react'

type LatLng = [number, number]
type Profile = 'driving' | 'walking' | 'cycling' | 'straight'

const PROFILE_LABELS: Record<Profile, string> = {
  driving: 'Drogami (auto)',
  walking: 'Pieszo',
  cycling: 'Rowerem',
  straight: 'Linia prosta',
}

// ── geometry helpers ──────────────────────────────────────────────────────────

function perpDist(p: LatLng, a: LatLng, b: LatLng): number {
  const [x, y] = p, [x1, y1] = a, [x2, y2] = b
  const dx = x2 - x1, dy = y2 - y1
  if (dx === 0 && dy === 0) return Math.hypot(x - x1, y - y1)
  const t = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)
  const tc = Math.max(0, Math.min(1, t))
  return Math.hypot(x - (x1 + tc * dx), y - (y1 + tc * dy))
}

// Douglas–Peucker simplification (epsilon in degrees).
function simplify(points: LatLng[], epsilon: number): LatLng[] {
  if (points.length < 3) return points
  let maxD = 0, idx = 0
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpDist(points[i], points[0], points[points.length - 1])
    if (d > maxD) { maxD = d; idx = i }
  }
  if (maxD > epsilon) {
    const left = simplify(points.slice(0, idx + 1), epsilon)
    const right = simplify(points.slice(idx), epsilon)
    return [...left.slice(0, -1), ...right]
  }
  return [points[0], points[points.length - 1]]
}

function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371, toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b[0] - a[0]), dLon = toRad(b[1] - a[1])
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)))
}

function pathDistanceKm(points: LatLng[]): number {
  let total = 0
  for (let i = 0; i < points.length - 1; i++) total += haversineKm(points[i], points[i + 1])
  return Math.round(total * 100) / 100
}

function toGpx(points: LatLng[]): string {
  const pts = points
    .map(([lat, lon]) => `    <trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"/>`)
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Travels 2.0 GPX Studio" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>Trasa</name><trkseg>
${pts}
  </trkseg></trk>
</gpx>`
}

interface GeoResult {
  lat: number
  lon: number
  display_name: string
}

// Forward geocoding through the backend proxy (shared UA, rate limit, cache).
async function forwardGeocode(query: string): Promise<GeoResult[]> {
  try {
    const { data } = await client.get('/geocode/search', { params: { q: query, limit: 6 } })
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

// Parse a "lat,lng" string into a LatLng pair.
function parseCoordStr(s?: string): LatLng | null {
  if (!s) return null
  const parts = s.split(',').map(p => parseFloat(p.trim()))
  if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
    return [parts[0], parts[1]]
  }
  return null
}

async function parseGpxUrl(url: string): Promise<LatLng[]> {
  try {
    const text = await fetch(withBase(url)).then(r => r.text())
    const doc = new DOMParser().parseFromString(text, 'application/xml')
    return Array.from(doc.querySelectorAll('trkpt')).flatMap(pt => {
      const lat = parseFloat(pt.getAttribute('lat') ?? '')
      const lon = parseFloat(pt.getAttribute('lon') ?? '')
      return isNaN(lat) || isNaN(lon) ? [] : ([[lat, lon]] as LatLng[])
    })
  } catch {
    return []
  }
}

// ── map sub-components ─────────────────────────────────────────────────────────

function ClickCatcher({ onClick }: { onClick: (p: LatLng) => void }) {
  useMapEvents({ click(e) { onClick([e.latlng.lat, e.latlng.lng]) } })
  return null
}

function FitOnce({ points }: { points: LatLng[] }) {
  const map = useMap()
  const done = useRef(false)
  useEffect(() => {
    if (!done.current && points.length > 1) {
      done.current = true
      try { map.fitBounds(points as L.LatLngBoundsExpression, { padding: [30, 30] }) } catch { /* ignore */ }
    }
  }, [map, points])
  return null
}

const wpIcon = L.divIcon({
  className: 'route-wp',
  html: '<div style="width:14px;height:14px;border-radius:50%;background:#6366f1;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.3)"></div>',
  iconSize: [14, 14], iconAnchor: [7, 7],
})

// ── main ───────────────────────────────────────────────────────────────────────

interface RouteEditorProps {
  transportType: 'flight' | 'car_trip' | 'other_transport'
  itemId: string
  initialGpxUrl?: string
  /** "lat,lng" of the transport's start/end — used to auto-connect start→stop. */
  initialStartCoord?: string
  initialEndCoord?: string
  onClose: () => void
  onSaved: (url: string, stats: GpxStats, startCoord?: string, endCoord?: string) => void
}

// Imperatively pan/zoom the map to a target (search result, auto-connect).
function PanTo({ target }: { target: { c: LatLng; z: number } | null }) {
  const map = useMap()
  useEffect(() => {
    if (target) map.setView(target.c, target.z)
  }, [map, target])
  return null
}

export default function RouteEditor({ transportType, itemId, initialGpxUrl, initialStartCoord, initialEndCoord, onClose, onSaved }: RouteEditorProps) {
  const { mapProvider } = useUIStore()
  const provider = MAP_PROVIDERS[mapProvider] ?? MAP_PROVIDERS[DEFAULT_MAP_PROVIDER]

  const [waypoints, setWaypoints] = useState<LatLng[]>([])
  const [geometry, setGeometry] = useState<LatLng[]>([])
  const [profile, setProfile] = useState<Profile>(transportType === 'car_trip' ? 'driving' : 'straight')
  const [history, setHistory] = useState<LatLng[][]>([])
  const [future, setFuture] = useState<LatLng[][]>([])
  const [routing, setRouting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadedTrack, setLoadedTrack] = useState<LatLng[]>([])
  const [info, setInfo] = useState<string | null>(null)
  // Address search
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<GeoResult[]>([])
  const [searching, setSearching] = useState(false)
  const [panTarget, setPanTarget] = useState<{ c: LatLng; z: number } | null>(null)
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const seededRef = useRef(false)

  const startCoord = parseCoordStr(initialStartCoord)
  const endCoord = parseCoordStr(initialEndCoord)
  const canConnect = !!(startCoord && endCoord)

  // Load an existing GPX into the editor (simplified into editable waypoints).
  useEffect(() => {
    if (!initialGpxUrl) return
    parseGpxUrl(initialGpxUrl).then(track => {
      if (track.length < 2) return
      setLoadedTrack(track)
      const eps = 0.0008
      const wp = simplify(track, eps)
      setWaypoints(wp.length > 60 ? wp.filter((_, i) => i % Math.ceil(wp.length / 60) === 0) : wp)
      setGeometry(track)
      setProfile('straight')
    })
  }, [initialGpxUrl])

  // Auto-connect start→stop: when there is no existing GPX but the transport
  // already has both coordinates, seed the two waypoints and let the routing
  // effect draw the line between them. Runs once.
  useEffect(() => {
    if (seededRef.current || initialGpxUrl) return
    const s = parseCoordStr(initialStartCoord)
    const e = parseCoordStr(initialEndCoord)
    if (!s || !e) return
    seededRef.current = true
    setWaypoints([s, e])
    setProfile(transportType === 'car_trip' ? 'driving' : 'straight')
    setInfo('Połączono punkty start → meta. Dostosuj profil lub dodaj punkty pośrednie.')
  }, [initialStartCoord, initialEndCoord, initialGpxUrl, transportType])

  const pushHistory = useCallback((wp: LatLng[]) => {
    setHistory(h => [...h.slice(-40), wp])
    setFuture([])
  }, [])

  // Recompute geometry when waypoints or profile change.
  useEffect(() => {
    let cancelled = false
    if (waypoints.length < 2) { setGeometry(waypoints); return }
    if (profile === 'straight') { setGeometry(waypoints); return }
    setRouting(true)
    client.post('/routing/route', { profile, points: waypoints })
      .then(({ data }) => {
        if (cancelled) return
        if (data?.snapped && Array.isArray(data.geometry) && data.geometry.length >= 2) {
          setGeometry(data.geometry)
          setInfo(null)
        } else {
          setGeometry(waypoints)
          setInfo('Nie udało się dopasować do dróg — pokazuję linię prostą.')
        }
      })
      .catch(() => { if (!cancelled) { setGeometry(waypoints); setInfo('Błąd routingu — linia prosta.') } })
      .finally(() => { if (!cancelled) setRouting(false) })
    return () => { cancelled = true }
  }, [waypoints, profile])

  const addWaypoint = (p: LatLng) => { pushHistory(waypoints); setWaypoints(w => [...w, p]) }

  // ── address search ────────────────────────────────────────────────────────
  const handleSearchChange = (q: string) => {
    setSearch(q)
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
    if (q.trim().length < 3) { setResults([]); setSearching(false); return }
    setSearching(true)
    searchDebounceRef.current = setTimeout(async () => {
      const r = await forwardGeocode(q.trim())
      setResults(r)
      setSearching(false)
    }, 600)
  }

  // Pick a search result → append it as a waypoint and fly there.
  const handlePickResult = (r: GeoResult) => {
    const p: LatLng = [r.lat, r.lon]
    addWaypoint(p)
    setPanTarget({ c: p, z: waypoints.length ? 13 : 11 })
    setSearch('')
    setResults([])
    setSearching(false)
  }

  // Connect the transport's start & end coordinates into a fresh 2-point route.
  const connectStartEnd = () => {
    const s = parseCoordStr(initialStartCoord)
    const e = parseCoordStr(initialEndCoord)
    if (!s || !e) return
    pushHistory(waypoints)
    setWaypoints([s, e])
    if (transportType === 'car_trip' && profile === 'straight') setProfile('driving')
    setLoadedTrack([])
    setPanTarget(null)
    setInfo('Połączono punkty start → meta.')
  }
  const moveWaypoint = (i: number, p: LatLng) => {
    pushHistory(waypoints)
    setWaypoints(w => w.map((x, j) => (j === i ? p : x)))
  }
  const removeWaypoint = (i: number) => { pushHistory(waypoints); setWaypoints(w => w.filter((_, j) => j !== i)) }

  const undo = () => {
    setHistory(h => {
      if (!h.length) return h
      setFuture(f => [waypoints, ...f])
      setWaypoints(h[h.length - 1])
      return h.slice(0, -1)
    })
  }
  const redo = () => {
    setFuture(f => {
      if (!f.length) return f
      setHistory(h => [...h, waypoints])
      setWaypoints(f[0])
      return f.slice(1)
    })
  }
  const reverse = () => { pushHistory(waypoints); setWaypoints(w => [...w].reverse()) }
  const clearAll = () => { pushHistory(waypoints); setWaypoints([]); setGeometry([]); setLoadedTrack([]) }
  const simplifyTrack = () => {
    const src = geometry.length > waypoints.length ? geometry : waypoints
    if (src.length < 3) return
    pushHistory(waypoints)
    const wp = simplify(src, 0.0015)
    setWaypoints(wp)
    if (profile === 'straight') setGeometry(wp)
  }

  const distanceKm = pathDistanceKm(geometry.length ? geometry : waypoints)

  const handleSave = async () => {
    const path = geometry.length >= 2 ? geometry : waypoints
    if (path.length < 2) { setInfo('Dodaj co najmniej 2 punkty.'); return }
    setSaving(true)
    try {
      const gpx = toGpx(path)
      const file = new File([gpx], 'trasa.gpx', { type: 'application/gpx+xml' })
      const res = await editorApi.uploadGpx(transportType, itemId, file)
      const stats = (res.stats ?? {}) as unknown as GpxStats
      const sc = stats.startCoord, ec = stats.endCoord
      onSaved(res.url, stats, sc ? `${sc[0]},${sc[1]}` : undefined, ec ? `${ec[0]},${ec[1]}` : undefined)
      onClose()
    } catch {
      setInfo('Błąd zapisu trasy.')
    } finally {
      setSaving(false)
    }
  }

  const handleExport = () => {
    const path = geometry.length >= 2 ? geometry : waypoints
    if (path.length < 2) return
    const blob = new Blob([toGpx(path)], { type: 'application/gpx+xml' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'trasa.gpx'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const center: LatLng = waypoints[0] ?? loadedTrack[0] ?? [52.0, 19.0]

  const btn: React.CSSProperties = {
    fontSize: '0.8rem', padding: '4px 10px', borderRadius: 6,
    border: '1px solid var(--border-color)', background: 'var(--bg-secondary)',
    color: 'var(--text-primary)', cursor: 'pointer',
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 4000, background: 'var(--bg-primary)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid var(--border-color)' }}>
        <strong style={{ marginRight: 8 }}><Route size={14} /> Edytor trasy GPX</strong>
        <select value={profile} onChange={e => setProfile(e.target.value as Profile)} style={btn}>
          {(Object.keys(PROFILE_LABELS) as Profile[]).map(p => <option key={p} value={p}>{PROFILE_LABELS[p]}</option>)}
        </select>
        {canConnect && (
          <button type="button" style={btn} onClick={connectStartEnd} title="Połącz współrzędne start i meta z formularza">
            <Link2 size={12} /> Start→Meta
          </button>
        )}
        <button type="button" style={btn} onClick={undo} disabled={!history.length}><Undo2 size={12} /> Cofnij</button>
        <button type="button" style={btn} onClick={redo} disabled={!future.length}><Redo2 size={12} /> Ponów</button>
        <button type="button" style={btn} onClick={reverse} disabled={waypoints.length < 2}><RefreshCw size={12} /> Odwróć</button>
        <button type="button" style={btn} onClick={simplifyTrack} disabled={(geometry.length || waypoints.length) < 3}><Pencil size={12} /> Uprość</button>
        <button type="button" style={btn} onClick={clearAll} disabled={!waypoints.length}><Trash2 size={12} /> Wyczyść</button>
        <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginLeft: 'auto' }}>
          {routing ? <><Loader2 className="app-spin" size={12} /> Wyznaczanie…</> : <><Ruler size={12} /> {distanceKm} km · {waypoints.length} pkt</>}
        </span>
        <button type="button" style={btn} onClick={handleExport} disabled={(geometry.length || waypoints.length) < 2}><FileUp size={12} /> Eksport</button>
        <button type="button" style={{ ...btn, background: 'var(--accent-primary)', color: '#fff' }} onClick={handleSave} disabled={saving || (geometry.length || waypoints.length) < 2}>
          {saving ? <><Loader2 className="app-spin" size={12} /> Zapis…</> : <><Save size={12} /> Zapisz trasę</>}
        </button>
        <button type="button" style={btn} onClick={onClose}><X size={12} /> Zamknij</button>
      </div>
      {info && <div style={{ padding: '4px 14px', fontSize: '0.8rem', color: 'var(--color-warning, #f59e0b)' }}>{info}</div>}
      <div style={{ padding: '4px 14px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
        Klik na mapie = dodaj punkt · przeciągnij punkt = przesuń · klik na punkt = usuń.
      </div>

      {/* Address search — add a waypoint by place name */}
      <div style={{ position: 'relative', padding: '0 14px 8px', maxWidth: 460 }}>
        <input
          type="text"
          value={search}
          onChange={e => handleSearchChange(e.target.value)}
          placeholder="Szukaj miejsca / adresu (dodaje punkt)…"
          autoComplete="off"
          style={{
            width: '100%', padding: '6px 10px', fontSize: '0.85rem', borderRadius: 6,
            border: '1px solid var(--border-color)', background: 'var(--bg-secondary)',
            color: 'var(--text-primary)',
          }}
        />
        {(searching || results.length > 0) && (
          <div style={{
            position: 'absolute', top: '100%', left: 14, right: 14, zIndex: 1200,
            marginTop: -4, background: 'var(--bg-primary)', border: '1px solid var(--border-color)',
            borderRadius: 8, maxHeight: 220, overflowY: 'auto', boxShadow: '0 6px 20px rgba(0,0,0,0.18)',
          }}>
            {searching && results.length === 0 && (
              <div style={{ padding: '8px 12px', fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                Szukam…
              </div>
            )}
            {results.map((r, i) => (
              <div
                key={`${r.lat},${r.lon},${i}`}
                onClick={() => handlePickResult(r)}
                style={{
                  padding: '8px 12px', fontSize: '0.82rem', cursor: 'pointer',
                  borderBottom: i < results.length - 1 ? '1px solid var(--border-color)' : 'none',
                  color: 'var(--text-primary)',
                }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-secondary)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                {r.display_name}
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ flex: 1, minHeight: 0 }}>
        <MapContainer center={center} zoom={waypoints.length ? 11 : 5} style={{ height: '100%', width: '100%' }} scrollWheelZoom>
          <TileLayer url={provider.url} attribution={provider.attribution} />
          <ClickCatcher onClick={addWaypoint} />
          <FitOnce points={loadedTrack.length ? loadedTrack : waypoints} />
          <PanTo target={panTarget} />
          {geometry.length >= 2 && <Polyline positions={geometry} color="#6366f1" weight={4} opacity={0.85} />}
          {waypoints.map((wp, i) => (
            <Marker
              key={i} position={wp} icon={wpIcon} draggable
              eventHandlers={{
                dragend: e => moveWaypoint(i, [(e.target as L.Marker).getLatLng().lat, (e.target as L.Marker).getLatLng().lng]),
                click: () => removeWaypoint(i),
              }}
            />
          ))}
        </MapContainer>
      </div>
    </div>
  )
}
