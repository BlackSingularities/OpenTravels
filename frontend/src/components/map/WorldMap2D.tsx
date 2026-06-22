import { useState, useEffect, useRef, type CSSProperties } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useUIStore } from '../../stores/uiStore'

delete (L.Icon.Default.prototype as any)._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

// ─── Types ────────────────────────────────────────────────────────────────────

interface Flight {
  id: string
  from: { airport: string; city: string; coordinates: [number, number] }
  to: { airport: string; city: string; coordinates: [number, number] }
  airline?: string; flightNumber?: string; aircraft?: string
  distance?: number; duration?: number; departureTime?: string; arrivalTime?: string
  hasGPS: boolean; gpsCoordinates: [number, number][]
}
interface Transport {
  id: string; type: string; from: string; to: string
  fromCoordinates: [number, number]; toCoordinates: [number, number]
  distance?: number; duration?: string | number; departureTime?: string
  hasGPS: boolean; gpsCoordinates: [number, number][]
  price?: number; currency?: string
}
interface CarTrip {
  id: string; from: string; to: string
  fromCoordinates: [number, number]; toCoordinates: [number, number]
  distance?: number; duration?: number; date?: string; vehicle?: string
}
interface AccPin {
  name: string; city: string; coordinates: [number, number] | string
  travelName?: string; checkIn?: string; checkOut?: string
  price?: number; currency?: string; beds?: number; wifi?: boolean
  airConditioning?: boolean; photos?: string[]; usługodawca?: string
}
interface PhotoPin {
  id?: string; coordinates: [number, number] | string
  thumbnailPath?: string; location?: string; title?: string; date?: string
}
interface PlacePin {
  name?: string; coordinates: [number, number] | string; date?: string
  location?: string; price?: number; currency?: string
}
interface SouvenirPin {
  id?: string; name: string; coordinates: [number, number] | string
  date?: string; location?: string; shop?: string; price?: number; currency?: string; thumbnailPath?: string
}

export interface MapData {
  flights?: Flight[]
  carTrips?: CarTrip[]
  otherTransports?: Transport[]
  accommodationPins?: AccPin[]
  photoPins?: PhotoPin[]
  activities?: PlacePin[]
  restaurants?: PlacePin[]
  attractions?: PlacePin[]
  souvenirs?: SouvenirPin[]
  visitedCountries?: string[]
  flightArcs?: Flight[]
}

// ─── Map providers ────────────────────────────────────────────────────────────

