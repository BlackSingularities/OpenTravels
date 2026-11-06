import { useState, useEffect, useRef } from 'react'
import { MapContainer, TileLayer, Polyline, useMap } from 'react-leaflet'
import type L from 'leaflet'
import { editorApi } from '../../../api/editor'
import { useUIStore } from '../../../stores/uiStore'
import { MAP_PROVIDERS, DEFAULT_MAP_PROVIDER } from '../../../config/mapProviders'
import { withBase } from '../../../config/env'
import RouteEditor from '../../../components/map/RouteEditor'
import type { GpxStats } from '../../../types'
import { ChevronDown, ChevronUp, Clock, Crown, Loader2, LockKeyhole, MapPin, Pencil, RefreshCw, Route, Ruler, Trash2, TrendingUp, Upload } from 'lucide-react'
import { useSubscription } from '../../../components/premium/PremiumGate'

// ── GPX map: parse .gpx URL → polyline ───────────────────────────────────────

function FitBounds({ coords }: { coords: [number, number][] }) {
  const map = useMap()
  useEffect(() => {
    if (coords.length > 1) {
      map.fitBounds(coords as unknown as L.LatLngBoundsExpression, { padding: [16, 16] })
    }
  }, [map, coords])
  return null
}

function GpxMapPreview({ gpxUrl }: { gpxUrl: string }) {
  const { mapProvider } = useUIStore()
  const provider = MAP_PROVIDERS[mapProvider] ?? MAP_PROVIDERS[DEFAULT_MAP_PROVIDER]
  const [coords, setCoords] = useState<[number, number][]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetch(withBase(gpxUrl))
      .then(r => r.text())
      .then(text => {
        if (cancelled) return
        const parser = new DOMParser()
        const doc = parser.parseFromString(text, 'application/xml')
        const pts = Array.from(doc.querySelectorAll('trkpt'))
        const parsed: [number, number][] = pts.flatMap(pt => {
          const lat = parseFloat(pt.getAttribute('lat') ?? '')
          const lon = parseFloat(pt.getAttribute('lon') ?? '')
          return isNaN(lat) || isNaN(lon) ? [] : [[lat, lon]]
        })
        setCoords(parsed)
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [gpxUrl])

  if (loading) return (
    <div style={{ height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-secondary)', borderRadius: 8, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
      <Loader2 className="app-spin" /> Ładowanie trasy...
    </div>
  )
  if (coords.length < 2) return (
    <div style={{ height: 80, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-secondary)', borderRadius: 8, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
      Brak punktów trasy w pliku GPX
    </div>
  )

  const center: [number, number] = [
    coords.reduce((s, c) => s + c[0], 0) / coords.length,
    coords.reduce((s, c) => s + c[1], 0) / coords.length,
  ]

  return (
    <MapContainer center={center} zoom={10} style={{ height: 220, borderRadius: 8 }} zoomControl={true}>
      <TileLayer url={provider.url} attribution={provider.attribution} />
      <Polyline positions={coords} color="#6366f1" weight={3} opacity={0.85} />
      <FitBounds coords={coords} />
    </MapContainer>
  )
}

// ── GPX stats display ─────────────────────────────────────────────────────────

function GpxStatsBadges({ stats }: { stats: GpxStats }) {
  const items = [
    stats.distanceKm ? { label: `${stats.distanceKm} km`, icon: Ruler } : null,
    stats.durationMin != null ? { label: `${Math.floor(stats.durationMin / 60)}h ${stats.durationMin % 60}min`, icon: Clock } : null,
    stats.pointCount ? { label: `${stats.pointCount} pkt`, icon: MapPin } : null,
    stats.elevationGainM ? { label: `+${stats.elevationGainM} m`, icon: TrendingUp } : null,
    stats.elevationLossM ? { label: `-${stats.elevationLossM} m`, icon: TrendingUp } : null,
  ].filter(Boolean)

  if (!items.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.4rem' }}>
      {items.map((item, i) => {
        const Icon = item!.icon
        return (
        <span key={i} style={{
          fontSize: '0.75rem', padding: '2px 8px', borderRadius: 20,
          background: 'rgba(99,102,241,0.12)', color: 'var(--accent-primary)',
          fontWeight: 600,
        }}><Icon size={11} /> {item!.label}</span>
      )})}
    </div>
  )
}

// ── GPX uploader section ──────────────────────────────────────────────────────

export default function GpxSection({
  transportType,
  itemId,
  currentUrl,
  currentStats,
  startCoord,
  endCoord,
  travelId,
  transportSubtype,
  date,
  title,
  onChanged,
}: {
  transportType: 'flight' | 'car_trip' | 'other_transport'
  /** GPX Studio context: the trip's other transports, stays, activities and photos. */
  travelId?: string
  transportSubtype?: string
  date?: string
  title?: string
  itemId: string | null
  currentUrl?: string
  currentStats?: GpxStats
  startCoord?: string
  endCoord?: string
  onChanged: (url: string | null, stats: GpxStats | null, startCoord?: string, endCoord?: string) => void
}) {
  const { data: subscription } = useSubscription()
  const [uploading, setUploading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showMap, setShowMap] = useState(!!currentUrl)
  const [showEditor, setShowEditor] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const filename = currentUrl ? currentUrl.split('/').pop() ?? 'trasa.gpx' : null

  useEffect(() => {
    if (currentUrl) setShowMap(true)
  }, [currentUrl])

  if (subscription && !subscription.features.gpx_editor) return (
    <div className="gpx-premium-lock">
      <div><LockKeyhole /><span><strong>Zaawansowane trasy GPX</strong><small>Importowanie, rysowanie i edycja śladów są dostępne w Premium.</small></span></div>
      <a href="/account"><Crown /> Zobacz plany</a>
    </div>
  )

  const handleUpload = async (file: File) => {
    if (!itemId) return
    setUploading(true)
    setError(null)
    try {
      const res = await editorApi.uploadGpx(transportType, itemId, file)
      const stats = res.stats ? (res.stats as unknown as GpxStats) : null
      const sc = stats?.startCoord
      const ec = stats?.endCoord
      onChanged(
        res.url,
        stats,
        sc ? `${sc[0]},${sc[1]}` : undefined,
        ec ? `${ec[0]},${ec[1]}` : undefined,
      )
      setShowMap(true)
    } catch {
      setError('Błąd wgrywania pliku GPX.')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const handleDelete = async () => {
    if (!itemId || !currentUrl) return
    setDeleting(true)
    try {
      await editorApi.deleteGpx(transportType, itemId)
      onChanged(null, null)
      setShowMap(false)
    } catch {
      setError('Błąd usuwania pliku GPX.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div style={{
      borderRadius: 10, border: '1px solid var(--border-color)',
      background: 'var(--bg-secondary)', padding: '0.75rem 1rem',
      display: 'flex', flexDirection: 'column', gap: '0.6rem',
    }}>
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
          <Route size={14} /> Trasa GPX
        </span>

        {filename && (
          <>
            <button type="button" onClick={() => setShowMap(v => !v)}
              style={{ fontSize: '0.78rem', padding: '2px 8px', borderRadius: 5, border: '1px solid var(--border-color)', background: 'transparent', cursor: 'pointer', color: 'var(--text-primary)' }}>
              {showMap ? <><ChevronUp size={11} /> Ukryj mapę</> : <><ChevronDown size={11} /> Pokaż mapę</>}
            </button>
            <a href={withBase(currentUrl!)} download
              style={{ fontSize: '0.78rem', color: 'var(--accent-primary)', textDecoration: 'none', padding: '2px 8px', border: '1px solid var(--accent-primary)', borderRadius: 5 }}>
              {filename}
            </a>
            <button type="button" disabled={deleting} onClick={handleDelete}
              style={{ fontSize: '0.75rem', color: '#ef4444', padding: '2px 8px', border: '1px solid #ef4444', borderRadius: 5, background: 'transparent', cursor: 'pointer' }}>
              {deleting ? <Loader2 className="app-spin" size={11} /> : <><Trash2 size={11} /> Usuń</>}
            </button>
          </>
        )}

        {!itemId ? (
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
            Zapisz najpierw, aby dodać plik GPX
          </span>
        ) : (
          <label style={{ fontSize: '0.8rem', cursor: 'pointer', padding: '2px 10px', borderRadius: 5, border: '1px dashed var(--border-color)', color: 'var(--text-secondary)' }}>
            {uploading ? <><Loader2 className="app-spin" size={11} /> Wgrywanie...</> : currentUrl ? <><RefreshCw size={11} /> Zastąp GPX</> : <><Upload size={11} /> Wybierz plik .gpx</>}
            <input ref={inputRef} type="file" accept=".gpx,application/gpx+xml" hidden disabled={uploading}
              onChange={e => { const f = e.target.files?.[0]; if (f) handleUpload(f) }} />
          </label>
        )}

        {itemId && (
          <button type="button" onClick={() => setShowEditor(true)}
            style={{ fontSize: '0.8rem', cursor: 'pointer', padding: '2px 10px', borderRadius: 5, border: '1px solid var(--accent-primary)', color: 'var(--accent-primary)', background: 'transparent' }}>
            <Pencil size={11} /> {currentUrl ? 'Edytuj trasę' : 'Narysuj trasę'}
          </button>
        )}
      </div>

      {/* Stats */}
      {currentStats && <GpxStatsBadges stats={currentStats} />}

      {/* Map preview */}
      {showMap && currentUrl && <GpxMapPreview gpxUrl={currentUrl} />}

      {error && <div style={{ fontSize: '0.78rem', color: '#ef4444' }}>{error}</div>}

      {showEditor && itemId && (
        <RouteEditor
          transportType={transportType}
          itemId={itemId}
          initialGpxUrl={currentUrl}
          initialStartCoord={startCoord}
          initialEndCoord={endCoord}
          travelId={travelId}
          transportSubtype={transportSubtype}
          date={date}
          title={title}
          onClose={() => setShowEditor(false)}
          onSaved={(url, stats, sc, ec) => { onChanged(url, stats, sc, ec) }}
        />
      )}
    </div>
  )
}
