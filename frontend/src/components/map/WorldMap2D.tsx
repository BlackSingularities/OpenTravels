import { useState, useEffect, useRef, useMemo, type ReactNode } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet-rotate'
import { useUIStore } from '../../stores/uiStore'
import { getMapProvider, MAP_PROVIDERS, type MapProviderKey } from '../../config/mapProviders'
import { imgUrl } from '../../utils/imageUrl'
import { TRANSPORT_CONFIG } from '../../config/constants'
import AppIcon, { type AppIconName } from '../icons/AppIcon'
import MarkerSpiderfy from './MarkerSpiderfy'
import ClusterLayer, { type PointMarker } from './ClusterLayer'
import MapDock, { type DockGroup } from './MapDock'
import { parseCoords as pc, greatCircle, pinIcon, chipIcon, photoIcon, endpointIcon } from './mapVisuals'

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
  hasGPS?: boolean; gpsCoordinates?: [number, number][]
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

// Sourced from the shared TRANSPORT_CONFIG so every view (this map, transport
// detail popups, the travel overview mini-map) agrees on one color per type.
const TC: Record<string, string> = Object.fromEntries(
  Object.entries(TRANSPORT_CONFIG).map(([type, cfg]) => [type, cfg.color])
)
// Product-owned SVG glyphs shared with the rest of the application.
const TFA: Record<string, AppIconName> = {
  flight: 'plane', car: 'car', train: 'train', bus: 'bus', ferry: 'ferry',
  taxi: 'taxi', metro: 'metro', tram: 'tram', walk: 'walk', bicycle: 'bicycle',
  scooter: 'scooter', cable_car: 'cable-car', 'tuk-tuk': 'tuk-tuk', mixed: 'mixed',
  motorcycle: 'motorcycle', helicopter: 'helicopter', other: 'compass',
}
const TYPE_LABEL: Record<string, string> = {
  flight: 'Lot', car: 'Auto', train: 'Pociąg', bus: 'Autobus', ferry: 'Prom',
  taxi: 'Taxi', metro: 'Metro', tram: 'Tramwaj', walk: 'Spacer', other: 'Inne',
}

const PLACE_TONES = {
  hotel: '#ff6b3d',
  activity: '#16a66a',
  restaurant: '#f59e0b',
  attraction: '#176bff',
  photo: '#8b5cf6',
  souvenir: '#e84f82',
}

const IC = {
  flightDep: pinIcon('plane', TC.flight, 34),
  flightArr: pinIcon('plane', '#20b8b1', 34),
  hotel: pinIcon('hotel', PLACE_TONES.hotel, 34),
  activity: pinIcon('attraction', PLACE_TONES.activity, 32),
  restaurant: chipIcon('food', PLACE_TONES.restaurant, 28),
  attraction: pinIcon('ticket', PLACE_TONES.attraction, 32),
  souvenir: chipIcon('gift', PLACE_TONES.souvenir, 28),
}
const ENDPOINT_ICONS: Record<string, L.DivIcon> = Object.fromEntries(
  Object.entries(TC).map(([k, c]) => [k, endpointIcon(c)])
)

// ─── Helpers ──────────────────────────────────────────────────────────────────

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
// A route "has a real track" when it carries an actual GPS/CSV path, not just
// a from→to straight line. Shared by rendering, stats, and legend counts so
// the GPS-only toggle stays consistent everywhere it shows a number.
function hasTrack(hasGPS: boolean | undefined, coords: [number, number][] | undefined): boolean {
  return !!hasGPS && (coords?.length ?? 0) > 1
}

// ─── Layer config ─────────────────────────────────────────────────────────────

