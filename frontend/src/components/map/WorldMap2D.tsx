import { useState, useEffect, useRef, useMemo, type ReactNode } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useUIStore } from '../../stores/uiStore'
import { getMapProvider, MAP_PROVIDERS, type MapProviderKey } from '../../config/mapProviders'
import { imgUrl } from '../../utils/imageUrl'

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
  price?: number; currency?: string; notes?: string
}
interface CarTrip {
  id: string; from: string; to: string
  fromCoordinates: [number, number]; toCoordinates: [number, number]
  distance?: number; duration?: number; date?: string; vehicle?: string; notes?: string
}
interface AccPin {
  name: string; city: string; coordinates: [number, number] | string
  travelName?: string; checkIn?: string; checkOut?: string
  price?: number; currency?: string; beds?: number; wifi?: boolean
  airConditioning?: boolean; photos?: string[]; provider?: string; usługodawca?: string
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

// ─── Colors & icons ───────────────────────────────────────────────────────────

const TC: Record<string, string> = {
  flight: '#3b82f6', car: '#10b981', train: '#f59e0b', bus: '#8b5cf6',
  ferry: '#06b6d4', taxi: '#f97316', metro: '#2563eb', tram: '#0ea5e9',
  walk: '#6b7280', other: '#64748b',
}
const TE: Record<string, string> = {
  train: '🚂', bus: '🚌', ferry: '⛴️', taxi: '🚕',
  metro: '🚇', tram: '🚊', walk: '🚶', other: '🧭',
}
const TYPE_LABEL: Record<string, string> = {
  flight: 'Lot', car: 'Auto', train: 'Pociąg', bus: 'Autobus', ferry: 'Prom',
  taxi: 'Taxi', metro: 'Metro', tram: 'Tramwaj', walk: 'Spacer', other: 'Inne',
}

function mkIcon(em: string, bg: string, sz = 28) {
  return L.divIcon({
    html: `<div style="background:${bg};border-radius:50%;width:${sz}px;height:${sz}px;display:flex;align-items:center;justify-content:center;font-size:${Math.round(sz * 0.58)}px;box-shadow:0 2px 6px rgba(0,0,0,0.35);border:2px solid white;">${em}</div>`,
    className: '',
    iconSize: [sz, sz],
    iconAnchor: [sz / 2, sz / 2],
  })
}
// Small hollow dot for route endpoints — unobtrusive when many routes are shown.
function endpointIcon(color: string) {
  return L.divIcon({
    html: `<div style="width:11px;height:11px;border-radius:50%;background:${color};border:2px solid white;box-shadow:0 1px 3px rgba(0,0,0,0.4);"></div>`,
    className: '',
    iconSize: [11, 11],
    iconAnchor: [5.5, 5.5],
  })
}
const ENDPOINT_ICONS: Record<string, L.DivIcon> = Object.fromEntries(
  Object.entries(TC).map(([k, c]) => [k, endpointIcon(c)])
)

const IC = {
  flightDep: mkIcon('✈️', '#3b82f6'),
  flightArr: mkIcon('🛬', '#10b981'),
  hotel:     mkIcon('🏨', '#f97316'),
  camera:    mkIcon('📷', '#ec4899', 24),
  activity:  mkIcon('⭐', '#22c55e'),
  restaurant:mkIcon('🍽️', '#78350f', 24),
  attraction:mkIcon('🎟️', '#6d28d9', 24),
  souvenir:  mkIcon('🎁', '#db2777', 24),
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
  return d.slice(0, 10).split('-').reverse().join('-')
}
function fmin(m?: number) {
  if (!m) return ''
  const h = Math.floor(m / 60); const mn = m % 60
  return h > 0 ? `${h}h ${mn}m` : `${mn}m`
}
function fkm(km: number) {
  if (km >= 1000) return `${(km / 1000).toFixed(1)} tys. km`
  return `${Math.round(km).toLocaleString('pl-PL')} km`
}

// ─── Layer config ─────────────────────────────────────────────────────────────

const LAYERS = [
  { key: 'flights',        label: 'Loty',        em: '✈️',  group: 'transport' },
  { key: 'carTrips',       label: 'Auta',        em: '🚗',  group: 'transport' },
  { key: 'trains',         label: 'Pociągi',     em: '🚂',  group: 'transport' },
  { key: 'buses',          label: 'Autobusy',    em: '🚌',  group: 'transport' },
  { key: 'ferries',        label: 'Promy',       em: '⛴️',  group: 'transport' },
  { key: 'metros',         label: 'Metro',       em: '🚇',  group: 'transport' },
  { key: 'trams',          label: 'Tramwaje',    em: '🚊',  group: 'transport' },
  { key: 'taxis',          label: 'Taxi',        em: '🚕',  group: 'transport' },
  { key: 'walks',          label: 'Spacery',     em: '🚶',  group: 'transport' },
  { key: 'others',         label: 'Inne',        em: '🧭',  group: 'transport' },
  { key: 'accommodations', label: 'Hotele',      em: '🏨',  group: 'places' },
  { key: 'activities',     label: 'Aktywności',  em: '⭐',  group: 'places' },
  { key: 'restaurants',    label: 'Restauracje', em: '🍽️', group: 'places' },
  { key: 'attractions',    label: 'Atrakcje',    em: '🎟️', group: 'places' },
  { key: 'photos',         label: 'Zdjęcia',     em: '📷',  group: 'media' },
  { key: 'souvenirs',      label: 'Zakupy',      em: '🛍️', group: 'media' },
] as const
type LayerKey = typeof LAYERS[number]['key']
type Visible = Record<LayerKey, boolean>
const DEFAULT_VISIBLE: Visible = Object.fromEntries(LAYERS.map(l => [l.key, true])) as Visible

// Layer key → transport `type` (drives both rendering and stats)
const TRANSPORT_LAYERS: [LayerKey, string][] = [
  ['trains', 'train'], ['buses', 'bus'], ['ferries', 'ferry'], ['taxis', 'taxi'],
  ['metros', 'metro'], ['trams', 'tram'], ['walks', 'walk'], ['others', 'other'],
]

function cnt(key: LayerKey, d: MapData, byType: (t: string) => Transport[]): number {
  switch (key) {
    case 'flights':        return d.flights?.length ?? d.flightArcs?.length ?? 0
    case 'carTrips':       return d.carTrips?.length ?? 0
    case 'trains':         return byType('train').length
    case 'buses':          return byType('bus').length
    case 'ferries':        return byType('ferry').length
    case 'taxis':          return byType('taxi').length
    case 'metros':         return byType('metro').length
    case 'trams':          return byType('tram').length
    case 'walks':          return byType('walk').length
    case 'others':         return byType('other').length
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
  { label: 'Transport',   keys: ['flights','carTrips','trains','buses','ferries','metros','trams','taxis','walks','others'] as LayerKey[] },
  { label: 'Miejsca',     keys: ['accommodations','activities','restaurants','attractions'] as LayerKey[] },
  { label: 'Wspomnienia', keys: ['photos','souvenirs'] as LayerKey[] },
]

// ─── Map instance bridge (for recenter) ─────────────────────────────────────────

function computeBounds(data: MapData): L.LatLngBounds | null {
  const pts: [number, number][] = []
  const add = (c: any) => { const p = pc(c); if (p) pts.push(p) }
  data.flights?.forEach(f => { add(f.from.coordinates); add(f.to.coordinates) })
  data.flightArcs?.forEach(f => { add(f.from.coordinates); add(f.to.coordinates) })
  data.carTrips?.forEach(c => { add(c.fromCoordinates); add(c.toCoordinates) })
  data.otherTransports?.forEach(t => { add(t.fromCoordinates); add(t.toCoordinates) })
  data.accommodationPins?.forEach(a => add(a.coordinates))
  data.activities?.forEach(a => add(a.coordinates))
  data.attractions?.forEach(a => add(a.coordinates))
  return pts.length ? L.latLngBounds(pts) : null
}

function MapBridge({ data, onMap }: { data: MapData; onMap: (m: L.Map) => void }) {
  const map = useMap()
  useEffect(() => { onMap(map) }, [map, onMap])
  useEffect(() => {
    const b = computeBounds(data)
    if (b) {
      const t = setTimeout(() => { try { map.fitBounds(b, { padding: [60, 60], maxZoom: 15 }) } catch {} }, 400)
      return () => clearTimeout(t)
    }
  }, [map, data])
  return null
}

// ─── Route rendering ────────────────────────────────────────────────────────────

interface RouteLineProps {
  positions: [number, number][]
  color: string
  dashed: boolean
  gps: boolean
  children: ReactNode
}
function RouteLine({ positions, color, dashed, gps, children }: RouteLineProps) {
  // Solid GPS/CSV tracks get a bold line + white casing for contrast.
  // Approximated routes (no track) are a thinner dashed line, no casing,
  // so the dashes stay clearly readable.
  const weight = gps ? 3.5 : 2
  return (
    <>
      {!dashed && <Polyline positions={positions} color="#ffffff" weight={weight + 3} opacity={0.35} />}
      <Polyline
        positions={positions}
        color={color}
        weight={weight}
        opacity={dashed ? 0.8 : 0.9}
        dashArray={dashed ? '4,10' : undefined}
        lineCap="round"
        lineJoin="round"
      >
        <Popup>{children}</Popup>
      </Polyline>
    </>
  )
}

function FlightRoute({ f, showMarkers }: { f: Flight; showMarkers: boolean }) {
  const from = pc(f.from.coordinates); const to = pc(f.to.coordinates)
  if (!from || !to) return null
  // Solid line = has a real GPS/CSV track; dashed = approximated (from→to only).
  const hasTrack = !!f.hasGPS && (f.gpsCoordinates?.length ?? 0) > 1
  const pts: [number, number][] = hasTrack ? f.gpsCoordinates : [from, to]
  const dashed = !hasTrack
  return (
    <>
      <RouteLine positions={pts} color={TC.flight} dashed={dashed} gps={!dashed}>
        <div className="map-pop">
          <p className="map-pop__title">
            ✈️ {f.airline} {f.flightNumber}
            <span className="map-pop__tag" style={{ background: TC.flight }}>Lot</span>
          </p>
          <p className="map-pop__route">{f.from.city} <span className="arr">→</span> {f.to.city}</p>
          {f.departureTime && <p className="map-pop__sub">📅 {fd(f.departureTime)}</p>}
          <div className="map-pop__meta">
            {f.distance ? <span>📏 {f.distance} km</span> : null}
            {f.duration ? <span>⏱️ {fmin(f.duration)}</span> : null}
            {f.aircraft ? <span>🛩️ {f.aircraft}</span> : null}
          </div>
          {dashed && <p className="map-pop__note">* trasa przybliżona (brak GPS)</p>}
        </div>
      </RouteLine>
      {showMarkers && (
        <>
          <Marker position={from} icon={IC.flightDep}>
            <Popup><div className="map-pop"><p className="map-pop__title">✈️ {f.from.city}</p><p className="map-pop__sub">{f.from.airport}{f.departureTime ? ` · ${fd(f.departureTime)}` : ''}</p></div></Popup>
          </Marker>
          <Marker position={to} icon={IC.flightArr}>
            <Popup><div className="map-pop"><p className="map-pop__title">🛬 {f.to.city}</p><p className="map-pop__sub">{f.to.airport}</p></div></Popup>
          </Marker>
        </>
      )}
    </>
  )
}

function CarRoute({ c, showMarkers }: { c: CarTrip; showMarkers: boolean }) {
  const from = pc(c.fromCoordinates); const to = pc(c.toCoordinates)
  if (!from || !to) return null
  const car = c as CarTrip & { hasGPS?: boolean; gpsCoordinates?: [number, number][] }
  const gps = car.gpsCoordinates ?? []
  const hasTrack = !!car.hasGPS && gps.length > 1
  const pts: [number, number][] = hasTrack ? gps : [from, to]
  const dashed = !hasTrack
  return (
    <>
      <RouteLine positions={pts} color={TC.car} dashed={dashed} gps={!dashed}>
        <div className="map-pop">
          <p className="map-pop__title">
            🚗 Przejazd
            <span className="map-pop__tag" style={{ background: TC.car }}>Auto</span>
          </p>
          <p className="map-pop__route">{c.from} <span className="arr">→</span> {c.to}</p>
          {c.vehicle && <p className="map-pop__sub">🚙 {c.vehicle}</p>}
          <div className="map-pop__meta">
            {c.date ? <span>📅 {fd(c.date)}</span> : null}
            {c.distance ? <span>📏 {c.distance} km</span> : null}
            {c.duration ? <span>⏱️ {fmin(c.duration)}</span> : null}
          </div>
          {dashed && <p className="map-pop__note">* trasa przybliżona (brak GPS)</p>}
        </div>
      </RouteLine>
      {showMarkers && (
        <>
          <Marker position={from} icon={ENDPOINT_ICONS.car}><Popup><div className="map-pop"><p className="map-pop__title">📍 {c.from}</p></div></Popup></Marker>
          <Marker position={to} icon={ENDPOINT_ICONS.car}><Popup><div className="map-pop"><p className="map-pop__title">🏁 {c.to}</p></div></Popup></Marker>
        </>
      )}
    </>
  )
}

function TransportRoute({ t, showMarkers }: { t: Transport; showMarkers: boolean }) {
  const from = pc(t.fromCoordinates); const to = pc(t.toCoordinates)
  if (!from || !to) return null
  const hasTrack = !!t.hasGPS && (t.gpsCoordinates?.length ?? 0) > 1
  const pts: [number, number][] = hasTrack ? t.gpsCoordinates : [from, to]
  const dashed = !hasTrack
  const color = TC[t.type] ?? '#64748b'
  const em = TE[t.type] ?? '🚌'
  const endpoint = ENDPOINT_ICONS[t.type] ?? ENDPOINT_ICONS.other
  return (
    <>
      <RouteLine positions={pts} color={color} dashed={dashed} gps={!dashed}>
        <div className="map-pop">
          <p className="map-pop__title">
            {em} {TYPE_LABEL[t.type] ?? 'Transport'}
            <span className="map-pop__tag" style={{ background: color }}>{TYPE_LABEL[t.type] ?? t.type}</span>
          </p>
          <p className="map-pop__route">{t.from} <span className="arr">→</span> {t.to}</p>
          <div className="map-pop__meta">
            {t.departureTime ? <span>📅 {fd(t.departureTime)}</span> : null}
            {t.distance ? <span>📏 {t.distance} km</span> : null}
            {t.price ? <span className="map-pop__price">💰 {t.price} {t.currency ?? 'PLN'}</span> : null}
          </div>
          {t.notes && <p className="map-pop__note">{t.notes.length > 90 ? t.notes.slice(0, 90) + '…' : t.notes}</p>}
          {dashed && <p className="map-pop__note">* trasa przybliżona (brak GPS)</p>}
        </div>
      </RouteLine>
      {showMarkers && (
        <>
          <Marker position={from} icon={endpoint}><Popup><div className="map-pop"><p className="map-pop__title">📍 {t.from}</p></div></Popup></Marker>
          <Marker position={to} icon={endpoint}><Popup><div className="map-pop"><p className="map-pop__title">🏁 {t.to}</p></div></Popup></Marker>
        </>
      )}
    </>
  )
}

function AccPopup({ a }: { a: AccPin }) {
  return (
    <div className="map-pop">
      {a.photos?.[0] && <img className="map-pop__img" src={imgUrl(a.photos[0])} alt={a.name} />}
      <p className="map-pop__title">🏨 {a.name}</p>
      {a.travelName && <p className="map-pop__sub">{a.travelName}</p>}
      <p className="map-pop__sub">{a.city}</p>
      {(a.provider ?? a.usługodawca) && <p className="map-pop__sub">🏢 {a.provider ?? a.usługodawca}</p>}
      {a.checkIn && <p className="map-pop__sub">📅 {fd(a.checkIn)} – {fd(a.checkOut)}</p>}
      <div className="map-pop__meta">
        {a.beds ? <span>🛏️ {a.beds}</span> : null}
        {a.wifi ? <span>📶 Wi-Fi</span> : null}
        {a.airConditioning ? <span>❄️ Klima</span> : null}
        {a.price ? <span className="map-pop__price">💰 {a.price} {a.currency ?? 'PLN'}</span> : null}
      </div>
    </div>
  )
}

// ─── Small UI atoms ─────────────────────────────────────────────────────────────

function Switch({ on, label, hint, onToggle }: { on: boolean; label: string; hint?: string; onToggle: () => void }) {
  return (
    <div className="map-switch" onClick={onToggle} role="button" tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle() } }}>
      <span>{label}{hint && <span style={{ display: 'block', fontSize: 10.5, color: 'var(--text-light)' }}>{hint}</span>}</span>
      <span className={`map-switch__track${on ? ' on' : ''}`}><span className="map-switch__thumb" /></span>
    </div>
  )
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
  const provider = useUIStore(s => s.mapProvider)
  const setProvider = useUIStore(s => s.setMapProvider)
  const tileProvider = getMapProvider(provider)
  const [visible, setVisible] = useState<Visible>(DEFAULT_VISIBLE)
  const [showMarkers, setShowMarkers] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', handler)
    return () => document.removeEventListener('fullscreenchange', handler)
  }, [])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else containerRef.current?.requestFullscreen()
  }

  const recenter = () => {
    const b = computeBounds(data)
    if (b && mapRef.current) { try { mapRef.current.fitBounds(b, { padding: [60, 60], maxZoom: 15 }) } catch {} }
  }

  const toggle = (k: LayerKey) => setVisible(v => ({ ...v, [k]: !v[k] }))
  const setAll = (val: boolean) => setVisible(Object.fromEntries(LAYERS.map(l => [l.key, val])) as Visible)

  const mapFlights = data.flights ?? data.flightArcs ?? []
  const mapOther = useMemo(() => data.otherTransports ?? [], [data.otherTransports])
  const byType = useMemo(() => {
    const m = new Map<string, Transport[]>()
    mapOther.forEach(t => { const arr = m.get(t.type) ?? []; arr.push(t); m.set(t.type, arr) })
    return (t: string) => m.get(t) ?? []
  }, [mapOther])

  // Sample photos max 2000
  const allPhotos = data.photoPins ?? []
  const step = allPhotos.length > 2000 ? Math.ceil(allPhotos.length / 2000) : 1
  const photos = allPhotos.filter((_, i) => i % step === 0)

  // Live stats over visible layers
  const stats = useMemo(() => {
    let routes = 0, km = 0, places = 0
    const addRoute = (dist?: number) => { routes++; km += dist ?? 0 }
    if (visible.flights) mapFlights.forEach(f => addRoute(f.distance))
    if (visible.carTrips) (data.carTrips ?? []).forEach(c => addRoute(c.distance))
    TRANSPORT_LAYERS.forEach(([key, type]) => { if (visible[key]) byType(type).forEach(t => addRoute(t.distance)) })
    if (visible.accommodations) places += data.accommodationPins?.length ?? 0
    if (visible.activities) places += data.activities?.length ?? 0
    if (visible.restaurants) places += data.restaurants?.length ?? 0
    if (visible.attractions) places += data.attractions?.length ?? 0
    return { routes, km, places, countries: data.visitedCountries?.length ?? 0 }
  }, [visible, mapFlights, data, byType])

  const mapH = height ?? '100%'
  const hasFilters = availableYears.length > 0 || availableTravels.length > 0

  return (
    <div ref={containerRef} style={{ position: 'relative', height: mapH, width: '100%', background: 'var(--bg-tertiary)' }}>

      {/* ── Filters (top-left) ─────────────────────────────── */}
      {hasFilters && (
        <div className="map-panel map-filter-bar" style={{ position: 'absolute', top: 12, left: 12, zIndex: 1000, display: 'flex', alignItems: 'center', gap: 7, padding: '7px 10px' }}>
          {availableYears.length > 0 && (
            <select className="map-select" value={yearFilter ?? ''} onChange={e => onYearFilter?.(e.target.value ? parseInt(e.target.value) : undefined)}>
              <option value="">Wszystkie lata</option>
              {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
          {availableTravels.length > 0 && (
            <select className="map-select" style={{ maxWidth: 170 }} value={travelIdFilter ?? ''} onChange={e => onTravelFilter?.(e.target.value || undefined)}>
              <option value="">Wszystkie podróże</option>
              {availableTravels.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          )}
          {(yearFilter || travelIdFilter) && (
            <button className="map-clear-btn" title="Wyczyść filtry" onClick={() => { onYearFilter?.(undefined); onTravelFilter?.(undefined) }}>✕</button>
          )}
        </div>
      )}

      {/* ── Toolbar (top-right) ────────────────────────────── */}
      <div className="map-toolbar" style={{ position: 'absolute', top: 12, right: 12, zIndex: 1001 }}>
        <button className={`map-icon-btn${settingsOpen ? ' active' : ''}`} title="Warstwy i podkład" onClick={() => setSettingsOpen(o => !o)}>🎛️</button>
        <button className={`map-icon-btn${!showMarkers ? ' active' : ''}`} title={showMarkers ? 'Tylko trasy (ukryj znaczniki)' : 'Pokaż znaczniki'} onClick={() => setShowMarkers(m => !m)}>{showMarkers ? '📍' : '🛤️'}</button>
        <button className="map-icon-btn" title="Wyśrodkuj" onClick={recenter}>🎯</button>
        <button className="map-icon-btn" title={isFullscreen ? 'Zamknij pełny ekran' : 'Pełny ekran'} onClick={toggleFullscreen}>{isFullscreen ? '✕' : '⛶'}</button>
      </div>

      {/* ── Settings panel ─────────────────────────────────── */}
      {settingsOpen && (
        <div className="map-panel map-settings" style={{ position: 'absolute', top: 12, right: 60, zIndex: 1001 }}>
          <div className="map-settings__group">
            <p className="map-settings__title">Podkład mapy</p>
            <select className="map-select" style={{ width: '100%' }} value={provider} onChange={e => setProvider(e.target.value as MapProviderKey)}>
              {(Object.keys(MAP_PROVIDERS) as MapProviderKey[]).map(k => (
                <option key={k} value={k}>{MAP_PROVIDERS[k].name}</option>
              ))}
            </select>
          </div>
          <div className="map-settings__group">
            <p className="map-settings__title">Widok</p>
            <Switch on={!showMarkers} label="Tylko trasy" hint="Ukryj wszystkie znaczniki" onToggle={() => setShowMarkers(m => !m)} />
          </div>
          <div className="map-settings__group">
            <p className="map-settings__title">Warstwy</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="map-legend__link" onClick={() => setAll(true)}>Zaznacz wszystko</button>
              <button className="map-legend__link" onClick={() => setAll(false)}>Odznacz wszystko</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Map ───────────────────────────────────────────── */}
      <MapContainer center={[30, 15]} zoom={2} style={{ height: '100%', width: '100%' }} attributionControl={false} worldCopyJump>
        <TileLayer key={provider} attribution={tileProvider.attribution} url={tileProvider.url} />
        <MapBridge data={data} onMap={m => { mapRef.current = m }} />

        {visible.flights && mapFlights.map(f => <FlightRoute key={f.id} f={f} showMarkers={showMarkers} />)}
        {visible.carTrips && data.carTrips?.map(c => <CarRoute key={c.id} c={c} showMarkers={showMarkers} />)}
        {TRANSPORT_LAYERS.map(([key, type]) =>
          visible[key] && byType(type).map(t => <TransportRoute key={t.id} t={t} showMarkers={showMarkers} />)
        )}

        {showMarkers && visible.accommodations && data.accommodationPins?.map((a, i) => {
          const pos = pc(a.coordinates); if (!pos) return null
          return <Marker key={i} position={pos} icon={IC.hotel}><Popup><AccPopup a={a} /></Popup></Marker>
        })}

        {showMarkers && visible.activities && data.activities?.map((a, i) => {
          const pos = pc(a.coordinates); if (!pos) return null
          return (
            <Marker key={i} position={pos} icon={IC.activity}>
              <Popup><div className="map-pop">
                <p className="map-pop__title">⭐ {a.name}</p>
                {a.location && <p className="map-pop__sub">{a.location}</p>}
                <div className="map-pop__meta">
                  {a.date ? <span>📅 {fd(a.date)}</span> : null}
                  {a.price ? <span className="map-pop__price">💰 {a.price} {a.currency ?? 'PLN'}</span> : null}
                </div>
              </div></Popup>
            </Marker>
          )
        })}

        {showMarkers && visible.restaurants && data.restaurants?.map((r, i) => {
          const pos = pc(r.coordinates); if (!pos) return null
          return (
            <Marker key={i} position={pos} icon={IC.restaurant}>
              <Popup><div className="map-pop">
                <p className="map-pop__title">🍽️ {r.name}</p>
                {r.location && <p className="map-pop__sub">{r.location}</p>}
                {r.date && <p className="map-pop__sub">📅 {fd(r.date)}</p>}
              </div></Popup>
            </Marker>
          )
        })}

        {showMarkers && visible.attractions && data.attractions?.map((a, i) => {
          const pos = pc(a.coordinates); if (!pos) return null
          return (
            <Marker key={i} position={pos} icon={IC.attraction}>
              <Popup><div className="map-pop">
                <p className="map-pop__title">🎟️ {a.name}</p>
                {a.location && <p className="map-pop__sub">{a.location}</p>}
                <div className="map-pop__meta">
                  {a.date ? <span>📅 {fd(a.date)}</span> : null}
                  {a.price ? <span className="map-pop__price">💰 {a.price} {a.currency ?? 'PLN'}</span> : null}
                </div>
              </div></Popup>
            </Marker>
          )
        })}

        {showMarkers && visible.photos && photos.map((p, i) => {
          const pos = pc(p.coordinates); if (!pos) return null
          return (
            <Marker key={p.id ?? i} position={pos} icon={IC.camera}>
              <Popup><div className="map-pop">
                {p.thumbnailPath && <img className="map-pop__img" src={imgUrl(p.thumbnailPath)} alt="" />}
                <p className="map-pop__title">📷 {p.title || p.location || 'Zdjęcie'}</p>
                {p.date && <p className="map-pop__sub">📅 {fd(p.date)}</p>}
              </div></Popup>
            </Marker>
          )
        })}

        {showMarkers && visible.souvenirs && data.souvenirs?.map((s, i) => {
          const pos = pc(s.coordinates); if (!pos) return null
          return (
            <Marker key={s.id ?? i} position={pos} icon={IC.souvenir}>
              <Popup><div className="map-pop">
                {s.thumbnailPath && <img className="map-pop__img" src={imgUrl(s.thumbnailPath)} alt={s.name} />}
                <p className="map-pop__title">🎁 {s.name}</p>
                {s.location && <p className="map-pop__sub">{s.location}</p>}
                {s.shop && <p className="map-pop__sub">🏪 {s.shop}</p>}
                <div className="map-pop__meta">
                  {s.date ? <span>📅 {fd(s.date)}</span> : null}
                  {s.price ? <span className="map-pop__price">💰 {s.price} {s.currency ?? 'PLN'}</span> : null}
                </div>
              </div></Popup>
            </Marker>
          )
        })}
      </MapContainer>

      {/* ── Stats pill (top-center) ────────────────────────── */}
      {(stats.routes > 0 || stats.places > 0) && (
        <div className="map-panel map-stats" style={{ position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 999 }}>
          {stats.routes > 0 && <span className="map-stats__item">🧭 <span className="map-stats__num">{stats.routes}</span> tras</span>}
          {stats.km > 0 && <span className="map-stats__item">📏 <span className="map-stats__num">{fkm(stats.km)}</span></span>}
          {stats.places > 0 && <span className="map-stats__item">📍 <span className="map-stats__num">{stats.places}</span> miejsc</span>}
          {stats.countries > 0 && <span className="map-stats__item">🌍 <span className="map-stats__num">{stats.countries}</span></span>}
        </div>
      )}

      {/* ── Layer legend (bottom-center) ───────────────────── */}
      <div className="map-panel map-legend" style={{ position: 'absolute', bottom: 22, left: '50%', transform: 'translateX(-50%)', zIndex: 1000 }}>
        <div className="map-legend__head">
          {GROUPS.map((g, gi) => {
            const layersToShow = g.keys
              .map(k => ({ k, layer: LAYERS.find(l => l.key === k)!, n: cnt(k, data, byType) }))
              .filter(({ n }) => n > 0)
            if (layersToShow.length === 0) return null
            return (
              <div key={g.label} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span className="map-legend__group-label">{g.label}</span>
                {layersToShow.map(({ k, layer, n }) => {
                  const on = visible[k]
                  return (
                    <button key={k} className={`map-chip${on ? ' on' : ''}`} onClick={() => toggle(k)}>
                      <span>{layer.em}</span>
                      <span className="map-chip__label">{layer.label}</span>
                      <span className="map-chip__count">{n}</span>
                    </button>
                  )
                })}
                {gi < GROUPS.length - 1 && <span className="map-legend__sep" />}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
