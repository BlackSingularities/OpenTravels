import { createContext, useContext, useState, useEffect, useRef, useMemo, type ReactNode } from 'react'
import { MapContainer, TileLayer, Polyline, useMap } from '../../lib/leaflet-react'
import L from 'leaflet'
import '../../lib/leafletRotate'
import { useUIStore } from '../../stores/uiStore'
import { getMapProvider, MAP_PROVIDERS, type MapProviderKey } from '../../config/mapProviders'
import { imgUrl } from '../../utils/imageUrl'
import { TRANSPORT_CONFIG } from '../../config/constants'
import AppIcon, { type AppIconName } from '../icons/AppIcon'
import MarkerSpiderfy from './MarkerSpiderfy'
import ClusterLayer, { type PointMarker } from './ClusterLayer'
import MapDock, { type DockGroup } from './MapDock'
import MapRecordCard, { type MapPick } from './MapRecordCard'
import { parseCoords as pc, greatCircle, pinIcon, chipIcon, photoIcon } from './mapVisuals'
import { locale, t } from '../../i18n'
import { MAIN } from '../../config/currency'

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
  id?: string; name: string; city: string; coordinates: [number, number] | string
  travelName?: string; checkIn?: string; checkOut?: string
  price?: number; currency?: string; beds?: number; wifi?: boolean
  airConditioning?: boolean; photos?: string[]; provider?: string; usługodawca?: string
}
interface PhotoPin {
  id?: string; coordinates: [number, number] | string
  thumbnailPath?: string; location?: string; title?: string; date?: string
}
interface PlacePin {
  id?: string; name?: string; coordinates: [number, number] | string; date?: string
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

const PLACE_TONES = {
  hotel: '#ff6b3d',
  activity: '#16a66a',
  restaurant: '#f59e0b',
  attraction: '#176bff',
  photo: '#8b5cf6',
  souvenir: '#e84f82',
}

const IC = {
  hotel: pinIcon('hotel', PLACE_TONES.hotel, 34),
  activity: pinIcon('attraction', PLACE_TONES.activity, 32),
  restaurant: chipIcon('food', PLACE_TONES.restaurant, 28),
  attraction: pinIcon('ticket', PLACE_TONES.attraction, 32),
  souvenir: chipIcon('gift', PLACE_TONES.souvenir, 28),
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fd(d?: string) {
  if (!d) return ''
  return d.slice(0, 10).split('-').reverse().join('-')
}
function fkm(km: number) {
  if (km >= 1000) return `${new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(km)} km`
  return `${Math.round(km).toLocaleString(locale)} km`
}
// A route "has a real track" when it carries an actual GPS/CSV path, not just
// a from→to straight line. Shared by rendering, stats, and legend counts so
// the GPS-only toggle stays consistent everywhere it shows a number.
function hasTrack(hasGPS: boolean | undefined, coords: [number, number][] | undefined): boolean {
  return !!hasGPS && (coords?.length ?? 0) > 1
}

// ─── Layer config ─────────────────────────────────────────────────────────────

const LAYERS = [
  { key: 'flights',        label: t('Loty'),        icon: 'plane',      group: 'transport', tone: TC.flight },
  { key: 'carTrips',       label: t('Auta'),        icon: 'car',        group: 'transport', tone: TC.car },
  { key: 'trains',         label: t('Pociągi'),     icon: 'train',      group: 'transport', tone: TC.train },
  { key: 'buses',          label: t('Autobusy'),    icon: 'bus',        group: 'transport', tone: TC.bus },
  { key: 'ferries',        label: t('Promy'),       icon: 'ferry',      group: 'transport', tone: TC.ferry },
  { key: 'metros',         label: t('Metro'),       icon: 'metro',      group: 'transport', tone: TC.metro },
  { key: 'trams',          label: t('Tramwaje'),    icon: 'tram',       group: 'transport', tone: TC.tram },
  { key: 'taxis',          label: t('Taxi'),        icon: 'taxi',       group: 'transport', tone: TC.taxi },
  { key: 'walks',          label: t('Spacery'),     icon: 'walk',       group: 'transport', tone: TC.walk },
  { key: 'others',         label: t('Inne'),        icon: 'compass',    group: 'transport', tone: TC.other },
  { key: 'accommodations', label: t('Hotele'),      icon: 'hotel',      group: 'places',    tone: PLACE_TONES.hotel },
  { key: 'activities',     label: t('Aktywności'),  icon: 'attraction', group: 'places',    tone: PLACE_TONES.activity },
  { key: 'restaurants',    label: t('Restauracje'), icon: 'food',       group: 'places',    tone: PLACE_TONES.restaurant },
  { key: 'attractions',    label: t('Atrakcje'),    icon: 'ticket',     group: 'places',    tone: PLACE_TONES.attraction },
  { key: 'photos',         label: t('Zdjęcia'),     icon: 'camera',     group: 'media',     tone: PLACE_TONES.photo },
  { key: 'souvenirs',      label: t('Zakupy'),      icon: 'gift',       group: 'media',     tone: PLACE_TONES.souvenir },
] as const
type LayerKey = typeof LAYERS[number]['key']
type Visible = Record<LayerKey, boolean>
const DEFAULT_VISIBLE: Visible = Object.fromEntries(LAYERS.map(l => [l.key, true])) as Visible

// Layer key → transport `type` (drives both rendering and stats)
const TRANSPORT_LAYERS: [LayerKey, string][] = [
  ['trains', 'train'], ['buses', 'bus'], ['ferries', 'ferry'], ['taxis', 'taxi'],
  ['metros', 'metro'], ['trams', 'tram'], ['walks', 'walk'], ['others', 'other'],
]

function cnt(key: LayerKey, d: MapData, byType: (entry: string) => Transport[], gpsOnly: boolean): number {
  const only = <T,>(items: T[], test: (i: T) => boolean) => gpsOnly ? items.filter(test) : items
  const tr = (entry: string) => only(byType(entry), x => hasTrack(x.hasGPS, x.gpsCoordinates)).length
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
  { label: t('Transport'), keys: ['flights', 'carTrips', 'trains', 'buses', 'ferries', 'metros', 'trams', 'taxis', 'walks', 'others'] },
  { label: t('Miejsca'),   keys: ['accommodations', 'activities', 'restaurants', 'attractions'] },
  { label: t('Zapisy'),    keys: ['photos', 'souvenirs'] },
]

// ─── Map instance bridge (for recenter) ─────────────────────────────────────────

function computeBounds(data: MapData): L.LatLngBounds | null {
  const pts: [number, number][] = []
  const add = (c: any) => { const p = pc(c); if (p) pts.push(p) }
  data.flights?.forEach(f => { add(f.from.coordinates); add(f.to.coordinates) })
  data.flightArcs?.forEach(f => { add(f.from.coordinates); add(f.to.coordinates) })
  data.carTrips?.forEach(c => { add(c.fromCoordinates); add(c.toCoordinates) })
  data.otherTransports?.forEach(transport => { add(transport.fromCoordinates); add(transport.toCoordinates) })
  data.accommodationPins?.forEach(a => add(a.coordinates))
  data.activities?.forEach(a => add(a.coordinates))
  data.attractions?.forEach(a => add(a.coordinates))
  return pts.length ? L.latLngBounds(pts) : null
}

/** A day of the trip, or one entry of it, to zoom to (`n` changes on every pick). */
export interface MapFocus { date: string; id?: string; n: number }

const day = (v?: string | null) => (v ? String(v).slice(0, 10) : '')

/** Everything on the map that belongs to the focused entry, or happens on the focused day. */
function focusPoints(data: MapData, focus: MapFocus): [number, number][] {
  const pts: [number, number][] = []
  const add = (c: any) => { const p = pc(c); if (p) pts.push(p) }
  const line = (gps?: [number, number][]) => gps?.forEach(add)
  const hit = (id: string | undefined, ...dates: (string | null | undefined)[]) =>
    focus.id ? id === focus.id : dates.some(d => day(d) === focus.date)
  for (const f of data.flights ?? data.flightArcs ?? []) {
    if (hit(f.id, f.departureTime, f.arrivalTime)) { add(f.from.coordinates); add(f.to.coordinates); line(f.gpsCoordinates) }
  }
  for (const c of data.carTrips ?? []) if (hit(c.id, c.date)) { add(c.fromCoordinates); add(c.toCoordinates); line(c.gpsCoordinates) }
  for (const r of data.otherTransports ?? []) if (hit(r.id, r.departureTime)) { add(r.fromCoordinates); add(r.toCoordinates); line(r.gpsCoordinates) }
  for (const p of [...(data.activities ?? []), ...(data.restaurants ?? []), ...(data.attractions ?? [])]) if (hit(p.id, p.date)) add(p.coordinates)
  for (const s of data.souvenirs ?? []) if (hit(s.id, s.date)) add(s.coordinates)
  if (!focus.id) {
    for (const p of data.photoPins ?? []) if (day(p.date) === focus.date) add(p.coordinates)
    // the stay of that night, and the one left that morning
    for (const a of data.accommodationPins ?? []) {
      const ci = day(a.checkIn), co = day(a.checkOut)
      if (ci && co && ci <= focus.date && focus.date <= co) add(a.coordinates)
    }
  } else {
    for (const a of data.accommodationPins ?? []) if (a.id === focus.id) add(a.coordinates)
  }
  return pts
}

function MapBridge({ data, focusBounds, onMap }: { data: MapData; focusBounds?: [[number, number], [number, number]]; onMap: (m: L.Map) => void }) {
  const map = useMap()
  useEffect(() => { onMap(map) }, [map, onMap])
  useEffect(() => {
    const b = focusBounds ? L.latLngBounds(focusBounds) : computeBounds(data)
    if (b) {
      const timer = setTimeout(() => { try { map.fitBounds(b, { padding: [60, 60], maxZoom: 15 }) } catch {} }, 400)
      return () => clearTimeout(timer)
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
  onPick?: (at: [number, number]) => void
}

/**
 * One route, drawn in three passes: a wide translucent glow in the route's own
 * colour, a white casing that lifts the line off the basemap, and the line
 * itself. Recorded tracks are solid and heavier; approximated point-to-point
 * routes are a lighter animated dash, so "this is where I actually went" and
 * "this is roughly the connection" never read the same.
 */
function RouteLine({ positions, color, approx, onPick }: RouteLineProps) {
  const [hover, setHover] = useState(false)
  const base = approx ? 2.2 : 3.4
  const weight = hover ? base + 1.6 : base
  const on = {
    mouseover: () => setHover(true),
    mouseout: () => setHover(false),
    click: (e: L.LeafletMouseEvent) => { L.DomEvent.stopPropagation(e); onPick?.([e.latlng.lat, e.latlng.lng]) },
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
      />
    </>
  )
}

/** A route is only its line: no pins at its ends. A click shows its tile. */
function FlightRoute({ f, gpsOnly }: { f: Flight; gpsOnly: boolean }) {
  const pick = useContext(PickCtx)
  const from = pc(f.from.coordinates); const to = pc(f.to.coordinates)
  if (!from || !to) return null
  const track = hasTrack(f.hasGPS, f.gpsCoordinates)
  if (gpsOnly && !track) return null
  // Without a recorded track a flight is drawn on its great circle — the path
  // the aircraft actually follows — not as a straight line across Mercator.
  const pts: [number, number][] = track ? f.gpsCoordinates : greatCircle(from, to)
  return <RouteLine positions={pts} color={TC.flight} approx={!track} onPick={at => pick({ kind: 'transport', id: String(f.id) }, at)} />
}

function CarRoute({ c, gpsOnly }: { c: CarTrip; gpsOnly: boolean }) {
  const pick = useContext(PickCtx)
  const from = pc(c.fromCoordinates); const to = pc(c.toCoordinates)
  if (!from || !to) return null
  const track = hasTrack(c.hasGPS, c.gpsCoordinates)
  if (gpsOnly && !track) return null
  const pts: [number, number][] = track ? c.gpsCoordinates! : [from, to]
  return <RouteLine positions={pts} color={TC.car} approx={!track} onPick={at => pick({ kind: 'transport', id: String(c.id) }, at)} />
}

function TransportRoute({ t: transport, gpsOnly }: { t: Transport; gpsOnly: boolean }) {
  const pick = useContext(PickCtx)
  const from = pc(transport.fromCoordinates); const to = pc(transport.toCoordinates)
  if (!from || !to) return null
  const track = hasTrack(transport.hasGPS, transport.gpsCoordinates)
  if (gpsOnly && !track) return null
  const pts: [number, number][] = track ? transport.gpsCoordinates : [from, to]
  return <RouteLine positions={pts} color={TC[transport.type] ?? '#64748b'} approx={!track}
    onPick={at => pick({ kind: 'transport', id: String(transport.id) }, at)} />
}

/** Fallback bubble for a stay pin without an id (old data). */
function AccPopup({ a }: { a: AccPin }) {
  return (
    <div className="map-pop">
      <p className="map-pop__title"><AppIcon name="hotel" /> {a.name}</p>
      <p className="map-pop__sub">{a.city}</p>
      {a.checkIn && <p className="map-pop__sub"><AppIcon name="calendar" /> {fd(a.checkIn)} – {fd(a.checkOut)}</p>}
    </div>
  )
}

/** Routes and pins report a click here; the map shows the record's tile. */
const PickCtx = createContext<(p: MapPick, at: [number, number]) => void>(() => {})

// ─── Props ────────────────────────────────────────────────────────────────────

interface Props {
  data?: MapData
  height?: string
  focusBounds?: [[number, number], [number, number]]
  /** zoom to a day or one entry (null: back to everything) */
  focus?: MapFocus | null
  /** the map of one trip: tiles read that trip's lists */
  travelId?: string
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
      title={t('Przeciągnij, aby obrócić mapę · kliknij, aby ustawić północ')}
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
      <AppIcon name="navigation" style={{ transform: "rotate(" + (-bearing - 45) + "deg)" }} />
    </button>
  )
}

export default function WorldMap2D({
  data = {},
  height,
  focusBounds,
  focus,
  travelId,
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

  // a day or entry picked outside the map: fly there; cleared: show everything again
  const focusKey = focus ? `${focus.n}` : ''
  useEffect(() => {
    if (!map) return
    if (!focus) { if (wasFocused.current) recenterRef.current?.(); wasFocused.current = false; return }
    wasFocused.current = true
    const pts = focusPoints(data, focus)
    if (!pts.length) return
    const b = L.latLngBounds(pts)
    try {
      if (pts.length === 1 || b.getNorthEast().distanceTo(b.getSouthWest()) < 200) map.flyTo(b.getCenter(), 14, { duration: 0.8 })
      else map.flyToBounds(b, { padding: [70, 70], maxZoom: 14, duration: 0.8 })
    } catch { /* map not sized yet */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, focusKey])
  // a click on the bare map puts the tile away
  useEffect(() => {
    if (!map) return
    const off = () => setPick(null)
    map.on('click', off)
    return () => { map.off('click', off) }
  }, [map])
  const recenterRef = useRef<(() => void) | null>(null)
  const wasFocused = useRef(false)
  recenterRef.current = recenter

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
    mapOther.forEach(transport => { const arr = m.get(transport.type) ?? []; arr.push(transport); m.set(transport.type, arr) })
    return (entry: string) => m.get(entry) ?? []
  }, [mapOther])

  // Sample photos max 2000
  const allPhotos = data.photoPins ?? []
  const step = allPhotos.length > 2000 ? Math.ceil(allPhotos.length / 2000) : 1
  const photos = useMemo(() => allPhotos.filter((_, i) => i % step === 0), [allPhotos, step])
  const photoIds = useMemo(() => photos.map(p => p.id).filter((id): id is string => !!id), [photos])
  // the record whose tile floats over the map
  const [picked, setPicked] = useState<{ pick: MapPick; at: [number, number] } | null>(null)
  const setPick = useMemo(() => (p: MapPick | null, at?: [number, number]) => setPicked(p && at ? { pick: p, at } : null), [])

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
        const rid = (raw as any)?.id as string | undefined
        const named = (raw as any)?.name as string | undefined
        const p: MapPick | null = key === 'photos'
          ? (rid ? { kind: 'photo', id: rid, thumb: (raw as PhotoPin).thumbnailPath, title: (raw as PhotoPin).title || (raw as PhotoPin).location, date: (raw as PhotoPin).date, ids: photoIds } : null)
          : !rid && !named ? null
          : key === 'accommodations' ? { kind: 'stay', id: rid ?? '', name: named, date: (raw as AccPin).checkIn }
          : { kind: 'item', id: rid ?? '', name: named, date: (raw as PlacePin).date }
        out.push({ id: `${key}:${rid ?? i}`, pos, tone, icon: icon(raw), popup: popup(raw), priority, onClick: p ? (at: [number, number]) => setPick(p, at) : undefined })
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
            {a.price ? <span className="map-pop__price"><AppIcon name="wallet" /> {a.price} {a.currency ?? MAIN}</span> : null}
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
            {a.price ? <span className="map-pop__price"><AppIcon name="wallet" /> {a.price} {a.currency ?? MAIN}</span> : null}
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
          <p className="map-pop__title"><AppIcon name="camera" /> {p.title || p.location || t('Zdjęcie')}</p>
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
            {s.price ? <span className="map-pop__price"><AppIcon name="wallet" /> {s.price} {s.currency ?? MAIN}</span> : null}
          </div>
        </div>
      ), 20)

    return out
  }, [data, photos, photoIds, visible, showMarkers])