const LAYERS = [
  { key: 'flights',        label: 'Loty',        icon: 'plane',      group: 'transport', tone: TC.flight },
  { key: 'carTrips',       label: 'Auta',        icon: 'car',        group: 'transport', tone: TC.car },
  { key: 'trains',         label: 'Pociągi',     icon: 'train',      group: 'transport', tone: TC.train },
  { key: 'buses',          label: 'Autobusy',    icon: 'bus',        group: 'transport', tone: TC.bus },
  { key: 'ferries',        label: 'Promy',       icon: 'ferry',      group: 'transport', tone: TC.ferry },
  { key: 'metros',         label: 'Metro',       icon: 'metro',      group: 'transport', tone: TC.metro },
  { key: 'trams',          label: 'Tramwaje',    icon: 'tram',       group: 'transport', tone: TC.tram },
  { key: 'taxis',          label: 'Taxi',        icon: 'taxi',       group: 'transport', tone: TC.taxi },
  { key: 'walks',          label: 'Spacery',     icon: 'walk',       group: 'transport', tone: TC.walk },
  { key: 'others',         label: 'Inne',        icon: 'compass',    group: 'transport', tone: TC.other },
  { key: 'accommodations', label: 'Hotele',      icon: 'hotel',      group: 'places',    tone: PLACE_TONES.hotel },
  { key: 'activities',     label: 'Aktywności',  icon: 'attraction', group: 'places',    tone: PLACE_TONES.activity },
  { key: 'restaurants',    label: 'Restauracje', icon: 'food',       group: 'places',    tone: PLACE_TONES.restaurant },
  { key: 'attractions',    label: 'Atrakcje',    icon: 'ticket',     group: 'places',    tone: PLACE_TONES.attraction },
  { key: 'photos',         label: 'Zdjęcia',     icon: 'camera',     group: 'media',     tone: PLACE_TONES.photo },
  { key: 'souvenirs',      label: 'Zakupy',      icon: 'gift',       group: 'media',     tone: PLACE_TONES.souvenir },
] as const
type LayerKey = typeof LAYERS[number]['key']
type Visible = Record<LayerKey, boolean>
const DEFAULT_VISIBLE: Visible = Object.fromEntries(LAYERS.map(l => [l.key, true])) as Visible

// Layer key → transport `type` (drives both rendering and stats)
const TRANSPORT_LAYERS: [LayerKey, string][] = [
  ['trains', 'train'], ['buses', 'bus'], ['ferries', 'ferry'], ['taxis', 'taxi'],
  ['metros', 'metro'], ['trams', 'tram'], ['walks', 'walk'], ['others', 'other'],
]

function cnt(key: LayerKey, d: MapData, byType: (t: string) => Transport[], gpsOnly: boolean): number {
  const only = <T,>(items: T[], test: (i: T) => boolean) => gpsOnly ? items.filter(test) : items
  const tr = (t: string) => only(byType(t), x => hasTrack(x.hasGPS, x.gpsCoordinates)).length
  switch (key) {
    case 'flights':        return only(d.flights ?? d.flightArcs ?? [], f => hasTrack(f.hasGPS, f.gpsCoordinates)).length
    case 'carTrips':       return only(d.carTrips ?? [], c => hasTrack(c.hasGPS, c.gpsCoordinates)).length
    case 'trains':         return tr('train')
    case 'buses':          return tr('bus')
    case 'ferries':        return tr('ferry')
    case 'taxis':          return tr('taxi')
    case 'metros':         return tr('metro')
    case 'trams':          return tr('tram')
    case 'walks':          return tr('walk')
    case 'others':         return tr('other')
    case 'accommodations': return d.accommodationPins?.length ?? 0
    case 'activities':     return d.activities?.length ?? 0
    case 'restaurants':    return d.restaurants?.length ?? 0
    case 'attractions':    return d.attractions?.length ?? 0
    case 'photos':         return d.photoPins?.length ?? 0
    case 'souvenirs':      return d.souvenirs?.length ?? 0
    default:               return 0
  }
}

