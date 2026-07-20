import { useState, useEffect, useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { MapContainer, TileLayer, Polyline, useMap } from 'react-leaflet'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { queryKeys } from '../../config/queryKeys'
import type { Flight, CarTrip, OtherTransport } from '../../types'
import LocationPicker from '../../components/ui/LocationPicker'
import RouteFinder from '../../components/ui/RouteFinder'
import { useUIStore } from '../../stores/uiStore'
import { MAP_PROVIDERS, DEFAULT_MAP_PROVIDER } from '../../config/mapProviders'
import { withBase } from '../../config/env'
import {
  CANONICAL_TRANSPORT_TYPES,
  normalizeTransportType,
  transportTypeIcon,
  transportTypeLabel,
} from '../../config/constants'
import RouteEditor from '../../components/map/RouteEditor'
import { confirm } from '../../components/ui/confirm'

interface StepTransportProps {
  travelId: string
}

const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'NOK', 'SEK', 'DKK', 'CZK', 'CHF', 'HUF', 'RON']

// ── GPX types ─────────────────────────────────────────────────────────────────

interface GpxStats {
  pointCount: number
  distanceKm: number
  bbox: [number, number, number, number]  // [minLat, minLon, maxLat, maxLon]
  startCoord?: [number, number]
  endCoord?: [number, number]
  durationMin?: number
  elevationGainM?: number
  elevationLossM?: number
  elevationMaxM?: number
  elevationMinM?: number
}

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
      Ładowanie trasy...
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
    stats.distanceKm ? `📏 ${stats.distanceKm} km` : null,
    stats.durationMin != null ? `⏱ ${Math.floor(stats.durationMin / 60)}h ${stats.durationMin % 60}min` : null,
    stats.pointCount ? `📍 ${stats.pointCount} pkt` : null,
    stats.elevationGainM ? `↑ ${stats.elevationGainM} m` : null,
    stats.elevationLossM ? `↓ ${stats.elevationLossM} m` : null,
  ].filter(Boolean)

  if (!items.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.4rem' }}>
      {items.map((item, i) => (
        <span key={i} style={{
          fontSize: '0.75rem', padding: '2px 8px', borderRadius: 20,
          background: 'rgba(99,102,241,0.12)', color: 'var(--accent-primary)',
          fontWeight: 600,
        }}>{item}</span>
      ))}
    </div>
  )
}

// ── GPX uploader section ──────────────────────────────────────────────────────

function GpxSection({
  transportType,
  itemId,
  currentUrl,
  currentStats,
  startCoord,
  endCoord,
  onChanged,
  fromCoords,
  toCoords,
  routeMode,
}: {
  transportType: 'flight' | 'car_trip' | 'other_transport'
  itemId: string | null
  currentUrl?: string
  currentStats?: GpxStats
  startCoord?: string
  endCoord?: string
  onChanged: (url: string | null, stats: GpxStats | null, startCoord?: string, endCoord?: string) => void
  fromCoords?: string
  toCoords?: string
  routeMode?: string
}) {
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
          🗺️ Trasa GPX
        </span>

        {filename && (
          <>
            <button type="button" onClick={() => setShowMap(v => !v)}
              style={{ fontSize: '0.78rem', padding: '2px 8px', borderRadius: 5, border: '1px solid var(--border-color)', background: 'transparent', cursor: 'pointer', color: 'var(--text-primary)' }}>
              {showMap ? '▲ Ukryj mapę' : '▼ Pokaż mapę'}
            </button>
            <a href={withBase(currentUrl!)} download
              style={{ fontSize: '0.78rem', color: 'var(--accent-primary)', textDecoration: 'none', padding: '2px 8px', border: '1px solid var(--accent-primary)', borderRadius: 5 }}>
              ⬇ {filename}
            </a>
            <button type="button" disabled={deleting} onClick={handleDelete}
              style={{ fontSize: '0.75rem', color: '#ef4444', padding: '2px 8px', border: '1px solid #ef4444', borderRadius: 5, background: 'transparent', cursor: 'pointer' }}>
              {deleting ? '...' : '🗑 Usuń'}
            </button>
          </>
        )}

        {!itemId ? (
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
            Zapisz najpierw, aby dodać plik GPX
          </span>
        ) : (
          <label style={{ fontSize: '0.8rem', cursor: 'pointer', padding: '2px 10px', borderRadius: 5, border: '1px dashed var(--border-color)', color: 'var(--text-secondary)' }}>
            {uploading ? 'Wgrywanie...' : currentUrl ? '↺ Zastąp GPX' : '+ Wybierz plik .gpx'}
            <input ref={inputRef} type="file" accept=".gpx,application/gpx+xml" hidden disabled={uploading}
              onChange={e => { const f = e.target.files?.[0]; if (f) handleUpload(f) }} />
          </label>
        )}

        {itemId && (
          <button type="button" onClick={() => setShowEditor(true)}
            style={{ fontSize: '0.8rem', cursor: 'pointer', padding: '2px 10px', borderRadius: 5, border: '1px solid var(--accent-primary)', color: 'var(--accent-primary)', background: 'transparent' }}>
            🖊️ {currentUrl ? 'Edytuj trasę' : 'Narysuj trasę'}
          </button>
        )}
      </div>

      {/* Stats */}
      {currentStats && <GpxStatsBadges stats={currentStats} />}

      {/* Map preview */}
      {showMap && currentUrl && <GpxMapPreview gpxUrl={currentUrl} />}

      {/* Route finder — car/train/metro/bike routing → GPX (not for flights) */}
      {routeMode && transportType !== 'flight' && (
        <RouteFinder
          transportType={transportType}
          itemId={itemId}
          fromCoords={fromCoords}
          toCoords={toCoords}
          defaultMode={routeMode}
          onSaved={(url, stats) => { onChanged(url, (stats as unknown as GpxStats) ?? null); setShowMap(true) }}
        />
      )}

      {error && <div style={{ fontSize: '0.78rem', color: '#ef4444' }}>{error}</div>}

      {showEditor && itemId && (
        <RouteEditor
          transportType={transportType}
          itemId={itemId}
          initialGpxUrl={currentUrl}
          initialStartCoord={startCoord}
          initialEndCoord={endCoord}
          onClose={() => setShowEditor(false)}
          onSaved={(url, stats, sc, ec) => { onChanged(url, stats, sc, ec) }}
        />
      )}
    </div>
  )
}

// Import Leaflet type for FitBounds
import type L from 'leaflet'
const CLASSES = ['Economy', 'Premium Economy', 'Business', 'First']
// Canonical English slugs stored in the DB; Polish labels/icons come from constants.
const OTHER_TYPES = [...CANONICAL_TRANSPORT_TYPES]