  // Live stats over visible layers (respects the GPS-only toggle, same as the routes actually drawn)
  const stats = useMemo(() => {
    let routes = 0, km = 0, places = 0
    const addRoute = (dist?: number) => { routes++; km += dist ?? 0 }
    const eligible = <T,>(items: T[], test: (i: T) => boolean) => gpsOnly ? items.filter(test) : items
    if (visible.flights) eligible(mapFlights, f => hasTrack(f.hasGPS, f.gpsCoordinates)).forEach(f => addRoute(f.distance))
    if (visible.carTrips) eligible(data.carTrips ?? [], c => hasTrack(c.hasGPS, c.gpsCoordinates)).forEach(c => addRoute(c.distance))
    TRANSPORT_LAYERS.forEach(([key, type]) => {
      if (visible[key]) eligible(byType(type), transport => hasTrack(transport.hasGPS, transport.gpsCoordinates)).forEach(transport => addRoute(transport.distance))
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
        <button className="map-icon-btn" title={t('Wyśrodkuj na zapisanych miejscach')} onClick={recenter}>
          <AppIcon name="locate" />
        </button>
        <button className="map-icon-btn" title={isFullscreen ? t('Zamknij pełny ekran') : t('Pełny ekran')} onClick={toggleFullscreen}>
          <AppIcon name={isFullscreen ? 'minimize' : 'maximize'} />
        </button>
        <MapCompass map={map} />
        <div className="map-zoom">
          <button type="button" className="map-icon-btn" title={t('Przybliż')} onClick={() => zoomBy(1)}><AppIcon name="plus" /></button>
          <button type="button" className="map-icon-btn" title={t('Oddal')} onClick={() => zoomBy(-1)}><AppIcon name="minus" /></button>
        </div>
      </div>

      {/* ── Map ───────────────────────────────────────────── */}
      <MapContainer center={[30, 15]} zoom={2} style={{ height: '100%', width: '100%' }} attributionControl={false} zoomControl={false} worldCopyJump rotate rotateControl={false} touchRotate shiftKeyRotate>
        <PickCtx.Provider value={setPick}>
        <TileLayer key={provider} attribution={tileProvider.attribution} url={tileProvider.url} />
        <MapBridge data={data} focusBounds={focusBounds} onMap={m => { mapRef.current = m; setMap(m) }} />

        {visible.flights && mapFlights.map(f => <FlightRoute key={f.id} f={f} gpsOnly={gpsOnly} />)}
        {visible.carTrips && data.carTrips?.map(c => <CarRoute key={c.id} c={c} gpsOnly={gpsOnly} />)}
        {TRANSPORT_LAYERS.map(([key, type]) =>
          visible[key] && byType(type).map(transport => <TransportRoute key={transport.id} t={transport} gpsOnly={gpsOnly} />)
        )}

        <ClusterLayer points={points} />
        <MarkerSpiderfy />
        </PickCtx.Provider>
      </MapContainer>
      {picked && <MapRecordCard key={`${picked.pick.kind}:${picked.pick.id}:${picked.at.join(',')}`} pick={picked.pick} at={picked.at} map={map} travelId={travelId} onClose={() => setPick(null)} />}

      {/* ── Stats pill (top-center) ────────────────────────── */}
      {(stats.routes > 0 || stats.places > 0) && (
        <div className="map-stats">
          {stats.routes > 0 && <span className="map-stats__item"><AppIcon name="route" /> <span className="map-stats__num">{stats.routes}</span> {t('tras')}</span>}
          {stats.km > 0 && <span className="map-stats__item"><AppIcon name="distance" /> <span className="map-stats__num">{fkm(stats.km)}</span></span>}
          {stats.places > 0 && <span className="map-stats__item"><AppIcon name="pin" /> <span className="map-stats__num">{stats.places}</span> {t('miejsc')}</span>}
          {stats.countries > 0 && <span className="map-stats__item"><AppIcon name="countries" /> <span className="map-stats__num">{stats.countries}</span></span>}
          {gpsOnly && <span className="map-stats__item map-stats__badge" title={t('Ukryto przybliżone trasy bez GPS/CSV')}>{t('tylko ślady')}</span>}
        </div>
      )}

      {/* ── Dock: scope, view switches and layers ──────────── */}
      <MapDock
        years={availableYears.map(y => ({ value: String(y), label: String(y) }))}
        travels={availableTravels.map(entry => ({
          value: entry.id,
          label: entry.name,
          hint: entry.startDate ? entry.startDate.slice(0, 10).split('-').reverse().join('.') : undefined,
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