const GROUPS: { label: string; keys: LayerKey[] }[] = [
  { label: 'Transport', keys: ['flights', 'carTrips', 'trains', 'buses', 'ferries', 'metros', 'trams', 'taxis', 'walks', 'others'] },
  { label: 'Miejsca',   keys: ['accommodations', 'activities', 'restaurants', 'attractions'] },
  { label: 'Zapisy',    keys: ['photos', 'souvenirs'] },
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

function MapBridge({ data, focusBounds, onMap }: { data: MapData; focusBounds?: [[number, number], [number, number]]; onMap: (m: L.Map) => void }) {
  const map = useMap()
  useEffect(() => { onMap(map) }, [map, onMap])
  useEffect(() => {
    const b = focusBounds ? L.latLngBounds(focusBounds) : computeBounds(data)
    if (b) {
      const t = setTimeout(() => { try { map.fitBounds(b, { padding: [60, 60], maxZoom: 15 }) } catch {} }, 400)
      return () => clearTimeout(t)
    }
  }, [map, data, focusBounds])
  return null
}

// ─── Route rendering ────────────────────────────────────────────────────────────

interface RouteLineProps {
  positions: [number, number][]
  color: string
  /** No recorded track — drawn as an approximation. */
  approx: boolean
  children: ReactNode
}

/**
 * One route, drawn in three passes: a wide translucent glow in the route's own
 * colour, a white casing that lifts the line off the basemap, and the line
 * itself. Recorded tracks are solid and heavier; approximated point-to-point
 * routes are a lighter animated dash, so "this is where I actually went" and
 * "this is roughly the connection" never read the same.
 */
function RouteLine({ positions, color, approx, children }: RouteLineProps) {
  const [hover, setHover] = useState(false)
  const base = approx ? 2.2 : 3.4
  const weight = hover ? base + 1.6 : base
  const on = {
    mouseover: () => setHover(true),
    mouseout: () => setHover(false),
  }
  return (
    <>
      <Polyline positions={positions} color={color} weight={weight + (approx ? 5 : 8)}
        opacity={hover ? 0.22 : 0.1} interactive={false} lineCap="round" lineJoin="round"
        className="route-glow" />
      {!approx && (
        <Polyline positions={positions} color="#ffffff" weight={weight + 3} opacity={0.75}
          interactive={false} lineCap="round" lineJoin="round" />
      )}
      <Polyline
        positions={positions}
        color={color}
        weight={weight}
        opacity={approx ? 0.85 : 0.95}
        dashArray={approx ? '1,9' : undefined}
        lineCap="round"
        lineJoin="round"
        className={approx ? 'route-line route-line--approx' : 'route-line route-line--track'}
        eventHandlers={on}
      >
        <Popup>{children}</Popup>
      </Polyline>
    </>
  )
}

function FlightRoute({ f, showMarkers, gpsOnly }: { f: Flight; showMarkers: boolean; gpsOnly: boolean }) {
  const from = pc(f.from.coordinates); const to = pc(f.to.coordinates)
  if (!from || !to) return null
  const track = hasTrack(f.hasGPS, f.gpsCoordinates)
  if (gpsOnly && !track) return null
  // Without a recorded track a flight is drawn on its great circle — the path
  // the aircraft actually follows — not as a straight line across Mercator.
  const pts: [number, number][] = track ? f.gpsCoordinates : greatCircle(from, to)
  return (
    <>
      <RouteLine positions={pts} color={TC.flight} approx={!track}>
        <div className="map-pop">
          <p className="map-pop__title">
            <AppIcon name="plane" /> {f.airline} {f.flightNumber}
            <span className="map-pop__tag" style={{ background: TC.flight }}>Lot</span>
          </p>
          <p className="map-pop__route">{f.from.city} <span className="arr">→</span> {f.to.city}</p>
          {f.departureTime && <p className="map-pop__sub"><AppIcon name="calendar" /> {fd(f.departureTime)}</p>}
          <div className="map-pop__meta">
            {f.distance ? <span><AppIcon name="distance" /> {f.distance} km</span> : null}
            {f.duration ? <span><AppIcon name="clock" /> {fmin(f.duration)}</span> : null}
            {f.aircraft ? <span><AppIcon name="plane" /> {f.aircraft}</span> : null}
          </div>
          {!track && <p className="map-pop__note">* trasa przybliżona (ortodroma, brak śladu GPS)</p>}
        </div>
      </RouteLine>
      {showMarkers && (
        <>
          <Marker position={from} icon={IC.flightDep}>
            <Popup><div className="map-pop"><p className="map-pop__title"><AppIcon name="plane" /> {f.from.city}</p><p className="map-pop__sub">{f.from.airport}{f.departureTime ? ` · ${fd(f.departureTime)}` : ''}</p></div></Popup>
          </Marker>
          <Marker position={to} icon={IC.flightArr}>
            <Popup><div className="map-pop"><p className="map-pop__title"><AppIcon name="plane" /> {f.to.city}</p><p className="map-pop__sub">{f.to.airport}</p></div></Popup>
          </Marker>
        </>
      )}
    </>
  )
}

function CarRoute({ c, showMarkers, gpsOnly }: { c: CarTrip; showMarkers: boolean; gpsOnly: boolean }) {
  const from = pc(c.fromCoordinates); const to = pc(c.toCoordinates)
  if (!from || !to) return null
  const track = hasTrack(c.hasGPS, c.gpsCoordinates)
  if (gpsOnly && !track) return null
  const pts: [number, number][] = track ? c.gpsCoordinates! : [from, to]
  return (
    <>
      <RouteLine positions={pts} color={TC.car} approx={!track}>
        <div className="map-pop">
          <p className="map-pop__title">
            <AppIcon name="car" /> Przejazd
            <span className="map-pop__tag" style={{ background: TC.car }}>Auto</span>
          </p>
          <p className="map-pop__route">{c.from} <span className="arr">→</span> {c.to}</p>
          {c.vehicle && <p className="map-pop__sub"><AppIcon name="car" /> {c.vehicle}</p>}
          <div className="map-pop__meta">
            {c.date ? <span><AppIcon name="calendar" /> {fd(c.date)}</span> : null}
            {c.distance ? <span><AppIcon name="distance" /> {c.distance} km</span> : null}
            {c.duration ? <span><AppIcon name="clock" /> {fmin(c.duration)}</span> : null}
          </div>
          {!track && <p className="map-pop__note">* trasa przybliżona (brak GPS)</p>}
        </div>
      </RouteLine>
      {showMarkers && (
        <>
          <Marker position={from} icon={ENDPOINT_ICONS.car}><Popup><div className="map-pop"><p className="map-pop__title"><AppIcon name="pin" /> {c.from}</p></div></Popup></Marker>
          <Marker position={to} icon={ENDPOINT_ICONS.car}><Popup><div className="map-pop"><p className="map-pop__title"><AppIcon name="pin" /> {c.to}</p></div></Popup></Marker>
        </>
      )}
    </>
  )
}

function TransportRoute({ t, showMarkers, gpsOnly }: { t: Transport; showMarkers: boolean; gpsOnly: boolean }) {
  const from = pc(t.fromCoordinates); const to = pc(t.toCoordinates)
  if (!from || !to) return null
  const track = hasTrack(t.hasGPS, t.gpsCoordinates)
  if (gpsOnly && !track) return null
  const pts: [number, number][] = track ? t.gpsCoordinates : [from, to]
  const color = TC[t.type] ?? '#64748b'
  const iconName = TFA[t.type] ?? 'compass'
  const endpoint = ENDPOINT_ICONS[t.type] ?? ENDPOINT_ICONS.other
  return (
    <>
      <RouteLine positions={pts} color={color} approx={!track}>
        <div className="map-pop">
          <p className="map-pop__title">
            <AppIcon name={iconName} /> {TYPE_LABEL[t.type] ?? 'Transport'}
            <span className="map-pop__tag" style={{ background: color }}>{TYPE_LABEL[t.type] ?? t.type}</span>
          </p>
          <p className="map-pop__route">{t.from} <span className="arr">→</span> {t.to}</p>
          <div className="map-pop__meta">
            {t.departureTime ? <span><AppIcon name="calendar" /> {fd(t.departureTime)}</span> : null}
            {t.distance ? <span><AppIcon name="distance" /> {t.distance} km</span> : null}
            {t.price ? <span className="map-pop__price"><AppIcon name="wallet" /> {t.price} {t.currency ?? 'PLN'}</span> : null}
          </div>
          {t.notes && <p className="map-pop__note">{t.notes.length > 90 ? t.notes.slice(0, 90) + '…' : t.notes}</p>}
          {!track && <p className="map-pop__note">* trasa przybliżona (brak GPS)</p>}
        </div>
      </RouteLine>
      {showMarkers && (
        <>
          <Marker position={from} icon={endpoint}><Popup><div className="map-pop"><p className="map-pop__title"><AppIcon name="pin" /> {t.from}</p></div></Popup></Marker>
          <Marker position={to} icon={endpoint}><Popup><div className="map-pop"><p className="map-pop__title"><AppIcon name="pin" /> {t.to}</p></div></Popup></Marker>
        </>
      )}
    </>
  )
}

function AccPopup({ a }: { a: AccPin }) {
  return (
    <div className="map-pop">
      {a.photos?.[0] && <img className="map-pop__img" src={imgUrl(a.photos[0])} alt={a.name} />}
      <p className="map-pop__title"><AppIcon name="hotel" /> {a.name}</p>
      {a.travelName && <p className="map-pop__sub">{a.travelName}</p>}
      <p className="map-pop__sub">{a.city}</p>
      {(a.provider ?? a.usługodawca) && <p className="map-pop__sub"><AppIcon name="city" /> {a.provider ?? a.usługodawca}</p>}
      {a.checkIn && <p className="map-pop__sub"><AppIcon name="calendar" /> {fd(a.checkIn)} – {fd(a.checkOut)}</p>}
      <div className="map-pop__meta">
        {a.beds ? <span><AppIcon name="bed" /> {a.beds}</span> : null}
        {a.wifi ? <span><AppIcon name="wifi" /> Wi-Fi</span> : null}
        {a.airConditioning ? <span><AppIcon name="settings" /> Klima</span> : null}
        {a.price ? <span className="map-pop__price"><AppIcon name="wallet" /> {a.price} {a.currency ?? 'PLN'}</span> : null}
      </div>
    </div>
  )
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface Props {
  data?: MapData
  height?: string
  focusBounds?: [[number, number], [number, number]]
  availableYears?: number[]
  availableTravels?: { id: string; name: string; startDate?: string }[]
  yearFilter?: number
  travelIdFilter?: string
  onYearFilter?: (y: number | undefined) => void
  onTravelFilter?: (id: string | undefined) => void
}

// ─── Main export ──────────────────────────────────────────────────────────────

/** Compass: drag around it to turn the map, click to face north again. The needle
 *  always points to geographic north. */
function MapCompass({ map }: { map: L.Map | null }) {
  const [bearing, setBearing] = useState(0)
  const drag = useRef<{ cx: number; cy: number; start: number; from: number; moved: boolean } | null>(null)

  useEffect(() => {
    if (!map) return
    const sync = () => setBearing(map.getBearing())
    map.on('rotate', sync)
    return () => { map.off('rotate', sync) }
  }, [map])

  const angleAt = (e: React.PointerEvent, cx: number, cy: number) => Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI

  return (
    <button
      type="button"
      className="map-icon-btn map-compass"
      title="Przeciągnij, aby obrócić mapę · kliknij, aby ustawić północ"
      onPointerDown={e => {
        const r = e.currentTarget.getBoundingClientRect()
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { cx, cy, start: angleAt(e, cx, cy), from: map?.getBearing() ?? 0, moved: false }
      }}
      onPointerMove={e => {
        const d = drag.current
        if (!d || !map) return
        const delta = angleAt(e, d.cx, d.cy) - d.start
        if (Math.abs(delta) > 2) d.moved = true
        if (d.moved) map.setBearing(d.from + delta)
      }}
      onPointerUp={() => {
        const d = drag.current
        drag.current = null
        if (d && !d.moved) map?.setBearing(0)
      }}
    >
      <svg viewBox="0 0 24 24" style={{ transform: `rotate(${-bearing}deg)` }} aria-hidden="true">
        <path d="M12 3 15 12H9z" fill="var(--danger, #c0392b)" />
        <path d="M12 21 9 12h6z" fill="currentColor" opacity="0.45" />
      </svg>
    </button>
  )
}

export default function WorldMap2D({
  data = {},
  height,
  focusBounds,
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
  const [gpsOnly, setGpsOnly] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const [map, setMap] = useState<L.Map | null>(null)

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
    const b = focusBounds ? L.latLngBounds(focusBounds) : computeBounds(data)
    if (b && mapRef.current) { try { mapRef.current.fitBounds(b, { padding: [60, 60], maxZoom: 15 }) } catch {} }
  }

  const toggle = (k: string) => setVisible(v => ({ ...v, [k]: !v[k as LayerKey] }))
  const setGroup = (keys: string[], on: boolean) =>
    setVisible(v => ({ ...v, ...Object.fromEntries(keys.map(k => [k, on])) }))
  const only = (key: string) =>
    setVisible(Object.fromEntries(LAYERS.map(l => [l.key, l.key === key])) as Visible)
  const zoomBy = (delta: number) => mapRef.current?.setZoom(mapRef.current.getZoom() + delta)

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
  const photos = useMemo(() => allPhotos.filter((_, i) => i % step === 0), [allPhotos, step])

  // Every pin on the map, as one clustered layer — so a dense city collapses
  // into a single badge instead of a pile of overlapping markers.
  const points = useMemo<PointMarker[]>(() => {
    if (!showMarkers) return []
    const out: PointMarker[] = []
    const push = (
      list: unknown[] | undefined,
      key: LayerKey,
      tone: string,
      toPos: (x: any) => [number, number] | null,
      icon: (x: any) => L.DivIcon,
      popup: (x: any) => ReactNode,
      priority = 0,
    ) => {
      if (!visible[key] || !list) return
      list.forEach((raw, i) => {
        const pos = toPos(raw)
        if (!pos) return
        out.push({ id: `${key}:${(raw as any)?.id ?? i}`, pos, tone, icon: icon(raw), popup: popup(raw), priority })
      })
    }

    push(data.accommodationPins, 'accommodations', PLACE_TONES.hotel,
      (a: AccPin) => pc(a.coordinates), () => IC.hotel, (a: AccPin) => <AccPopup a={a} />, 40)

    push(data.activities, 'activities', PLACE_TONES.activity,
      (a: PlacePin) => pc(a.coordinates), () => IC.activity,
      (a: PlacePin) => (
        <div className="map-pop">
          <p className="map-pop__title"><AppIcon name="attraction" /> {a.name}</p>
          {a.location && <p className="map-pop__sub">{a.location}</p>}
          <div className="map-pop__meta">
            {a.date ? <span><AppIcon name="calendar" /> {fd(a.date)}</span> : null}
            {a.price ? <span className="map-pop__price"><AppIcon name="wallet" /> {a.price} {a.currency ?? 'PLN'}</span> : null}
          </div>
        </div>
      ), 30)

    push(data.attractions, 'attractions', PLACE_TONES.attraction,
      (a: PlacePin) => pc(a.coordinates), () => IC.attraction,
      (a: PlacePin) => (
        <div className="map-pop">
          <p className="map-pop__title"><AppIcon name="ticket" /> {a.name}</p>
          {a.location && <p className="map-pop__sub">{a.location}</p>}
          <div className="map-pop__meta">
            {a.date ? <span><AppIcon name="calendar" /> {fd(a.date)}</span> : null}
            {a.price ? <span className="map-pop__price"><AppIcon name="wallet" /> {a.price} {a.currency ?? 'PLN'}</span> : null}
          </div>
        </div>
      ), 30)

    push(data.restaurants, 'restaurants', PLACE_TONES.restaurant,
      (r: PlacePin) => pc(r.coordinates), () => IC.restaurant,
      (r: PlacePin) => (
        <div className="map-pop">
          <p className="map-pop__title"><AppIcon name="food" /> {r.name}</p>
          {r.location && <p className="map-pop__sub">{r.location}</p>}
          {r.date && <p className="map-pop__sub"><AppIcon name="calendar" /> {fd(r.date)}</p>}
        </div>
      ), 20)

    push(photos, 'photos', PLACE_TONES.photo,
      (p: PhotoPin) => pc(p.coordinates),
      (p: PhotoPin) => photoIcon(p.thumbnailPath ? imgUrl(p.thumbnailPath) : undefined, PLACE_TONES.photo),
      (p: PhotoPin) => (
        <div className="map-pop">
          {p.thumbnailPath && <img className="map-pop__img" src={imgUrl(p.thumbnailPath)} alt="" />}
          <p className="map-pop__title"><AppIcon name="camera" /> {p.title || p.location || 'Zdjęcie'}</p>
          {p.date && <p className="map-pop__sub"><AppIcon name="calendar" /> {fd(p.date)}</p>}
        </div>
      ), 10)

    push(data.souvenirs, 'souvenirs', PLACE_TONES.souvenir,
      (s: SouvenirPin) => pc(s.coordinates), () => IC.souvenir,
      (s: SouvenirPin) => (
        <div className="map-pop">
          {s.thumbnailPath && <img className="map-pop__img" src={imgUrl(s.thumbnailPath)} alt={s.name} />}
          <p className="map-pop__title"><AppIcon name="gift" /> {s.name}</p>
          {s.location && <p className="map-pop__sub">{s.location}</p>}
          {s.shop && <p className="map-pop__sub"><AppIcon name="store" /> {s.shop}</p>}
          <div className="map-pop__meta">
            {s.date ? <span><AppIcon name="calendar" /> {fd(s.date)}</span> : null}
            {s.price ? <span className="map-pop__price"><AppIcon name="wallet" /> {s.price} {s.currency ?? 'PLN'}</span> : null}
          </div>
        </div>
      ), 20)

    return out
  }, [data, photos, visible, showMarkers])

  // Live stats over visible layers (respects the GPS-only toggle, same as the routes actually drawn)
  const stats = useMemo(() => {
    let routes = 0, km = 0, places = 0
    const addRoute = (dist?: number) => { routes++; km += dist ?? 0 }
    const eligible = <T,>(items: T[], test: (i: T) => boolean) => gpsOnly ? items.filter(test) : items
    if (visible.flights) eligible(mapFlights, f => hasTrack(f.hasGPS, f.gpsCoordinates)).forEach(f => addRoute(f.distance))
    if (visible.carTrips) eligible(data.carTrips ?? [], c => hasTrack(c.hasGPS, c.gpsCoordinates)).forEach(c => addRoute(c.distance))
    TRANSPORT_LAYERS.forEach(([key, type]) => {
      if (visible[key]) eligible(byType(type), t => hasTrack(t.hasGPS, t.gpsCoordinates)).forEach(t => addRoute(t.distance))
    })
    if (visible.accommodations) places += data.accommodationPins?.length ?? 0
    if (visible.activities) places += data.activities?.length ?? 0
    if (visible.restaurants) places += data.restaurants?.length ?? 0
    if (visible.attractions) places += data.attractions?.length ?? 0
    return { routes, km, places, countries: data.visitedCountries?.length ?? 0 }
  }, [visible, mapFlights, data, byType, gpsOnly])

  const dockGroups = useMemo<DockGroup[]>(
    () => GROUPS.map(g => ({
      label: g.label,
      layers: g.keys
        .map(k => {
          const layer = LAYERS.find(l => l.key === k)!
          return { key: k, label: layer.label, icon: layer.icon as AppIconName, tone: layer.tone, count: cnt(k, data, byType, gpsOnly), on: visible[k] }
        })
        .filter(l => l.count > 0),
    })).filter(g => g.layers.length > 0),
    [data, byType, gpsOnly, visible],
  )

  const mapH = height ?? '100%'
  const hasFilters = availableYears.length > 0 || availableTravels.length > 0

  return (
    <div ref={containerRef} className={hasFilters ? 'map2d-root map2d-with-filters' : 'map2d-root'} style={{ position: 'relative', height: mapH, width: '100%', background: 'var(--bg-tertiary)' }}>

      {/* ── Toolbar (top-right) ────────────────────────────── */}
      <div className="map-toolbar">
        <button className="map-icon-btn" title="Wyśrodkuj na zapisanych miejscach" onClick={recenter}>
          <AppIcon name="locate" />
        </button>
        <button className="map-icon-btn" title={isFullscreen ? 'Zamknij pełny ekran' : 'Pełny ekran'} onClick={toggleFullscreen}>
          <AppIcon name={isFullscreen ? 'minimize' : 'maximize'} />
        </button>
        <MapCompass map={map} />
        <div className="map-zoom">
          <button type="button" className="map-icon-btn" title="Przybliż" onClick={() => zoomBy(1)}><AppIcon name="plus" /></button>
          <button type="button" className="map-icon-btn" title="Oddal" onClick={() => zoomBy(-1)}><AppIcon name="minus" /></button>
        </div>
      </div>

      {/* ── Map ───────────────────────────────────────────── */}
      <MapContainer center={[30, 15]} zoom={2} style={{ height: '100%', width: '100%' }} attributionControl={false} zoomControl={false} worldCopyJump rotate rotateControl={false} touchRotate shiftKeyRotate>
        <TileLayer key={provider} attribution={tileProvider.attribution} url={tileProvider.url} />
        <MapBridge data={data} focusBounds={focusBounds} onMap={m => { mapRef.current = m; setMap(m) }} />

        {visible.flights && mapFlights.map(f => <FlightRoute key={f.id} f={f} showMarkers={showMarkers} gpsOnly={gpsOnly} />)}
        {visible.carTrips && data.carTrips?.map(c => <CarRoute key={c.id} c={c} showMarkers={showMarkers} gpsOnly={gpsOnly} />)}
        {TRANSPORT_LAYERS.map(([key, type]) =>
          visible[key] && byType(type).map(t => <TransportRoute key={t.id} t={t} showMarkers={showMarkers} gpsOnly={gpsOnly} />)
        )}

        <ClusterLayer points={points} />
        <MarkerSpiderfy />
      </MapContainer>

      {/* ── Stats pill (top-center) ────────────────────────── */}
      {(stats.routes > 0 || stats.places > 0) && (
        <div className="map-stats">
          {stats.routes > 0 && <span className="map-stats__item"><AppIcon name="route" /> <span className="map-stats__num">{stats.routes}</span> tras</span>}
          {stats.km > 0 && <span className="map-stats__item"><AppIcon name="distance" /> <span className="map-stats__num">{fkm(stats.km)}</span></span>}
          {stats.places > 0 && <span className="map-stats__item"><AppIcon name="pin" /> <span className="map-stats__num">{stats.places}</span> miejsc</span>}
          {stats.countries > 0 && <span className="map-stats__item"><AppIcon name="countries" /> <span className="map-stats__num">{stats.countries}</span></span>}
          {gpsOnly && <span className="map-stats__item map-stats__badge" title="Ukryto przybliżone trasy bez GPS/CSV">tylko ślady</span>}
        </div>
      )}

      {/* ── Dock: scope, view switches and layers ──────────── */}
      <MapDock
        years={availableYears.map(y => ({ value: String(y), label: String(y) }))}
        travels={availableTravels.map(t => ({
          value: t.id,
          label: t.name,
          hint: t.startDate ? t.startDate.slice(0, 10).split('-').reverse().join('.') : undefined,
        }))}
        year={yearFilter ? String(yearFilter) : undefined}
        travelId={travelIdFilter}
        onYear={v => onYearFilter?.(v ? Number(v) : undefined)}
        onTravel={v => onTravelFilter?.(v || undefined)}
        groups={dockGroups}
        onToggleLayer={toggle}
        onSetGroup={setGroup}
        onOnly={only}
        routesOnly={!showMarkers}
        onRoutesOnly={() => setShowMarkers(m => !m)}
        gpsOnly={gpsOnly}
        onGpsOnly={() => setGpsOnly(v => !v)}
        basemaps={(Object.keys(MAP_PROVIDERS) as MapProviderKey[]).map(k => ({ value: k, label: MAP_PROVIDERS[k].name }))}
        basemap={provider}
        onBasemap={v => setProvider(v as MapProviderKey)}
      />
    </div>
  )
}