const normalizeOtherType = normalizeTransportType

// Split ISO datetime (or bare date/time) into { date, time }
function splitDateTime(val: string | undefined): { date: string; time: string } {
  if (!val) return { date: '', time: '' }
  const isoMatch = val.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/)
  if (isoMatch) return { date: isoMatch[1], time: isoMatch[2] }
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return { date: val, time: '' }
  if (/^\d{2}:\d{2}/.test(val)) return { date: '', time: val.slice(0, 5) }
  return { date: '', time: '' }
}

// Combine date + time back to ISO for saving
function joinDateTime(date: string, time: string): string {
  if (date && time) return `${date}T${time}`
  return date || time || ''
}

const otherTypeIcon = transportTypeIcon
const otherTypeLabel = transportTypeLabel

// ── Flights tab ──────────────────────────────────────────────────────────────

interface FlightForm {
  fromCity: string; fromAirport: string; fromCountry: string; fromCoordinates: string; fromTimezone: string
  toCity: string; toAirport: string; toCountry: string; toCoordinates: string; toTimezone: string
  departureTime: string; arrivalTime: string
  flightNumber: string; callsign: string; airline: string; aircraft: string; registration: string
  seatNumber: string; flightClass: string
  price: string; currency: string; pricePln: string; notes: string
  duration: string; distance: string
  ticketFiles: File[]
  existingTicketUrls: string[]
  gpxUrl?: string
  gpxStats?: GpxStats
  csvFile?: string
}

const emptyFlight = (): FlightForm => ({
  fromCity: '', fromAirport: '', fromCountry: '', fromCoordinates: '', fromTimezone: '',
  toCity: '', toAirport: '', toCountry: '', toCoordinates: '', toTimezone: '',
  departureTime: '', arrivalTime: '',
  flightNumber: '', callsign: '', airline: '', aircraft: '', registration: '',
  seatNumber: '', flightClass: 'Economy',
  price: '', currency: 'EUR', pricePln: '', notes: '',
  duration: '', distance: '',
  ticketFiles: [], existingTicketUrls: [],
})