const PROVIDERS = {
  osm:          { name: 'OSM',          url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',                                                                 att: '© OpenStreetMap contributors' },
  satellite:    { name: 'Satelita',     url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',                      att: '© Esri' },
  topo:         { name: 'Topografia',   url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',                                                                   att: '© OpenTopoMap' },
  dark:         { name: 'Ciemna',       url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',                                                      att: '© CARTO' },
  light:        { name: 'Jasna',        url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',                                                     att: '© CARTO' },
  voyager:      { name: 'Voyager',      url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',                                           att: '© CARTO' },
  cyclosm:      { name: 'Rowerowa',     url: 'https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',                                                  att: '© CyclOSM' },
  railway:      { name: 'Kolejowa',     url: 'https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png',                                                      att: '© OpenRailwayMap' },
  esriStreets:  { name: 'Esri Streets', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',                  att: '© Esri' },
  esriTerrain:  { name: 'Esri Teren',   url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}',                 att: '© Esri' },
  esriOcean:    { name: 'Esri Ocean',   url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Ocean_Basemap/MapServer/tile/{z}/{y}/{x}',                      att: '© Esri' },
  esriGray:     { name: 'Esri Szara',   url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',      att: '© Esri' },
  humanitarian: { name: 'Humanitarna',  url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',                                                              att: '© HOT' },
} as const
type ProviderKey = keyof typeof PROVIDERS

// ─── Colors & icons ───────────────────────────────────────────────────────────

const TC: Record<string, string> = {
  flight: '#3b82f6', car: '#10b981', train: '#f59e0b', bus: '#8b5cf6',
  ferry: '#06b6d4', taxi: '#f97316', 'tuk-tuk': '#ec4899',
  scooter: '#84cc16', bicycle: '#14b8a6', walk: '#6b7280',
}
const TE: Record<string, string> = {
  train: '🚂', bus: '🚌', ferry: '⛴️', taxi: '🚕',
  'tuk-tuk': '🛺', scooter: '🛵', bicycle: '🚲', walk: '🚶',
}

function mkIcon(em: string, bg: string, sz = 28) {
  return L.divIcon({
    html: `<div style="background:${bg};border-radius:50%;width:${sz}px;height:${sz}px;display:flex;align-items:center;justify-content:center;font-size:${Math.round(sz * 0.58)}px;box-shadow:0 2px 6px rgba(0,0,0,0.35);border:2px solid white;">${em}</div>`,
    className: '',
    iconSize: [sz, sz],
    iconAnchor: [sz / 2, sz / 2],
  })
}

const IC = {
  flightDep: mkIcon('✈️', '#3b82f6'),
  flightArr: mkIcon('🛬', '#10b981'),
  hotel:     mkIcon('🏨', '#f97316'),
  camera:    mkIcon('📷', '#ec4899', 24),
  activity:  mkIcon('⭐', '#22c55e'),
  restaurant:mkIcon('🍽️', '#78350f', 24),
  attraction:mkIcon('🎟️', '#6d28d9', 24),
  souvenir:  mkIcon('🎁', '#db2777', 24),
  car:       mkIcon('🚗', '#10b981'),
  train:     mkIcon('🚂', '#f59e0b'),
  bus:       mkIcon('🚌', '#8b5cf6'),
  ferry:     mkIcon('⛴️', '#06b6d4'),
  taxi:      mkIcon('🚕', '#f97316'),
  tukTuk:    mkIcon('🛺', '#ec4899'),
  scooter:   mkIcon('🛵', '#84cc16'),
  bicycle:   mkIcon('🚲', '#14b8a6'),
  walk:      mkIcon('🚶', '#6b7280'),
}
const TYPE_ICON: Record<string, L.DivIcon> = {
  train: IC.train, bus: IC.bus, ferry: IC.ferry, taxi: IC.taxi,
  'tuk-tuk': IC.tukTuk, scooter: IC.scooter, bicycle: IC.bicycle, walk: IC.walk,
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function pc(c: any): [number, number] | null {
  if (!c) return null
  if (Array.isArray(c) && c.length >= 2) return [+c[0], +c[1]]
  const parts = String(c).split(',').map(s => parseFloat(s.trim()))
  if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) return [parts[0], parts[1]]
  return null
}
function fd(d?: string) {
  if (!d) return ''
  try { return new Date(d).toLocaleDateString('pl-PL') } catch { return d }
}
function fmin(m?: number) {
  if (!m) return ''
  const h = Math.floor(m / 60); const mn = m % 60
  return h > 0 ? `${h}h ${mn}m` : `${mn}m`
}

// ─── Layer config ─────────────────────────────────────────────────────────────

const LAYERS = [
  { key: 'flights',        label: 'Loty',        em: '✈️',  group: 'transport' },
  { key: 'carTrips',       label: 'Auta',        em: '🚗',  group: 'transport' },
  { key: 'trains',         label: 'Pociągi',     em: '🚂',  group: 'transport' },
  { key: 'buses',          label: 'Autobusy',    em: '🚌',  group: 'transport' },
  { key: 'ferries',        label: 'Promy',       em: '⛴️',  group: 'transport' },
  { key: 'taxis',          label: 'Taxi',        em: '🚕',  group: 'transport' },
  { key: 'tukTuks',        label: 'Tuk-tuki',    em: '🛺',  group: 'transport' },
  { key: 'scooters',       label: 'Skutery',     em: '🛵',  group: 'transport' },
  { key: 'bicycles',       label: 'Rowery',      em: '🚲',  group: 'transport' },
  { key: 'walks',          label: 'Spacery',     em: '🚶',  group: 'transport' },
  { key: 'accommodations', label: 'Hotele',      em: '🏨',  group: 'places' },
  { key: 'activities',     label: 'Aktywności',  em: '⭐',  group: 'places' },
  { key: 'restaurants',    label: 'Restauracje', em: '🍽️', group: 'places' },
  { key: 'attractions',    label: 'Atrakcje',    em: '🎟️', group: 'places' },
  { key: 'photos',         label: 'Zdjęcia',     em: '📷',  group: 'media' },
  { key: 'souvenirs',      label: 'Pamiątki',    em: '🎁',  group: 'media' },
] as const
type LayerKey = typeof LAYERS[number]['key']
type Visible = Record<LayerKey, boolean>
const DEFAULT_VISIBLE: Visible = Object.fromEntries(LAYERS.map(l => [l.key, true])) as Visible

function cnt(key: LayerKey, d: MapData, byType: (t: string) => Transport[]): number {
  switch (key) {
    case 'flights':        return d.flights?.length ?? 0
    case 'carTrips':       return d.carTrips?.length ?? 0
    case 'trains':         return byType('train').length
    case 'buses':          return byType('bus').length
    case 'ferries':        return byType('ferry').length
    case 'taxis':          return byType('taxi').length
    case 'tukTuks':        return byType('tuk-tuk').length
    case 'scooters':       return byType('scooter').length
    case 'bicycles':       return byType('bicycle').length
    case 'walks':          return byType('walk').length
    case 'accommodations': return d.accommodationPins?.length ?? 0
    case 'activities':     return d.activities?.length ?? 0
    case 'restaurants':    return d.restaurants?.length ?? 0
    case 'attractions':    return d.attractions?.length ?? 0
    case 'photos':         return d.photoPins?.length ?? 0
    case 'souvenirs':      return d.souvenirs?.length ?? 0
    default:               return 0
  }
}

const GROUPS = [
  { label: 'Transport',     keys: ['flights','carTrips','trains','buses','ferries','taxis','tukTuks','scooters','bicycles','walks'] as LayerKey[] },
  { label: 'Miejsca',       keys: ['accommodations','activities','restaurants','attractions'] as LayerKey[] },
  { label: 'Wspomnienia',   keys: ['photos','souvenirs'] as LayerKey[] },
]

// ─── Inner components ─────────────────────────────────────────────────────────

function BoundsFitter({ data }: { data: MapData }) {
  const map = useMap()
  useEffect(() => {
    const pts: [number, number][] = []
    const add = (c: any) => { const p = pc(c); if (p) pts.push(p) }
    data.flights?.forEach(f => { add(f.from.coordinates); add(f.to.coordinates) })
    data.carTrips?.forEach(c => { add(c.fromCoordinates); add(c.toCoordinates) })
    data.otherTransports?.forEach(t => { add(t.fromCoordinates); add(t.toCoordinates) })
    data.accommodationPins?.forEach(a => add(a.coordinates))
    if (pts.length > 0) {
      setTimeout(() => {
        try { map.fitBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 15 }) } catch {}
      }, 400)
    }
  }, [map, data])
  return null
}

function FlightRoute({ f }: { f: Flight }) {
  const from = pc(f.from.coordinates); const to = pc(f.to.coordinates)
  if (!from || !to) return null
  const pts: [number, number][] = f.hasGPS && f.gpsCoordinates?.length > 1 ? f.gpsCoordinates : [from, to]
  const dashed = pts.length <= 2
  return (
    <>
      <Polyline positions={pts} color={TC.flight} weight={dashed ? 2 : 2.5} opacity={0.75} dashArray={dashed ? '6,12' : undefined}>
        <Popup>
          <div style={{ minWidth: 200 }}>
            <p style={{ fontWeight: 700, margin: '0 0 4px' }}>✈️ {f.airline} {f.flightNumber}</p>
            <p style={{ margin: '0 0 2px', fontSize: 12 }}>{f.from.city} → {f.to.city}</p>
            {f.departureTime && <p style={{ margin: '0 0 4px', fontSize: 12 }}>📅 {fd(f.departureTime)}</p>}
            <div style={{ display: 'flex', gap: 12, fontSize: 12 }}>
              {f.distance && <span>📏 {f.distance} km</span>}
              {f.duration && <span>⏱️ {fmin(f.duration)}</span>}
            </div>
            {f.aircraft && <p style={{ margin: '4px 0 0', fontSize: 11, color: '#6b7280' }}>🛩️ {f.aircraft}</p>}
            {dashed && <p style={{ margin: '4px 0 0', fontSize: 11, color: '#9ca3af', fontStyle: 'italic' }}>* brak GPS</p>}
          </div>
        </Popup>
      </Polyline>
      <Marker position={from} icon={IC.flightDep}>
        <Popup><p style={{ margin: 0, fontWeight: 600 }}>{f.from.city} ({f.from.airport}){f.departureTime && <><br /><small>{fd(f.departureTime)}</small></>}</p></Popup>
      </Marker>
      <Marker position={to} icon={IC.flightArr}>
        <Popup><p style={{ margin: 0, fontWeight: 600 }}>{f.to.city} ({f.to.airport})</p></Popup>
      </Marker>
    </>
  )
}

function CarRoute({ c }: { c: CarTrip }) {
  const from = pc(c.fromCoordinates); const to = pc(c.toCoordinates)
  if (!from || !to) return null
  const car = c as CarTrip & { hasGPS?: boolean; gpsCoordinates?: [number, number][] }
  const gps = car.gpsCoordinates ?? []
  const pts: [number, number][] = car.hasGPS && gps.length > 1 ? gps : [from, to]
  const dashed = pts.length <= 2
  return (
    <>
      <Polyline positions={pts} color={TC.car} weight={dashed ? 2 : 2.5} opacity={0.7} dashArray={dashed ? '6,12' : undefined}>
        <Popup>
          <p style={{ fontWeight: 700, margin: '0 0 4px' }}>🚗 {c.from} → {c.to}</p>
          {c.vehicle && <p style={{ margin: '0 0 2px', fontSize: 12 }}>{c.vehicle}</p>}
          {c.date && <p style={{ margin: '0 0 2px', fontSize: 12 }}>📅 {fd(c.date)}</p>}
          {c.distance && <p style={{ margin: 0, fontSize: 12 }}>📏 {c.distance} km</p>}
        </Popup>
      </Polyline>
      <Marker position={from} icon={IC.car}><Popup><p>{c.from}</p></Popup></Marker>
      <Marker position={to} icon={IC.car}><Popup><p>{c.to}</p></Popup></Marker>
    </>
  )
}

function TransportRoute({ t }: { t: Transport }) {
  const from = pc(t.fromCoordinates); const to = pc(t.toCoordinates)
  if (!from || !to) return null
  const pts: [number, number][] = t.hasGPS && t.gpsCoordinates?.length > 1 ? t.gpsCoordinates : [from, to]
  const dashed = pts.length <= 2
  const color = TC[t.type] ?? '#718096'
  const em = TE[t.type] ?? '🚌'
  const icon = TYPE_ICON[t.type] ?? IC.bus
  return (
    <>
      <Polyline positions={pts} color={color} weight={dashed ? 2 : 2.5} opacity={0.75} dashArray={dashed ? '4,8' : undefined}>
        <Popup>
          <p style={{ fontWeight: 700, margin: '0 0 4px' }}>{em} {t.from} → {t.to}</p>
          {t.departureTime && <p style={{ margin: '0 0 2px', fontSize: 12 }}>📅 {fd(t.departureTime)}</p>}
          {t.distance && <p style={{ margin: '0 0 2px', fontSize: 12 }}>📏 {t.distance} km</p>}
          {t.price && <p style={{ margin: 0, fontSize: 12 }}>💰 {t.price} {t.currency ?? 'PLN'}</p>}
        </Popup>
      </Polyline>
      <Marker position={from} icon={icon}><Popup><p>{t.from}</p></Popup></Marker>
      <Marker position={to} icon={icon}><Popup><p>{t.to}</p></Popup></Marker>
    </>
  )
}

function AccPopup({ a }: { a: AccPin }) {
  return (
    <div style={{ minWidth: 200, maxWidth: 280 }}>
      {a.photos?.[0] && <img src={a.photos[0]} alt={a.name} style={{ width: '100%', borderRadius: 6, marginBottom: 6 }} />}
      <p style={{ fontWeight: 700, margin: '0 0 4px' }}>🏨 {a.name}</p>
      {a.travelName && <p style={{ margin: '0 0 2px', color: '#6b7280', fontSize: 11 }}>{a.travelName}</p>}
      <p style={{ margin: '0 0 2px', color: '#6b7280', fontSize: 12 }}>{a.city}</p>
      {a.usługodawca && <p style={{ margin: '0 0 2px', fontSize: 12 }}>🏢 {a.usługodawca}</p>}
      {a.checkIn && <p style={{ margin: '0 0 2px', fontSize: 12 }}>📅 {fd(a.checkIn)} – {fd(a.checkOut)}</p>}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: 11, marginTop: 4 }}>
        {a.beds && <span>🛏️ {a.beds}</span>}
        {a.wifi && <span>📶</span>}
        {a.airConditioning && <span>❄️</span>}
        {a.price && <span>💰 {a.price} {a.currency ?? 'PLN'}</span>}
      </div>
    </div>
  )
}

// ─── Overlay style ────────────────────────────────────────────────────────────

const card: CSSProperties = {
  background: 'rgba(255,255,255,0.94)',
  backdropFilter: 'blur(12px)',
  borderRadius: 14,
  boxShadow: '0 4px 20px rgba(0,0,0,0.13)',
  border: '1px solid rgba(255,255,255,0.6)',
}

const selectStyle: CSSProperties = {
  padding: '3px 8px',
  borderRadius: 9,
  border: '1.5px solid #e5e7eb',
  fontSize: 12,
  fontWeight: 500,
  background: 'white',
  color: '#374151',
  cursor: 'pointer',
  outline: 'none',
  minWidth: 90,
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface Props {
  data?: MapData
  height?: string
  availableYears?: number[]
  availableTravels?: { id: string; name: string; startDate?: string }[]
  yearFilter?: number
  travelIdFilter?: string
  onYearFilter?: (y: number | undefined) => void
  onTravelFilter?: (id: string | undefined) => void
}

// ─── Main export ──────────────────────────────────────────────────────────────

export default function WorldMap2D({
  data = {},
  height,
  availableYears = [],
  availableTravels = [],
  yearFilter,
  travelIdFilter,
  onYearFilter,
  onTravelFilter,
}: Props) {
  const darkMode = useUIStore(s => s.darkMode)
  const [provider, setProvider] = useState<ProviderKey>(darkMode ? 'dark' : 'light')
  const [visible, setVisible] = useState<Visible>(DEFAULT_VISIBLE)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setProvider(darkMode ? 'dark' : 'light') }, [darkMode])

  // Track browser fullscreen state (ESC key etc.)
  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', handler)
    return () => document.removeEventListener('fullscreenchange', handler)
  }, [])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen()
    } else {
      containerRef.current?.requestFullscreen()
    }
  }

  const toggle = (k: LayerKey) => setVisible(v => ({ ...v, [k]: !v[k] }))

  const mapFlights = data.flights ?? data.flightArcs ?? []
  const mapOther = data.otherTransports ?? []
  const byType = (t: string) => mapOther.filter(x => x.type === t)

  // Sample photos max 2000
  const allPhotos = data.photoPins ?? []
  const step = allPhotos.length > 2000 ? Math.ceil(allPhotos.length / 2000) : 1
  const photos = allPhotos.filter((_, i) => i % step === 0)

  const mapH = height ?? '100%'

  return (
    <div
      ref={containerRef}
      style={{ position: 'relative', height: mapH, width: '100%', background: '#e5e7eb' }}
    >
      {/* ── Provider selector ─────────────────────────────── */}
      <div style={{ ...card, position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 1000, display: 'flex', gap: 3, flexWrap: 'wrap', maxWidth: 'min(95vw, 860px)', padding: '5px 10px', justifyContent: 'center' }}>
        {(Object.entries(PROVIDERS) as [ProviderKey, typeof PROVIDERS[ProviderKey]][]).map(([k, p]) => (
          <button key={k} onClick={() => setProvider(k)}
            style={{ padding: '2px 9px', borderRadius: 10, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: provider === k ? 700 : 400, background: provider === k ? '#3b82f6' : 'transparent', color: provider === k ? 'white' : '#374151', transition: 'all 0.15s', whiteSpace: 'nowrap' }}>
            {p.name}
          </button>
        ))}
      </div>

      {/* ── Filters ────────────────────────────────────────── */}
      {(availableYears.length > 0 || availableTravels.length > 0) && (
        <div style={{ ...card, position: 'absolute', top: 10, left: 60, zIndex: 1000, display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px' }}>
          {availableYears.length > 0 && (
            <select
              style={selectStyle}
              value={yearFilter ?? ''}
              onChange={e => onYearFilter?.(e.target.value ? parseInt(e.target.value) : undefined)}
            >
              <option value="">Wszystkie lata</option>
              {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
          {availableTravels.length > 0 && (
            <select
              style={{ ...selectStyle, minWidth: 140 }}
              value={travelIdFilter ?? ''}
              onChange={e => onTravelFilter?.(e.target.value || undefined)}
            >
              <option value="">Wszystkie podróże</option>
              {availableTravels.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          )}
          {(yearFilter || travelIdFilter) && (
            <button
              onClick={() => { onYearFilter?.(undefined); onTravelFilter?.(undefined) }}
              style={{ padding: '3px 8px', borderRadius: 8, border: '1px solid #e5e7eb', background: '#fee2e2', color: '#dc2626', fontSize: 11, cursor: 'pointer', fontWeight: 600 }}
              title="Wyczyść filtry"
            >✕</button>
          )}
        </div>
      )}

      {/* ── Fullscreen button ──────────────────────────────── */}
      <button onClick={toggleFullscreen}
        style={{ ...card, position: 'absolute', top: 10, right: 10, zIndex: 1000, padding: '6px 10px', border: 'none', cursor: 'pointer', fontSize: 16, borderRadius: 10 }}>
        {isFullscreen ? '✕' : '⛶'}
      </button>

      {/* ── Map ───────────────────────────────────────────── */}
      <MapContainer center={[30, 15]} zoom={2} style={{ height: '100%', width: '100%' }} attributionControl={false}>
        <TileLayer key={provider} attribution={PROVIDERS[provider].att} url={PROVIDERS[provider].url} />
        <BoundsFitter data={data} />

        {visible.flights && mapFlights.map(f => <FlightRoute key={f.id} f={f} />)}
        {visible.carTrips && data.carTrips?.map(c => <CarRoute key={c.id} c={c} />)}
        {visible.trains   && byType('train').map(t => <TransportRoute key={t.id} t={t} />)}
        {visible.buses    && byType('bus').map(t => <TransportRoute key={t.id} t={t} />)}
        {visible.ferries  && byType('ferry').map(t => <TransportRoute key={t.id} t={t} />)}
        {visible.taxis    && byType('taxi').map(t => <TransportRoute key={t.id} t={t} />)}
        {visible.tukTuks  && byType('tuk-tuk').map(t => <TransportRoute key={t.id} t={t} />)}
        {visible.scooters && byType('scooter').map(t => <TransportRoute key={t.id} t={t} />)}
        {visible.bicycles && byType('bicycle').map(t => <TransportRoute key={t.id} t={t} />)}
        {visible.walks    && byType('walk').map(t => <TransportRoute key={t.id} t={t} />)}

        {visible.accommodations && data.accommodationPins?.map((a, i) => {
          const pos = pc(a.coordinates); if (!pos) return null
          return <Marker key={i} position={pos} icon={IC.hotel}><Popup><AccPopup a={a} /></Popup></Marker>
        })}

        {visible.activities && data.activities?.map((a, i) => {
          const pos = pc(a.coordinates); if (!pos) return null
          return (
            <Marker key={i} position={pos} icon={IC.activity}>
              <Popup>
                <p style={{ fontWeight: 700, margin: '0 0 4px' }}>⭐ {a.name}</p>
                {a.location && <p style={{ margin: '0 0 2px', fontSize: 12, color: '#6b7280' }}>{a.location}</p>}
                {a.date && <p style={{ margin: '0 0 2px', fontSize: 12 }}>📅 {fd(a.date)}</p>}
                {a.price && <p style={{ margin: 0, fontSize: 12, color: '#059669' }}>💰 {a.price} {a.currency ?? 'PLN'}</p>}
              </Popup>
            </Marker>
          )
        })}

        {visible.restaurants && data.restaurants?.map((r, i) => {
          const pos = pc(r.coordinates); if (!pos) return null
          return (
            <Marker key={i} position={pos} icon={IC.restaurant}>
              <Popup>
                <p style={{ fontWeight: 700, margin: '0 0 4px' }}>🍽️ {r.name}</p>
                {r.location && <p style={{ margin: '0 0 2px', fontSize: 12, color: '#6b7280' }}>{r.location}</p>}
                {r.date && <p style={{ margin: 0, fontSize: 12 }}>📅 {fd(r.date)}</p>}
              </Popup>
            </Marker>
          )
        })}

        {visible.attractions && data.attractions?.map((a, i) => {
          const pos = pc(a.coordinates); if (!pos) return null
          return (
            <Marker key={i} position={pos} icon={IC.attraction}>
              <Popup>
                <p style={{ fontWeight: 700, margin: '0 0 4px' }}>🎟️ {a.name}</p>
                {a.location && <p style={{ margin: '0 0 2px', fontSize: 12, color: '#6b7280' }}>{a.location}</p>}
                {a.date && <p style={{ margin: '0 0 2px', fontSize: 12 }}>📅 {fd(a.date)}</p>}
                {a.price && <p style={{ margin: 0, fontSize: 12, color: '#059669' }}>💰 {a.price} {a.currency ?? 'PLN'}</p>}
              </Popup>
            </Marker>
          )
        })}

        {visible.photos && photos.map((p, i) => {
          const pos = pc(p.coordinates); if (!pos) return null
          return (
            <Marker key={p.id ?? i} position={pos} icon={IC.camera}>
              <Popup>
                <div style={{ minWidth: 160, maxWidth: 220 }}>
                  {p.thumbnailPath && <img src={p.thumbnailPath} alt="" style={{ width: '100%', borderRadius: 6, marginBottom: 4 }} />}
                  <p style={{ fontWeight: 600, margin: '0 0 2px', fontSize: 12 }}>📷 {p.title || p.location || 'Zdjęcie'}</p>
                  {p.date && <p style={{ margin: 0, fontSize: 11, color: '#6b7280' }}>📅 {fd(p.date)}</p>}
                </div>
              </Popup>
            </Marker>
          )
        })}

        {visible.souvenirs && data.souvenirs?.map((s, i) => {
          const pos = pc(s.coordinates); if (!pos) return null
          return (
            <Marker key={s.id ?? i} position={pos} icon={IC.souvenir}>
              <Popup>
                <div style={{ minWidth: 160 }}>
                  {s.thumbnailPath && <img src={s.thumbnailPath} alt={s.name} style={{ width: '100%', borderRadius: 6, marginBottom: 4 }} />}
                  <p style={{ fontWeight: 700, margin: '0 0 4px' }}>🎁 {s.name}</p>
                  {s.location && <p style={{ margin: '0 0 2px', fontSize: 12, color: '#6b7280' }}>{s.location}</p>}
                  {s.shop && <p style={{ margin: '0 0 2px', fontSize: 12 }}>🏪 {s.shop}</p>}
                  {s.date && <p style={{ margin: '0 0 2px', fontSize: 12 }}>📅 {fd(s.date)}</p>}
                  {s.price && <p style={{ margin: 0, fontSize: 12, color: '#059669' }}>💰 {s.price} {s.currency ?? 'PLN'}</p>}
                </div>
              </Popup>
            </Marker>
          )
        })}
      </MapContainer>

      {/* ── Layer toggles ────────────────────────────────── */}
      <div style={{ ...card, position: 'absolute', bottom: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 1000, padding: '7px 12px', maxWidth: 'min(95vw, 1000px)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'center', alignItems: 'center' }}>
          {GROUPS.map((g, gi) => {
            // collect only layers with count > 0 or that are on
            const layersToShow = g.keys
              .map(k => ({ k, layer: LAYERS.find(l => l.key === k)!, n: cnt(k, data, t => byType(t)) }))
              .filter(({ n }) => n > 0)

            if (layersToShow.length === 0) return null

            return (
              <div key={g.label} style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                <span style={{ fontSize: 10, color: '#9ca3af', marginRight: 2, userSelect: 'none', whiteSpace: 'nowrap' }}>{g.label}:</span>
                {layersToShow.map(({ k, layer, n }) => {
                  const on = visible[k]
                  return (
                    <button key={k} onClick={() => toggle(k)}
                      style={{ display: 'flex', alignItems: 'center', gap: 3, padding: '2px 7px', borderRadius: 9, border: `1.5px solid ${on ? '#3b82f6' : '#e5e7eb'}`, cursor: 'pointer', fontSize: 11, background: on ? '#eff6ff' : 'transparent', color: on ? '#1d4ed8' : '#9ca3af', transition: 'all 0.15s', whiteSpace: 'nowrap' }}>
                      <span>{layer.em}</span>
                      <span style={{ fontWeight: on ? 600 : 400 }}>{layer.label}</span>
                      <span style={{ background: on ? '#3b82f6' : '#e5e7eb', color: on ? 'white' : '#6b7280', borderRadius: 7, padding: '0 4px', fontSize: 10 }}>{n}</span>
                    </button>
                  )
                })}
                {gi < GROUPS.length - 1 && (
                  <span style={{ width: 1, height: 18, background: '#e5e7eb', margin: '0 4px', display: 'inline-block' }} />
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
