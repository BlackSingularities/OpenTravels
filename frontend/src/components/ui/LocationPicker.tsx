import { useState, useEffect, useRef, useCallback } from 'react'
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import { MAP_PROVIDERS, DEFAULT_MAP_PROVIDER } from '../../config/mapProviders'
import client from '../../api/client'

// Fix Leaflet marker icons in Vite/webpack builds
delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
})

export interface LocationPickerProps {
  coordinates: string
  address?: string
  label?: string
  onChange: (coords: string, address?: string) => void
  placeholder?: string
}

interface GeoResult {
  lat: number
  lon: number
  display_name: string
}

function parseCoords(s: string): [number, number] | null {
  const parts = s.split(',').map(p => parseFloat(p.trim()))
  if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
    return [parts[0], parts[1]]
  }
  return null
}

// Extract coordinates from a plain "lat,lng" string OR a pasted Google/Apple Maps link.
function extractCoords(raw: string): [number, number] | null {
  const direct = parseCoords(raw)
  if (direct) return direct
  const patterns = [
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,                        // google …/@52.1,21.0,15z
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,                    // google place !3d…!4d…
    /[?&](?:q|ll|daddr|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/, // ?q=lat,lng
  ]
  for (const re of patterns) {
    const m = raw.match(re)
    if (m) return [parseFloat(m[1]), parseFloat(m[2])]
  }
  return null
}

// Geocoding goes through the backend proxy (/api/geocode/*): one server-side
// User-Agent, shared rate limit and on-disk cache — never call Nominatim directly.
async function reverseGeocode(lat: number, lon: number): Promise<string | undefined> {
  try {
    const { data } = await client.get('/geocode/reverse', { params: { lat, lon } })
    return (data?.display_name as string) || undefined
  } catch {
    return undefined
  }
}

async function forwardGeocode(query: string): Promise<GeoResult[]> {
  try {
    const { data } = await client.get('/geocode/search', { params: { q: query, limit: 6 } })
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

// Inner map component that handles click events and keeps map in sync
function MapClickHandler({
  onMapClick,
}: {
  onMapClick: (lat: number, lon: number) => void
}) {
  useMapEvents({
    click(e) {
      onMapClick(e.latlng.lat, e.latlng.lng)
    },
  })
  return null
}

// Component that pans map to given coords on change
function MapSync({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap()
  useEffect(() => {
    map.setView(center, zoom)
  }, [center[0], center[1], zoom]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export default function LocationPicker({
  coordinates,
  address,
  label = 'Lokalizacja',
  onChange,
  placeholder = 'np. 52.229676,21.012229',
}: LocationPickerProps) {
  const [open, setOpen] = useState(false)
  const [inputValue, setInputValue] = useState(coordinates)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<GeoResult[]>([])
  const [geoLoading, setGeoLoading] = useState(false)
  const [geoError, setGeoError] = useState<string | null>(null)
  // Results for the *main* field (geocoding a typed place name directly).
  const [mainResults, setMainResults] = useState<GeoResult[]>([])
  const [mainSearching, setMainSearching] = useState(false)
  const [mapCenter, setMapCenter] = useState<[number, number]>(
    parseCoords(coordinates) ?? [52.0, 19.0]
  )
  const [mapZoom, setMapZoom] = useState(parseCoords(coordinates) ? 13 : 5)
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mainDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchWrapRef = useRef<HTMLDivElement>(null)
  const mainWrapRef = useRef<HTMLDivElement>(null)

  // Close the main-field dropdown when clicking outside it.
  useEffect(() => {
    if (!mainResults.length) return
    const onDocClick = (e: MouseEvent) => {
      if (mainWrapRef.current && !mainWrapRef.current.contains(e.target as Node)) {
        setMainResults([])
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [mainResults.length])

  // Keep inputValue in sync when coordinates prop changes externally
  useEffect(() => {
    setInputValue(coordinates)
    const parsed = parseCoords(coordinates)
    if (parsed) {
      setMapCenter(parsed)
      setMapZoom(13)
    }
  }, [coordinates])

  // Debounced search
  const handleSearchChange = (q: string) => {
    setSearchQuery(q)
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
    if (!q.trim()) { setSearchResults([]); return }
    searchDebounceRef.current = setTimeout(async () => {
      const results = await forwardGeocode(q)
      setSearchResults(results)
    }, 600)
  }

  const applyCoords = useCallback(async (lat: number, lon: number) => {
    const coordStr = `${lat.toFixed(6)},${lon.toFixed(6)}`
    setInputValue(coordStr)
    setMapCenter([lat, lon])
    setMapZoom(15)
    const addr = await reverseGeocode(lat, lon)
    onChange(coordStr, addr)
  }, [onChange])

  const handleInputChange = (val: string) => {
    // Paste a Google Maps link or "lat,lng" → auto-extract coordinates.
    const coords = extractCoords(val)
    if (coords) {
      const coordStr = `${coords[0].toFixed(6)},${coords[1].toFixed(6)}`
      setInputValue(coordStr)
      setMapCenter(coords)
      setMapZoom(13)
      setMainResults([])
      onChange(coordStr)
      return
    }
    setInputValue(val)
    if (val === '') { onChange(''); setMainResults([]); setMainSearching(false); return }

    // Typed a place name (contains letters) → geocode it directly in the field.
    if (mainDebounceRef.current) clearTimeout(mainDebounceRef.current)
    if (/[a-zA-ZÀ-ɏ]/.test(val) && val.trim().length >= 3) {
      setMainSearching(true)
      mainDebounceRef.current = setTimeout(async () => {
        const results = await forwardGeocode(val.trim())
        setMainResults(results)
        setMainSearching(false)
      }, 600)
    } else {
      setMainResults([])
      setMainSearching(false)
    }
  }

  // Apply a geocoding result chosen from the main-field dropdown.
  const handleMainResult = (result: GeoResult) => {
    const coordStr = `${result.lat.toFixed(6)},${result.lon.toFixed(6)}`
    setInputValue(coordStr)
    setMapCenter([result.lat, result.lon])
    setMapZoom(14)
    setMainResults([])
    setMainSearching(false)
    onChange(coordStr, result.display_name)
  }

  const handleMapClick = useCallback((lat: number, lon: number) => {
    applyCoords(lat, lon)
  }, [applyCoords])

  const handleMarkerDrag = useCallback((e: L.DragEndEvent) => {
    const { lat, lng } = (e.target as L.Marker).getLatLng()
    applyCoords(lat, lng)
  }, [applyCoords])

  const handleGeolocate = () => {
    if (!navigator.geolocation) {
      setGeoError('Geolokalizacja nie jest dostępna w tej przeglądarce.')
      return
    }
    setGeoLoading(true)
    setGeoError(null)
    navigator.geolocation.getCurrentPosition(
      pos => {
        applyCoords(pos.coords.latitude, pos.coords.longitude)
        setGeoLoading(false)
      },
      () => {
        setGeoError('Nie można pobrać lokalizacji.')
        setGeoLoading(false)
      },
      { timeout: 10000 }
    )
  }

  const handleSearchResult = (result: GeoResult) => {
    const lat = result.lat
    const lon = result.lon
    const coordStr = `${lat.toFixed(6)},${lon.toFixed(6)}`
    setInputValue(coordStr)
    setMapCenter([lat, lon])
    setMapZoom(14)
    setSearchQuery('')
    setSearchResults([])
    onChange(coordStr, result.display_name)
  }

  const parsedCoords = parseCoords(inputValue)
  const provider = MAP_PROVIDERS[DEFAULT_MAP_PROVIDER]

  return (
    <div className="location-picker">
      <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem', display: 'block' }}>
        {label}
      </label>

      <div className="location-picker-input-wrap" ref={mainWrapRef}>
        <div className="location-picker-row">
          <input
            type="text"
            value={inputValue}
            onChange={e => handleInputChange(e.target.value)}
            placeholder={placeholder}
            autoComplete="off"
          />
          <button
            type="button"
            className={`location-picker-btn${open ? ' active' : ''}`}
            onClick={() => setOpen(o => !o)}
            title="Pokaż mapę"
          >
            🗺️
          </button>
          <button
            type="button"
            className="location-picker-btn"
            onClick={handleGeolocate}
            disabled={geoLoading}
            title="Użyj mojej lokalizacji"
            style={{ opacity: geoLoading ? 0.6 : 1 }}
          >
            {geoLoading ? '⏳' : '🎯'}
          </button>
        </div>

        {(mainSearching || mainResults.length > 0) && (
          <div className="location-picker-results main">
            {mainSearching && mainResults.length === 0 && (
              <div className="location-picker-result muted">Szukam adresu…</div>
            )}
            {mainResults.map((r, i) => (
              <div
                key={`${r.lat},${r.lon},${i}`}
                className="location-picker-result"
                onClick={() => handleMainResult(r)}
              >
                {r.display_name}
              </div>
            ))}
          </div>
        )}
      </div>

      {address && (
        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '-0.25rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {address}
        </div>
      )}

      {geoError && (
        <div style={{ fontSize: '0.78rem', color: 'var(--color-danger)' }}>{geoError}</div>
      )}

      {open && (
        <div className="location-picker-map-wrap">
          {/* Search bar above the map */}
          <div className="location-picker-search" ref={searchWrapRef} style={{ position: 'relative' }}>
            <input
              type="text"
              value={searchQuery}
              onChange={e => handleSearchChange(e.target.value)}
              placeholder="Szukaj adresu..."
            />
            {searchResults.length > 0 && (
              <div className="location-picker-results">
                {searchResults.map((r, i) => (
                  <div
                    key={`${r.lat},${r.lon},${i}`}
                    className="location-picker-result"
                    onClick={() => handleSearchResult(r)}
                  >
                    {r.display_name}
                  </div>
                ))}
              </div>
            )}
          </div>

          <MapContainer
            center={mapCenter}
            zoom={mapZoom}
            style={{ height: 240, width: '100%' }}
            scrollWheelZoom
          >
            <TileLayer
              url={provider.url}
              attribution={provider.attribution}
            />
            <MapClickHandler onMapClick={handleMapClick} />
            <MapSync center={mapCenter} zoom={mapZoom} />
            {parsedCoords && (
              <Marker
                position={parsedCoords}
                draggable
                eventHandlers={{ dragend: handleMarkerDrag }}
              />
            )}
          </MapContainer>
        </div>
      )}
    </div>
  )
}