function FlightsTab({ travelId }: { travelId: string }) {
  const queryClient = useQueryClient()
  const [items, setItems] = useState<Flight[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editLabel, setEditLabel] = useState('')
  const [form, setForm] = useState<FlightForm>(emptyFlight())
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fr24Uploading, setFr24Uploading] = useState(false)
  const ticketInputRef = useRef<HTMLInputElement>(null)
  const fr24InputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      const data = await travelsApi.transport(travelId)
      setItems(Array.isArray(data?.flights) ? data.flights : [])
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [travelId])

  useEffect(() => { load() }, [load])

  const setF = <K extends keyof FlightForm>(k: K, v: FlightForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openEdit = (item: Flight) => {
    setEditId(item.id)
    setEditLabel(`${item.from?.city ?? ''} → ${item.to?.city ?? ''}`)
    setForm({
      fromCity: item.from?.city ?? '', fromAirport: item.from?.airport ?? '', fromCountry: item.from?.country ?? '', fromCoordinates: item.from?.coordinates?.join(',') ?? '', fromTimezone: item.from?.timezone ?? '',
      toCity: item.to?.city ?? '', toAirport: item.to?.airport ?? '', toCountry: item.to?.country ?? '', toCoordinates: item.to?.coordinates?.join(',') ?? '', toTimezone: item.to?.timezone ?? '',
      departureTime: item.departureTime ?? '', arrivalTime: item.arrivalTime ?? '',
      flightNumber: item.flightNumber ?? '', callsign: item.callsign ?? '',
      airline: item.airline ?? '', aircraft: item.aircraft ?? '', registration: item.registration ?? '',
      seatNumber: item.seatNumber ?? '', flightClass: item.class ?? 'Economy',
      price: item.price != null ? String(item.price) : '', currency: item.currency ?? 'EUR',
      pricePln: item.pricePln != null ? String(item.pricePln) : '', notes: item.notes ?? '',
      duration: item.duration != null ? String(item.duration) : '',
      distance: item.distance != null ? String(item.distance) : '',
      ticketFiles: [],
      existingTicketUrls: [...(item.ticketFile ?? []), ...(item.ticketUrls ?? [])],
      gpxUrl: item.gpxUrl,
      gpxStats: item.gpxStats,
      csvFile: item.csvFile,
    })
    setShowForm(true)
    setError(null)
  }

  const handleCancel = () => {
    setShowForm(false)
    setEditId(null)
    setEditLabel('')
    setForm(emptyFlight())
    setError(null)
    load()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.fromCity.trim() || !form.toCity.trim()) {
      setError('Skąd i dokąd są wymagane.')
      return
    }
    setSaving(true)
    setError(null)

    // Upload ticket files if any, merge with existing. Route through the
    // document endpoint so PDF tickets/boarding passes are accepted (the image
    // endpoint rejected application/pdf and silently dropped them).
    const ticketUrls: string[] = [...form.existingTicketUrls]
    let ticketUploadFailed = false
    for (const file of form.ticketFiles) {
      try {
        const result = await editorApi.uploadDocument(travelId, file, 'tickets')
        ticketUrls.push(result.url)
      } catch {
        ticketUploadFailed = true
      }
    }

    const payload: Record<string, unknown> = {
      from: {
        city: form.fromCity,
        airport: form.fromAirport,
        country: form.fromCountry,
        ...(form.fromCoordinates ? { coordinates: form.fromCoordinates.split(',').map(Number) } : {}),
        ...(form.fromTimezone ? { timezone: form.fromTimezone } : {}),
      },
      to: {
        city: form.toCity,
        airport: form.toAirport,
        country: form.toCountry,
        ...(form.toCoordinates ? { coordinates: form.toCoordinates.split(',').map(Number) } : {}),
        ...(form.toTimezone ? { timezone: form.toTimezone } : {}),
      },
      departureTime: form.departureTime,
      arrivalTime: form.arrivalTime,
      flightNumber: form.flightNumber,
      callsign: form.callsign,
      airline: form.airline,
      aircraft: form.aircraft,
      registration: form.registration,
      seatNumber: form.seatNumber,
      class: form.flightClass,
      price: form.price ? parseFloat(form.price) : 0,
      currency: form.currency,
      pricePln: form.pricePln ? parseFloat(form.pricePln) : undefined,
      ...(form.duration ? { duration: parseInt(form.duration) } : {}),
      ...(form.distance ? { distance: parseFloat(form.distance) } : {}),
      notes: form.notes,
      // Always send (even empty) so removing every ticket actually persists.
      ticketUrls,
      ...(form.gpxUrl ? { gpxUrl: form.gpxUrl, gpxStats: form.gpxStats } : {}),
    }
    if (ticketUploadFailed) {
      setError('Nie udało się wgrać części biletów — pozostałe dane zapiszą się normalnie.')
    }
    try {
      if (editId) {
        await editorApi.updateFlight(editId, payload)
      } else {
        await editorApi.createFlight(travelId, payload)
      }
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
      setShowForm(false)
      setEditId(null)
      setEditLabel('')
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setError('Błąd podczas zapisu lotu.')
    } finally {
      setSaving(false)
    }
  }

  const handleDuplicate = async (item: Flight) => {
    try {
      const { id, gpxUrl, gpxStats, csvFile, ...rest } = item as any
      await editorApi.createFlight(travelId, rest)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
    } catch {
      setError('Błąd podczas duplikowania lotu.')
    }
  }

  const handleDelete = async (id: string) => {
    if (!(await confirm('Usunąć ten lot?'))) return
    try {
      await editorApi.deleteFlight(id)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
    } catch {
      setError('Błąd podczas usuwania.')
    }
  }

  const handleFr24Upload = async (file: File) => {
    if (!editId) return
    setFr24Uploading(true)
    try {
      const result = await editorApi.uploadFr24(editId, file)
      setF('csvFile', result.csvFile)
    } catch {
      setError('Błąd podczas wgrywania pliku FR24.')
    } finally {
      setFr24Uploading(false)
      if (fr24InputRef.current) fr24InputRef.current.value = ''
    }
  }

  const handleFr24Delete = async () => {
    if (!editId) return
    try {
      await editorApi.deleteFr24(editId)
      setF('csvFile', undefined)
    } catch {
      setError('Błąd podczas usuwania pliku FR24.')
    }
  }

  return (
    <div className="items-section">
      <div className="items-header">
        <h3>Loty ({items.length})</h3>
        {!showForm && (
          <button className="btn-primary" type="button" onClick={() => { setEditId(null); setEditLabel(''); setForm(emptyFlight()); setShowForm(true); setError(null) }}>
            + Dodaj lot
          </button>
        )}
      </div>

      {saved && (
        <div style={{ color: 'var(--color-success, #22c55e)', fontSize: '0.875rem', padding: '0.25rem 0' }}>
          Zapisano pomyślnie!
        </div>
      )}

      {loading ? (
        <div className="empty-state">Ładowanie...</div>
      ) : items.length === 0 && !showForm ? (
        <div className="empty-state">Brak lotów.</div>
      ) : (
        <div className="items-list">
          {items.map(item => (
            <div key={item.id} className="item-card">
              <div className="item-card-icon">✈️</div>
              <div className="item-card-body">
                <div className="item-card-title">{item.from?.city} → {item.to?.city}</div>
                <div className="item-card-sub">
                  {item.airline ?? ''}{item.flightNumber ? ` ${item.flightNumber}` : ''}
                  {item.departureTime ? ` · ${item.departureTime.slice(0, 10)}` : ''}
                  {item.price
                    ? ` · ${item.price} ${item.currency}`
                    : item.linkedAttractionPrice
                      ? ` · ${item.linkedAttractionPrice} ${item.linkedAttractionCurrency} (z aktywności, nieliczone)`
                      : ''}
                  {item.gpxUrl && (
                    <a href={item.gpxUrl} download onClick={e => e.stopPropagation()}
                      style={{ marginLeft: 6, color: '#22c55e', fontSize: '0.75rem', textDecoration: 'none' }}
                      title="Pobierz GPX">🗺️ GPX</a>
                  )}
                  {item.csvFile && (
                    <span style={{ marginLeft: 6, color: '#60a5fa', fontSize: '0.75rem' }}
                      title="Trasa FR24">📡 FR24</span>
                  )}
                </div>
              </div>
              <div className="item-card-actions">
                <button className="btn-icon" type="button" onClick={() => openEdit(item)}>Edytuj</button>
                <button className="btn-icon" type="button" title="Duplikuj lot" onClick={() => handleDuplicate(item)}>Duplikuj</button>
                <button className="btn-danger" type="button" onClick={() => handleDelete(item.id)}>Usuń</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <form className="inline-form" onSubmit={handleSubmit}>
          <div className="inline-form-header">
            {editId ? `Edytujesz: ${editLabel}` : 'Nowy lot'}
          </div>

          <div className="form-row three">
            <div className="field"><label>Skąd — miasto *</label><input type="text" value={form.fromCity} onChange={e => setF('fromCity', e.target.value)} placeholder="np. Warszawa" required /></div>
            <div className="field"><label>Kod lotniska</label><input type="text" value={form.fromAirport} onChange={e => setF('fromAirport', e.target.value)} placeholder="WAW" maxLength={4} /></div>
            <div className="field"><label>Kraj</label><input type="text" value={form.fromCountry} onChange={e => setF('fromCountry', e.target.value)} placeholder="Polska" /></div>
          </div>

          <LocationPicker
            label="Wsp. lotniska startowego"
            coordinates={form.fromCoordinates}
            onChange={(coords) => setF('fromCoordinates', coords)}
            placeholder="np. 52.1657,20.9671"
          />

          <div className="form-row three">
            <div className="field"><label>Dokąd — miasto *</label><input type="text" value={form.toCity} onChange={e => setF('toCity', e.target.value)} placeholder="np. Oslo" required /></div>
            <div className="field"><label>Kod lotniska</label><input type="text" value={form.toAirport} onChange={e => setF('toAirport', e.target.value)} placeholder="OSL" maxLength={4} /></div>
            <div className="field"><label>Kraj</label><input type="text" value={form.toCountry} onChange={e => setF('toCountry', e.target.value)} placeholder="Norwegia" /></div>
          </div>

          <LocationPicker
            label="Wsp. lotniska docelowego"
            coordinates={form.toCoordinates}
            onChange={(coords) => setF('toCoordinates', coords)}
            placeholder="np. 60.1939,11.1004"
          />

          <div className="form-row">
            <div className="field"><label>Data i godz. odlotu</label><input type="datetime-local" value={form.departureTime} onChange={e => setF('departureTime', e.target.value)} /></div>
            <div className="field"><label>Data i godz. przylotu</label><input type="datetime-local" value={form.arrivalTime} onChange={e => setF('arrivalTime', e.target.value)} /></div>
          </div>

          <div className="form-row three">
            <div className="field"><label>Numer lotu</label><input type="text" value={form.flightNumber} onChange={e => setF('flightNumber', e.target.value)} placeholder="LO123" /></div>
            <div className="field"><label>Callsign</label><input type="text" value={form.callsign} onChange={e => setF('callsign', e.target.value)} placeholder="LOT123" /></div>
            <div className="field"><label>Linia lotnicza</label><input type="text" value={form.airline} onChange={e => setF('airline', e.target.value)} placeholder="LOT" /></div>
          </div>

          <div className="form-row three">
            <div className="field"><label>Samolot</label><input type="text" value={form.aircraft} onChange={e => setF('aircraft', e.target.value)} placeholder="Boeing 737" /></div>
            <div className="field"><label>Rejestracja</label><input type="text" value={form.registration} onChange={e => setF('registration', e.target.value)} placeholder="SP-LVA" /></div>
            <div className="field"><label>Nr miejsca</label><input type="text" value={form.seatNumber} onChange={e => setF('seatNumber', e.target.value)} placeholder="12A" /></div>
          </div>

          <div className="form-row three">
            <div className="field"><label>Klasa</label><select value={form.flightClass} onChange={e => setF('flightClass', e.target.value)}>{CLASSES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
            <div className="field"><label>Waluta</label><select value={form.currency} onChange={e => setF('currency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
            <div className="field"><label>Cena</label><input type="number" min="0" step="0.01" value={form.price} onChange={e => setF('price', e.target.value)} placeholder="0.00" /></div>
          </div>

          <div className="form-row">
            <div className="field"><label>Notatki</label><input type="text" value={form.notes} onChange={e => setF('notes', e.target.value)} placeholder="Opcjonalne uwagi" /></div>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '-0.25rem 0 0.25rem' }}>
            Cena w PLN, dystans i czas trwania wyliczają się automatycznie (kurs waluty, trasa GPX/FR24, strefy czasowe).
          </p>

          <div className="field">
            <label>Bilet (PDF lub obraz)</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
              {form.existingTicketUrls.map((url, i) => {
                const filename = url.split('/').pop() ?? `bilet-${i + 1}`
                return (
                  <span key={`existing-${i}`} style={{ fontSize: '0.8rem', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-primary)', textDecoration: 'none', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{filename}</a>
                    <button type="button" onClick={() => setF('existingTicketUrls', form.existingTicketUrls.filter((_, j) => j !== i))} style={{ cursor: 'pointer', background: 'none', border: 'none', color: 'var(--color-danger)', padding: 0, lineHeight: 1 }}>×</button>
                  </span>
                )
              })}
              {form.ticketFiles.map((f, i) => (
                <span key={`new-${i}`} style={{ fontSize: '0.8rem', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: 4 }}>
                  {f.name}
                  <button type="button" onClick={() => setF('ticketFiles', form.ticketFiles.filter((_, j) => j !== i))} style={{ marginLeft: 4, cursor: 'pointer', background: 'none', border: 'none', color: 'var(--color-danger)' }}>×</button>
                </span>
              ))}
            </div>
            <label className="btn-upload">
              + Dodaj bilet
              <input
                ref={ticketInputRef}
                type="file"
                accept="image/*,.pdf"
                hidden
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (file) { setF('ticketFiles', [...form.ticketFiles, file]) }
                  if (ticketInputRef.current) ticketInputRef.current.value = ''
                }}
              />
            </label>
          </div>

          <GpxSection
            transportType="flight"
            itemId={editId}
            currentUrl={form.gpxUrl}
            currentStats={form.gpxStats}
            startCoord={form.fromCoordinates}
            endCoord={form.toCoordinates}
            onChanged={(url, stats, startCoord, endCoord) => {
              setF('gpxUrl', url ?? undefined); setF('gpxStats', stats ?? undefined)
              // GPX ABSOLUTE RULE: track always wins over manual start/end/distance.
              if (startCoord) setF('fromCoordinates', startCoord)
              if (endCoord) setF('toCoordinates', endCoord)
              if (stats?.distanceKm != null) setF('distance', String(stats.distanceKm))
            }}
          />

          <div className="field">
            <label>Trasa FlightRadar24 (CSV)</label>
            {form.csvFile ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--color-success, #22c55e)' }}>
                  📡 {form.csvFile.split('/').pop()}
                </span>
                <button type="button" className="btn-danger" style={{ fontSize: '0.75rem', padding: '2px 8px' }}
                  onClick={handleFr24Delete}>Usuń</button>
              </div>
            ) : (
              <label className={`btn-upload${!editId ? ' disabled' : ''}`}
                title={!editId ? 'Najpierw zapisz lot, żeby wgrać plik FR24' : undefined}>
                {fr24Uploading ? 'Wgrywanie...' : '+ Dodaj plik FR24 CSV'}
                <input
                  ref={fr24InputRef}
                  type="file"
                  accept=".csv"
                  hidden
                  disabled={!editId || fr24Uploading}
                  onChange={e => {
                    const file = e.target.files?.[0]
                    if (file) void handleFr24Upload(file)
                  }}
                />
              </label>
            )}
          </div>

          {error && <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem' }}>{error}</div>}
          <div className="editor-actions">
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Zapisywanie...' : 'Zapisz'}</button>
            <button type="button" className="btn-secondary" onClick={handleCancel}>Anuluj</button>
          </div>
        </form>
      )}
    </div>
  )
}

// ── Car trips tab ─────────────────────────────────────────────────────────────

interface CarForm {
  from: string; to: string
  date: string; departureTime: string
  arrivalDate: string; arrivalTime: string
  vehicle: string; owner: string; driver: string
  fromCoordinates: string; toCoordinates: string
  distance: string; tripCost: string; tripCurrency: string; fuelCost: string; fuelCurrency: string; notes: string
  ticketFiles: File[]
  existingTicketUrls: string[]
  gpxUrl?: string; gpxStats?: GpxStats
}

const emptyCar = (): CarForm => ({
  from: '', to: '',
  date: '', departureTime: '',
  arrivalDate: '', arrivalTime: '',
  vehicle: '', owner: '', driver: '',
  fromCoordinates: '', toCoordinates: '',
  distance: '', tripCost: '', tripCurrency: 'EUR', fuelCost: '', fuelCurrency: 'PLN', notes: '',
  ticketFiles: [], existingTicketUrls: [],
})

function CarTripsTab({ travelId }: { travelId: string }) {
  const queryClient = useQueryClient()
  const [items, setItems] = useState<CarTrip[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editLabel, setEditLabel] = useState('')
  const [form, setForm] = useState<CarForm>(emptyCar())
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const carTicketInputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      const data = await travelsApi.transport(travelId)
      setItems(Array.isArray(data?.carTrips) ? data.carTrips : [])
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [travelId])

  useEffect(() => { load() }, [load])

  const setF = <K extends keyof CarForm>(k: K, v: CarForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openEdit = (item: CarTrip) => {
    setEditId(item.id)
    setEditLabel(`${item.from} → ${item.to}`)
    setForm({
      from: item.from ?? '', to: item.to ?? '',
      date: item.date ?? '', departureTime: item.departureTime ?? '',
      arrivalDate: item.arrivalDate ?? '', arrivalTime: item.arrivalTime ?? '',
      vehicle: item.vehicle ?? '', owner: item.owner ?? '', driver: (item as any).driver ?? '',
      fromCoordinates: item.fromCoordinates ? item.fromCoordinates.join(',') : '',
      toCoordinates: item.toCoordinates ? item.toCoordinates.join(',') : '',
      distance: item.distance != null ? String(item.distance) : '',
      tripCost: item.tripCost != null ? String(item.tripCost) : '',
      tripCurrency: item.tripCurrency ?? 'EUR',
      fuelCost: item.fuelCost != null ? String(item.fuelCost) : '',
      fuelCurrency: item.fuelCurrency ?? 'PLN',
      notes: item.notes ?? '',
      ticketFiles: [],
      existingTicketUrls: [...((item as any).ticketFile ?? []), ...((item as any).ticketUrls ?? [])],
      gpxUrl: item.gpxUrl,
      gpxStats: item.gpxStats,
    })
    setShowForm(true)
    setError(null)
  }

  const handleCancel = () => {
    setShowForm(false)
    setEditId(null)
    setEditLabel('')
    setForm(emptyCar())
    setError(null)
    load()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.from.trim() || !form.to.trim()) {
      setError('Skąd i dokąd są wymagane.')
      return
    }
    setSaving(true)
    setError(null)

    const ticketUrls: string[] = [...form.existingTicketUrls]
    for (const file of form.ticketFiles) {
      try {
        const result = await editorApi.uploadDocument(travelId, file, 'tickets')
        ticketUrls.push(result.url)
      } catch { /* skip */ }
    }

    const payload: Record<string, unknown> = {
      from: form.from, to: form.to,
      date: form.date,
      departureTime: form.departureTime || undefined,
      arrivalDate: form.arrivalDate || undefined,
      arrivalTime: form.arrivalTime || undefined,
      vehicle: form.vehicle || undefined,
      owner: form.owner || undefined,
      driver: form.driver || undefined,
      distance: form.distance ? parseFloat(form.distance) : undefined,
      tripCost: form.tripCost ? parseFloat(form.tripCost) : undefined,
      tripCurrency: form.tripCurrency,
      fuelCost: form.fuelCost ? parseFloat(form.fuelCost) : undefined,
      fuelCurrency: form.fuelCurrency,
      notes: form.notes,
      ticketUrls,
      ...(form.gpxUrl ? { gpxUrl: form.gpxUrl, gpxStats: form.gpxStats } : {}),
    }
    try {
      if (editId) { await editorApi.updateCarTrip(editId, payload) }
      else { await editorApi.createCarTrip(travelId, payload) }
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
      setShowForm(false)
      setEditId(null)
      setEditLabel('')
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch { setError('Błąd podczas zapisu.') }
    finally { setSaving(false) }
  }

  const handleDuplicate = async (item: CarTrip) => {
    try {
      const { id, gpxUrl, gpxStats, ...rest } = item as any
      await editorApi.createCarTrip(travelId, rest)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
    } catch {
      setError('Błąd podczas duplikowania przejazdu.')
    }
  }

  const handleDelete = async (id: string) => {
    if (!(await confirm('Usunąć ten przejazd samochodem?'))) return
    try {
      await editorApi.deleteCarTrip(id)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
    } catch { setError('Błąd podczas usuwania.') }
  }

  return (
    <div className="items-section">
      <div className="items-header">
        <h3>Przejazdy samochodem ({items.length})</h3>
        {!showForm && (
          <button className="btn-primary" type="button" onClick={() => { setEditId(null); setEditLabel(''); setForm(emptyCar()); setShowForm(true); setError(null) }}>
            + Dodaj przejazd
          </button>
        )}
      </div>

      {saved && (
        <div style={{ color: 'var(--color-success, #22c55e)', fontSize: '0.875rem', padding: '0.25rem 0' }}>
          Zapisano pomyślnie!
        </div>
      )}

      {loading ? <div className="empty-state">Ładowanie...</div>
        : items.length === 0 && !showForm ? <div className="empty-state">Brak przejazdów samochodem.</div>
          : (
            <div className="items-list">
              {items.map(item => (
                <div key={item.id} className="item-card">
                  <div className="item-card-icon">🚗</div>
                  <div className="item-card-body">
                    <div className="item-card-title">{item.from} → {item.to}</div>
                    <div className="item-card-sub">
                      {item.vehicle ?? ''}{item.date ? ` · ${item.date}` : ''}
                      {item.distance ? ` · ${item.distance} km` : ''}
                      {(item as CarTrip & { gpxUrl?: string }).gpxUrl && (
                        <a href={(item as CarTrip & { gpxUrl?: string }).gpxUrl} download
                          onClick={e => e.stopPropagation()}
                          style={{ marginLeft: 6, color: '#22c55e', fontSize: '0.75rem', textDecoration: 'none' }}>🗺️ GPX</a>
                      )}
                    </div>
                  </div>
                  <div className="item-card-actions">
                    <button className="btn-icon" type="button" onClick={() => openEdit(item)}>Edytuj</button>
                    <button className="btn-icon" type="button" title="Duplikuj przejazd" onClick={() => handleDuplicate(item)}>Duplikuj</button>
                    <button className="btn-danger" type="button" onClick={() => handleDelete(item.id)}>Usuń</button>
                  </div>
                </div>
              ))}
            </div>
          )}
      {showForm && (
        <form className="inline-form" onSubmit={handleSubmit}>
          <div className="inline-form-header">{editId ? `Edytujesz: ${editLabel}` : 'Nowy przejazd samochodem'}</div>
          <div className="form-row">
            <div className="field"><label>Skąd *</label><input type="text" value={form.from} onChange={e => setF('from', e.target.value)} placeholder="np. Oslo" required /></div>
            <div className="field"><label>Dokąd *</label><input type="text" value={form.to} onChange={e => setF('to', e.target.value)} placeholder="np. Bergen" required /></div>
          </div>
          <LocationPicker
            label="Lokalizacja startowa"
            coordinates={form.fromCoordinates}
            onChange={(coords) => setF('fromCoordinates', coords)}
            placeholder="np. 59.9139,10.7522"
          />
          <LocationPicker
            label="Lokalizacja docelowa"
            coordinates={form.toCoordinates}
            onChange={(coords) => setF('toCoordinates', coords)}
            placeholder="np. 60.3913,5.3221"
          />
          <div className="form-row">
            <div className="field"><label>Model samochodu</label><input type="text" value={form.vehicle} onChange={e => setF('vehicle', e.target.value)} placeholder="np. VW Golf" /></div>
            <div className="field"><label>Czyj samochód</label><input type="text" value={form.owner} onChange={e => setF('owner', e.target.value)} placeholder="np. Adam, Avis" /></div>
            <div className="field"><label>Kierowca</label><input type="text" value={form.driver} onChange={e => setF('driver', e.target.value)} placeholder="np. Adam" /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Data wyjazdu</label><input type="date" value={form.date} onChange={e => setF('date', e.target.value)} /></div>
            <div className="field"><label>Godz. wyjazdu</label><input type="time" value={form.departureTime} onChange={e => setF('departureTime', e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Data przyjazdu</label><input type="date" value={form.arrivalDate} onChange={e => setF('arrivalDate', e.target.value)} placeholder="jeśli inny dzień" /></div>
            <div className="field"><label>Godz. przyjazdu</label><input type="time" value={form.arrivalTime} onChange={e => setF('arrivalTime', e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Dystans (km)</label><input type="number" min="0" value={form.distance} onChange={e => setF('distance', e.target.value)} placeholder="0" /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Koszt przejazdu (opcjonalny)</label><input type="number" min="0" step="0.01" value={form.tripCost} onChange={e => setF('tripCost', e.target.value)} placeholder="0.00" /></div>
            <div className="field"><label>Waluta</label><select value={form.tripCurrency} onChange={e => setF('tripCurrency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Koszt paliwa (opcjonalny)</label><input type="number" min="0" step="0.01" value={form.fuelCost} onChange={e => setF('fuelCost', e.target.value)} placeholder="0.00" /></div>
            <div className="field"><label>Waluta paliwa</label><select value={form.fuelCurrency} onChange={e => setF('fuelCurrency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
          </div>
          <div className="field"><label>Notatki</label><textarea value={form.notes} onChange={e => setF('notes', e.target.value)} rows={2} /></div>
          <div className="field">
            <label>Bilet (PDF lub obraz)</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
              {form.existingTicketUrls.map((url, i) => {
                const filename = url.split('/').pop() ?? `bilet-${i + 1}`
                return (
                  <span key={`existing-${i}`} style={{ fontSize: '0.8rem', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-primary)', textDecoration: 'none', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{filename}</a>
                    <button type="button" onClick={() => setF('existingTicketUrls', form.existingTicketUrls.filter((_, j) => j !== i))} style={{ cursor: 'pointer', background: 'none', border: 'none', color: 'var(--color-danger)', padding: 0, lineHeight: 1 }}>×</button>
                  </span>
                )
              })}
              {form.ticketFiles.map((f, i) => (
                <span key={`new-${i}`} style={{ fontSize: '0.8rem', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: 4 }}>
                  {f.name}
                  <button type="button" onClick={() => setF('ticketFiles', form.ticketFiles.filter((_, j) => j !== i))} style={{ marginLeft: 4, cursor: 'pointer', background: 'none', border: 'none', color: 'var(--color-danger)' }}>×</button>
                </span>
              ))}
            </div>
            <label className="btn-upload">
              + Dodaj bilet
              <input
                ref={carTicketInputRef}
                type="file"
                accept="image/*,.pdf"
                hidden
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (file) { setF('ticketFiles', [...form.ticketFiles, file]) }
                  if (carTicketInputRef.current) carTicketInputRef.current.value = ''
                }}
              />
            </label>
          </div>
          <GpxSection
            transportType="car_trip"
            itemId={editId}
            fromCoords={form.fromCoordinates}
            toCoords={form.toCoordinates}
            routeMode="car"
            currentUrl={form.gpxUrl}
            currentStats={form.gpxStats}
            startCoord={form.fromCoordinates}
            endCoord={form.toCoordinates}
            onChanged={(url, stats, startCoord, endCoord) => {
              setF('gpxUrl', url ?? undefined)
              setF('gpxStats', stats ?? undefined)
              // GPX ABSOLUTE RULE: track always wins over manual start/end/distance.
              if (startCoord) setF('fromCoordinates', startCoord)
              if (endCoord) setF('toCoordinates', endCoord)
              if (stats?.distanceKm != null) setF('distance', String(stats.distanceKm))
            }}
          />
          {error && <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem' }}>{error}</div>}
          <div className="editor-actions">
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Zapisywanie...' : 'Zapisz'}</button>
            <button type="button" className="btn-secondary" onClick={handleCancel}>Anuluj</button>
          </div>
        </form>
      )}
    </div>
  )
}

// ── Other transport tab ───────────────────────────────────────────────────────

interface OtherForm {
  type: string; from: string; to: string
  fromCoordinates: string; toCoordinates: string; timezone: string
  departureDate: string; departureTime: string
  arrivalDate: string; arrivalTime: string
  duration: string; distance: string; operator: string; price: string; currency: string; notes: string
  ticketFiles: File[]
  existingTicketUrls: string[]
  gpxUrl?: string; gpxStats?: GpxStats
}

const emptyOther = (type = 'train'): OtherForm => ({
  type, from: '', to: '',
  fromCoordinates: '', toCoordinates: '', timezone: '',
  departureDate: '', departureTime: '',
  arrivalDate: '', arrivalTime: '',
  duration: '', distance: '', operator: '', price: '', currency: 'PLN', notes: '',
  ticketFiles: [], existingTicketUrls: [],
})

function OtherTransportTab({ travelId, typeFilter }: { travelId: string; typeFilter: string }) {
  const queryClient = useQueryClient()
  const [items, setItems] = useState<OtherTransport[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editLabel, setEditLabel] = useState('')
  const [form, setForm] = useState<OtherForm>(emptyOther(typeFilter))
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const otherTicketInputRef = useRef<HTMLInputElement>(null)
  const otherFormRef = useRef<HTMLFormElement>(null)

  const load = useCallback(async () => {
    try {
      const data = await travelsApi.transport(travelId)
      const raw: OtherTransport[] = Array.isArray(data?.other) ? data.other : []
      setItems(raw.map(item => ({ ...item, type: normalizeOtherType(item.type) })))
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [travelId])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (showForm) {
      requestAnimationFrame(() => otherFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }, [showForm, editId])

  const setF = <K extends keyof OtherForm>(k: K, v: OtherForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openEdit = (item: OtherTransport) => {
    setEditId(item.id)
    setEditLabel(`${item.from} → ${item.to}`)
    setForm({
      type: item.type ?? typeFilter, from: item.from ?? '', to: item.to ?? '',
      fromCoordinates: item.fromCoordinates ? item.fromCoordinates.join(',') : '',
      toCoordinates: item.toCoordinates ? item.toCoordinates.join(',') : '',
      timezone: item.timezone ?? '',
      ...(() => { const d = splitDateTime(item.departureTime); return { departureDate: d.date, departureTime: d.time } })(),
      ...(() => { const d = splitDateTime(item.arrivalTime); return { arrivalDate: d.date, arrivalTime: d.time } })(),
      duration: item.duration != null ? String(item.duration) : '',
      distance: item.distance != null ? String(item.distance) : '',
      operator: item.operator ?? '',
      price: item.price != null ? String(item.price) : '',
      currency: item.currency ?? 'PLN', notes: item.notes ?? '',
      ticketFiles: [],
      existingTicketUrls: [...((item as any).ticketFile ?? []), ...((item as any).ticketUrls ?? [])],
      gpxUrl: (item as OtherTransport & { gpxUrl?: string }).gpxUrl,
      gpxStats: (item as OtherTransport & { gpxStats?: GpxStats }).gpxStats,
    })
    setShowForm(true)
    setError(null)
  }

  const handleCancel = () => {
    setShowForm(false)
    setEditId(null)
    setEditLabel('')
    setForm(emptyOther(typeFilter))
    setError(null)
    load()
  }

  const typeIcon = (type: string) => {
    return transportTypeIcon(type)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.from.trim() || !form.to.trim()) {
      setError('Skąd i dokąd są wymagane.')
      return
    }
    setSaving(true)
    setError(null)

    const ticketUrls: string[] = [...form.existingTicketUrls]
    for (const file of form.ticketFiles) {
      try {
        const result = await editorApi.uploadDocument(travelId, file, 'tickets')
        ticketUrls.push(result.url)
      } catch { /* skip */ }
    }

    const parseCoords = (s: string): [number, number] | undefined => {
      const parts = s.split(',').map(p => parseFloat(p.trim()))
      if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        return [parts[0], parts[1]]
      }
      return undefined
    }

    const payload: Record<string, unknown> = {
      type: form.type, from: form.from, to: form.to,
      ...(form.fromCoordinates ? { fromCoordinates: parseCoords(form.fromCoordinates) } : {}),
      ...(form.toCoordinates ? { toCoordinates: parseCoords(form.toCoordinates) } : {}),
      ...(form.timezone ? { timezone: form.timezone } : {}),
      departureTime: joinDateTime(form.departureDate, form.departureTime),
      arrivalTime: joinDateTime(form.arrivalDate, form.arrivalTime),
      duration: form.duration || undefined,
      distance: form.distance ? parseFloat(form.distance) : undefined,
      operator: form.operator,
      price: form.price ? parseFloat(form.price) : 0,
      currency: form.currency, notes: form.notes,
      ticketUrls,
      ...(form.gpxUrl ? { gpxUrl: form.gpxUrl, gpxStats: form.gpxStats } : {}),
    }
    try {
      if (editId) { await editorApi.updateOtherTransport(editId, payload) }
      else { await editorApi.createOtherTransport(travelId, payload) }
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
      setShowForm(false)
      setEditId(null)
      setEditLabel('')
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch { setError('Błąd podczas zapisu.') }
    finally { setSaving(false) }
  }

  const handleDuplicate = async (item: OtherTransport) => {
    try {
      const { id, gpxUrl, gpxStats, ...rest } = item as any
      await editorApi.createOtherTransport(travelId, rest)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
    } catch {
      setError('Błąd podczas duplikowania transportu.')
    }
  }

  const handleDelete = async (id: string) => {
    if (!(await confirm('Usunąć ten transport?'))) return
    try {
      await editorApi.deleteOtherTransport(id)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
    } catch { setError('Błąd podczas usuwania.') }
  }

  return (
    <div className="items-section">
      <div className="items-header">
        <h3>{typeIcon(typeFilter)} {otherTypeLabel(typeFilter)} ({items.filter(item => (normalizeOtherType(item.type)) === typeFilter).length})</h3>
        {!showForm && (
          <button className="btn-primary" type="button" onClick={() => { setEditId(null); setEditLabel(''); setForm(emptyOther(typeFilter)); setShowForm(true); setError(null) }}>
            + Dodaj {otherTypeLabel(typeFilter).toLowerCase()}
          </button>
        )}
      </div>

      {saved && (
        <div style={{ color: 'var(--color-success, #22c55e)', fontSize: '0.875rem', padding: '0.25rem 0' }}>
          Zapisano pomyślnie!
        </div>
      )}

      {loading ? <div className="empty-state">Ładowanie...</div>
        : items.filter(item => (normalizeOtherType(item.type)) === typeFilter).length === 0 && !showForm ? <div className="empty-state">Brak pozycji w tej kategorii.</div>
          : (
            <div className="items-list">
              {items.filter(item => (normalizeOtherType(item.type)) === typeFilter).map(item => (
                <div key={item.id} className="item-card">
                  <div className="item-card-icon">{typeIcon(item.type)}</div>
                  <div className="item-card-body">
                    <div className="item-card-title">{item.from} → {item.to}</div>
                    <div className="item-card-sub">
                      {transportTypeLabel(item.type)}{item.operator ? ` · ${item.operator}` : ''}
                      {item.price
                        ? ` · ${item.price} ${item.currency}`
                        : item.linkedAttractionPrice
                          ? ` · ${item.linkedAttractionPrice} ${item.linkedAttractionCurrency} (z aktywności, nieliczone)`
                          : ''}
                      {(item as OtherTransport & { gpxUrl?: string }).gpxUrl && (
                        <a href={(item as OtherTransport & { gpxUrl?: string }).gpxUrl} download
                          onClick={e => e.stopPropagation()}
                          style={{ marginLeft: 6, color: '#22c55e', fontSize: '0.75rem', textDecoration: 'none' }}>🗺️ GPX</a>
                      )}
                    </div>
                  </div>
                  <div className="item-card-actions">
                    <button className="btn-icon" type="button" onClick={() => openEdit(item)}>Edytuj</button>
                    <button className="btn-icon" type="button" title="Duplikuj transport" onClick={() => handleDuplicate(item)}>Duplikuj</button>
                    <button className="btn-danger" type="button" onClick={() => handleDelete(item.id)}>Usuń</button>
                  </div>
                </div>
              ))}
            </div>
          )}
      {showForm && (
        <form ref={otherFormRef} className="inline-form" onSubmit={handleSubmit}>
          <div className="inline-form-header">{editId ? `Edytujesz: ${editLabel}` : `Nowy transport: ${otherTypeLabel(typeFilter)}`}</div>
          <div className="form-row">
            <div className="field">
              <label>Typ</label>
              <select value={form.type} onChange={e => setF('type', e.target.value)}>
                {OTHER_TYPES.map(t => <option key={t} value={t}>{transportTypeLabel(t)}</option>)}
              </select>
            </div>
            <div className="field"><label>Operator</label><input type="text" value={form.operator} onChange={e => setF('operator', e.target.value)} placeholder="np. PKP, Flixbus" /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Skąd *</label><input type="text" value={form.from} onChange={e => setF('from', e.target.value)} placeholder="np. Kraków" required /></div>
            <div className="field"><label>Dokąd *</label><input type="text" value={form.to} onChange={e => setF('to', e.target.value)} placeholder="np. Warszawa" required /></div>
          </div>
          <LocationPicker
            label="Lokalizacja startowa (lat,lng)"
            coordinates={form.fromCoordinates}
            onChange={(coords) => setF('fromCoordinates', coords)}
            placeholder="50.0647,19.9450"
          />
          <LocationPicker
            label="Lokalizacja docelowa (lat,lng)"
            coordinates={form.toCoordinates}
            onChange={(coords) => setF('toCoordinates', coords)}
            placeholder="52.2297,21.0122"
          />
          <div className="form-row">
            <div className="field"><label>Data odjazdu</label><input type="date" value={form.departureDate} onChange={e => setF('departureDate', e.target.value)} /></div>
            <div className="field"><label>Godz. odjazdu</label><input type="time" value={form.departureTime} onChange={e => setF('departureTime', e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Data przyjazdu</label><input type="date" value={form.arrivalDate} onChange={e => setF('arrivalDate', e.target.value)} /></div>
            <div className="field"><label>Godz. przyjazdu</label><input type="time" value={form.arrivalTime} onChange={e => setF('arrivalTime', e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Dystans (km)</label><input type="number" min="0" value={form.distance} onChange={e => setF('distance', e.target.value)} placeholder="auto z GPX (bez GPX — wpisz ręcznie)" /></div>
            <div className="field"><label>Cena</label><input type="number" min="0" step="0.01" value={form.price} onChange={e => setF('price', e.target.value)} placeholder="0.00" /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Waluta</label><select value={form.currency} onChange={e => setF('currency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
            <div className="field"><label>Notatki</label><input type="text" value={form.notes} onChange={e => setF('notes', e.target.value)} /></div>
          </div>
          <div className="field">
            <label>Bilet (PDF lub obraz)</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
              {form.existingTicketUrls.map((url, i) => {
                const filename = url.split('/').pop() ?? `bilet-${i + 1}`
                return (
                  <span key={`existing-${i}`} style={{ fontSize: '0.8rem', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-primary)', textDecoration: 'none', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{filename}</a>
                    <button type="button" onClick={() => setF('existingTicketUrls', form.existingTicketUrls.filter((_, j) => j !== i))} style={{ cursor: 'pointer', background: 'none', border: 'none', color: 'var(--color-danger)', padding: 0, lineHeight: 1 }}>×</button>
                  </span>
                )
              })}
              {form.ticketFiles.map((f, i) => (
                <span key={`new-${i}`} style={{ fontSize: '0.8rem', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: 4 }}>
                  {f.name}
                  <button type="button" onClick={() => setF('ticketFiles', form.ticketFiles.filter((_, j) => j !== i))} style={{ marginLeft: 4, cursor: 'pointer', background: 'none', border: 'none', color: 'var(--color-danger)' }}>×</button>
                </span>
              ))}
            </div>
            <label className="btn-upload">
              + Dodaj bilet
              <input
                ref={otherTicketInputRef}
                type="file"
                accept="image/*,.pdf"
                hidden
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (file) { setF('ticketFiles', [...form.ticketFiles, file]) }
                  if (otherTicketInputRef.current) otherTicketInputRef.current.value = ''
                }}
              />
            </label>
          </div>
          <GpxSection
            transportType="other_transport"
            itemId={editId}
            fromCoords={form.fromCoordinates}
            toCoords={form.toCoordinates}
            routeMode={form.type === 'pociąg' ? 'train' : form.type === 'metro' ? 'metro' : form.type === 'tramwaj' ? 'train' : 'car'}
            currentUrl={form.gpxUrl}
            currentStats={form.gpxStats}
            startCoord={form.fromCoordinates}
            endCoord={form.toCoordinates}
            onChanged={(url, stats, startCoord, endCoord) => {
              setF('gpxUrl', url ?? undefined)
              setF('gpxStats', stats ?? undefined)
              // GPX ABSOLUTE RULE: track always wins over manual start/end/distance.
              if (startCoord) setF('fromCoordinates', startCoord)
              if (endCoord) setF('toCoordinates', endCoord)
              if (stats?.distanceKm != null) setF('distance', String(stats.distanceKm))
            }}
          />
          {error && <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem' }}>{error}</div>}
          <div className="editor-actions">
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Zapisywanie...' : 'Zapisz'}</button>
            <button type="button" className="btn-secondary" onClick={handleCancel}>Anuluj</button>
          </div>
        </form>
      )}
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function StepTransport({ travelId }: StepTransportProps) {
  const [activeTab, setActiveTab] = useState<string>('flights')

  return (
    <div>
      <div className="editor-step-header">
        <h2>Transport</h2>
        <p>Loty, przejazdy samochodem i pozostałe środki transportu</p>
      </div>

      <div className="tabs">
        <button className={`tab-btn${activeTab === 'flights' ? ' active' : ''}`} type="button" onClick={() => setActiveTab('flights')}>
          ✈️ Loty
        </button>
        <button className={`tab-btn${activeTab === 'cars' ? ' active' : ''}`} type="button" onClick={() => setActiveTab('cars')}>
          🚗 Przejazdy samochodem
        </button>
        {OTHER_TYPES.map(type => (
          <button
            key={type}
            className={`tab-btn${activeTab === `other:${type}` ? ' active' : ''}`}
            type="button"
            onClick={() => setActiveTab(`other:${type}`)}
          >
            {otherTypeIcon(type)} {otherTypeLabel(type)}
          </button>
        ))}
      </div>

      {activeTab === 'flights' && <FlightsTab travelId={travelId} />}
      {activeTab === 'cars' && <CarTripsTab travelId={travelId} />}
      {activeTab.startsWith('other:') && (
        <OtherTransportTab travelId={travelId} typeFilter={activeTab.slice('other:'.length)} />
      )}
    </div>
  )
}
