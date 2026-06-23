import { useState, useEffect, useRef, useCallback } from 'react'
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import { MAP_PROVIDERS, DEFAULT_MAP_PROVIDER } from '../../config/mapProviders'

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

interface NominatimResult {
  lat: string
  lon: string
  display_name: string
  place_id: number
}

function parseCoords(s: string): [number, number] | null {
  const parts = s.split(',').map(p => parseFloat(p.trim()))
  if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
    return [parts[0], parts[1]]
  }
  return null
}

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org'
const USER_AGENT = 'Podrozownik/2.0'

let lastNominatimCall = 0
async function nominatimFetch(url: string): Promise<Response> {
  const now = Date.now()
  const wait = Math.max(0, 1000 - (now - lastNominatimCall))
  if (wait > 0) await new Promise(r => setTimeout(r, wait))
  lastNominatimCall = Date.now()
  return fetch(url, { headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'pl,en' } })
}

async function reverseGeocode(lat: number, lon: number): Promise<string | undefined> {
  try {
    const res = await nominatimFetch(`${NOMINATIM_BASE}/reverse?lat=${lat}&lon=${lon}&format=json`)
    if (!res.ok) return undefined
    const data = await res.json()
    return data.display_name as string
  } catch {
    return undefined
  }
}

async function forwardGeocode(query: string): Promise<NominatimResult[]> {
  try {
    const res = await nominatimFetch(
      `${NOMINATIM_BASE}/search?q=${encodeURIComponent(query)}&format=json&limit=5`
    )
    if (!res.ok) return []
    return await res.json()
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
  const [searchResults, setSearchResults] = useState<NominatimResult[]>([])
  const [geoLoading, setGeoLoading] = useState(false)
  const [geoError, setGeoError] = useState<string | null>(null)
  const [mapCenter, setMapCenter] = useState<[number, number]>(
    parseCoords(coordinates) ?? [52.0, 19.0]
  )
  const [mapZoom, setMapZoom] = useState(parseCoords(coordinates) ? 13 : 5)
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchWrapRef = useRef<HTMLDivElement>(null)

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
    setInputValue(val)
    const parsed = parseCoords(val)
    if (parsed) {
      setMapCenter(parsed)
      setMapZoom(13)
      onChange(val)
    } else if (val === '') {
      onChange('')
    }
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

  const handleSearchResult = (result: NominatimResult) => {
    const lat = parseFloat(result.lat)
    const lon = parseFloat(result.lon)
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

      <div className="location-picker-row">
        <input
          type="text"
          value={inputValue}
          onChange={e => handleInputChange(e.target.value)}
          placeholder={placeholder}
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
                {searchResults.map(r => (
                  <div
                    key={r.place_id}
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
