import { useRef, useEffect, useState, type CSSProperties } from 'react'
import Globe from 'react-globe.gl'
import type { GlobeMethods } from 'react-globe.gl'
import type { MapData } from './WorldMap2D'

// ─── Globe "providers" (textures) ────────────────────────────────────────────

// Tekstury kuli — CDN jsDelivr (szybszy niż unpkg) + NASA Earth Observatory
const CDN = '//cdn.jsdelivr.net/npm/three-globe@2.38.0/example/img'
// NASA Natural Earth II + bathy 5400×2700 (equirectangular, public domain)
const NASA_5K = 'https://eoimages.gsfc.nasa.gov/images/imagerecords/73000/73909/world.topo.bathy.200412.3x5400x2700.jpg'
const GLOBE_TEXTURES = {
  nasa:      { name: 'NASA Topo',   img: NASA_5K,                         bg: '#020c26' },
  marble:    { name: 'Blue Marble', img: `${CDN}/earth-blue-marble.jpg`,  bg: '#000010' },
  night:     { name: 'Nocna',       img: `${CDN}/earth-night.jpg`,        bg: '#000010' },
  day:       { name: 'Dzienna',     img: `${CDN}/earth-day.jpg`,          bg: '#020c26' },
  dark:      { name: 'Ciemna',      img: `${CDN}/earth-dark.jpg`,         bg: '#000010' },
  topo:      { name: 'Topografia',  img: `${CDN}/earth-topology.png`,     bg: '#020c26' },
} as const
type TextureKey = keyof typeof GLOBE_TEXTURES

// ─── Transport colors ─────────────────────────────────────────────────────────

const TC: Record<string, string> = {
  flight:   '#60a5fa',
  car:      '#34d399',
  train:    '#fbbf24',
  bus:      '#a78bfa',
  ferry:    '#22d3ee',
  taxi:     '#fb923c',
  'tuk-tuk':'#f472b6',
  scooter:  '#a3e635',
  bicycle:  '#2dd4bf',
  walk:     '#94a3b8',
}

// ─── Layer config (same as 2D) ────────────────────────────────────────────────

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

const GROUPS = [
  { label: 'Transport',   keys: ['flights','carTrips','trains','buses','ferries','taxis','tukTuks','scooters','bicycles','walks'] as LayerKey[] },
  { label: 'Miejsca',     keys: ['accommodations','activities','restaurants','attractions'] as LayerKey[] },
  { label: 'Wspomnienia', keys: ['photos','souvenirs'] as LayerKey[] },
]

// ─── Helpers ──────────────────────────────────────────────────────────────────

function pc(c: any): [number, number] | null {
  if (!c) return null
  if (Array.isArray(c) && c.length >= 2) return [+c[0], +c[1]]
  const parts = String(c).split(',').map((s: string) => parseFloat(s.trim()))
  if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) return [parts[0], parts[1]]
  return null
}

/** Haversine distance in km between two lat/lng points */
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLng = (lng2 - lng1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/** Arc altitude by transport type — flights auto-scaled from distance, locals flat */
const ARC_ALTITUDE: Record<string, number | 'flight'> = {
  flight:   'flight',   // computed per-arc from distance
  car:      0.008,
  train:    0.007,
  bus:      0.005,
  ferry:    0.025,      // slightly elevated to be visible over water
  tram:     0.004,
  cable_car:0.015,
  taxi:     0.004,
  'tuk-tuk':0.004,
  scooter:  0.004,
  bicycle:  0.003,
  walk:     0.003,
}

// ─── Arc / Point data types ───────────────────────────────────────────────────

interface ArcD {
  startLat: number; startLng: number
  endLat: number; endLng: number
  color: string; label: string; layer: string
  altitude: number
}
interface PointD {
  lat: number; lng: number
  color: string; label: string; em: string; layer: string
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface Props {
  data?: MapData
  availableYears?: number[]
  availableTravels?: { id: string; name: string; startDate?: string }[]
  yearFilter?: number
  travelIdFilter?: string
  onYearFilter?: (y: number | undefined) => void
  onTravelFilter?: (id: string | undefined) => void
}

// ─── Overlay style ────────────────────────────────────────────────────────────

const card: CSSProperties = {
  background: 'rgba(10,15,30,0.88)',
  backdropFilter: 'blur(12px)',
  borderRadius: 14,
  boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
  border: '1px solid rgba(255,255,255,0.1)',
  color: 'white',
}

const selectStyle: CSSProperties = {
  padding: '3px 8px',
  borderRadius: 9,
  border: '1.5px solid rgba(255,255,255,0.2)',
  fontSize: 12,
  fontWeight: 500,
  background: 'rgba(255,255,255,0.08)',
  color: 'white',
  cursor: 'pointer',
  outline: 'none',
  minWidth: 90,
}

// ─── Count helper ─────────────────────────────────────────────────────────────

function cnt(key: LayerKey, d: MapData, byType: (t: string) => any[]): number {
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

// ─── Main component ───────────────────────────────────────────────────────────

export default function WorldMap3D({
  data = {},
  availableYears = [],
  availableTravels = [],
  yearFilter,
  travelIdFilter,
  onYearFilter,
  onTravelFilter,
}: Props) {
  const globeRef = useRef<GlobeMethods | undefined>(undefined)
  const containerRef = useRef<HTMLDivElement>(null)
  const [dimensions, setDimensions] = useState({ w: 800, h: 600 })
  const [texture, setTexture] = useState<TextureKey>('nasa')
  const [visible, setVisible] = useState<Visible>(DEFAULT_VISIBLE)
  const [isFullscreen, setIsFullscreen] = useState(false)

  // Resize observer
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect
      setDimensions({ w: Math.floor(width), h: Math.floor(height) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Initial camera
  useEffect(() => {
    const g = globeRef.current
    if (!g) return
    setTimeout(() => g.pointOfView({ lat: 30, lng: 15, altitude: 2.2 }, 1000), 400)
  }, [dimensions.w])

  // Fullscreen sync
  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', handler)
    return () => document.removeEventListener('fullscreenchange', handler)
  }, [])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else containerRef.current?.requestFullscreen()
  }

  const toggle = (k: LayerKey) => setVisible(v => ({ ...v, [k]: !v[k] }))

  // ── Build arc & point data ────────────────────────────────────────────────

  const mapOther = data.otherTransports ?? []
  const byType = (t: string) => mapOther.filter(x => x.type === t)
  const mapFlights = data.flights ?? data.flightArcs ?? []

  function makeArc(from: any, to: any, color: string, label: string, layer: string, altitude: number): ArcD | null {
    const f = pc(from); const t = pc(to)
    if (!f || !t) return null
    return { startLat: f[0], startLng: f[1], endLat: t[0], endLng: t[1], color, label, layer, altitude }
  }

  const arcs: ArcD[] = [
    ...(visible.flights ? mapFlights.flatMap(f => {
      const fp = pc(f.from.coordinates), tp = pc(f.to.coordinates)
      if (!fp || !tp) return []
      const dist = haversineKm(fp[0], fp[1], tp[0], tp[1])
      // altitude = fraction of Earth radius; max 0.15 (~955 km) for realistic arcs
      const alt = Math.min(0.15, Math.max(0.03, dist / 25000))
      const a = makeArc(f.from.coordinates, f.to.coordinates, TC.flight, `✈ ${f.from.city} → ${f.to.city}`, 'flight', alt)
      return a ? [a] : []
    }) : []),
    ...(visible.carTrips ? (data.carTrips ?? []).flatMap(c => {
      const a = makeArc(c.fromCoordinates, c.toCoordinates, TC.car, `🚗 ${c.from} → ${c.to}`, 'car', ARC_ALTITUDE.car as number)
      return a ? [a] : []
    }) : []),
    ...(['trains','buses','ferries','taxis','tukTuks','scooters','bicycles','walks'] as LayerKey[]).flatMap(k => {
      if (!visible[k]) return []
      const typeMap: Record<string, string> = {
        trains:'train', buses:'bus', ferries:'ferry', taxis:'taxi',
        tukTuks:'tuk-tuk', scooters:'scooter', bicycles:'bicycle', walks:'walk',
      }
      const type = typeMap[k]
      const alt = (ARC_ALTITUDE[type] as number) ?? 0.005
      return byType(type).flatMap(t => {
        const a = makeArc(t.fromCoordinates, t.toCoordinates, TC[type] ?? '#aaa', `${t.from} → ${t.to}`, type, alt)
        return a ? [a] : []
      })
    }),
  ]

  function makePoints(items: any[], color: string, em: string, layer: string): PointD[] {
    return items.flatMap(item => {
      const pos = pc(item.coordinates)
      if (!pos) return []
      return [{ lat: pos[0], lng: pos[1], color, em, layer, label: item.name ?? item.location ?? '' }]
    })
  }

  const allPhotos = data.photoPins ?? []
  const step = allPhotos.length > 1000 ? Math.ceil(allPhotos.length / 1000) : 1
  const sampledPhotos = allPhotos.filter((_, i) => i % step === 0)

  const points: PointD[] = [
    ...(visible.accommodations ? makePoints(data.accommodationPins ?? [], '#fb923c', '🏨', 'acc') : []),
    ...(visible.activities     ? makePoints(data.activities ?? [], '#4ade80', '⭐', 'act') : []),
    ...(visible.restaurants    ? makePoints(data.restaurants ?? [], '#a78bfa', '🍽️', 'rest') : []),
    ...(visible.attractions    ? makePoints(data.attractions ?? [], '#818cf8', '🎟️', 'attr') : []),
    ...(visible.photos         ? makePoints(sampledPhotos, '#f472b6', '📷', 'photo') : []),
    ...(visible.souvenirs      ? makePoints(data.souvenirs ?? [], '#f59e0b', '🎁', 'souv') : []),
  ]

  const tex = GLOBE_TEXTURES[texture]

  return (
    <div
      ref={containerRef}
      style={{ position: 'relative', width: '100%', height: '100%', background: tex.bg, overflow: 'hidden' }}
    >
      <Globe
        ref={globeRef}
        width={dimensions.w}
        height={dimensions.h}

        globeImageUrl={tex.img}
        bumpImageUrl="//unpkg.com/three-globe/example/img/earth-topology.png"
        backgroundImageUrl="//unpkg.com/three-globe/example/img/night-sky.png"
        atmosphereColor="#3b82f6"
        atmosphereAltitude={0.18}

        // Arcs (all transport)
        arcsData={arcs}
        arcStartLat={(d) => (d as ArcD).startLat}
        arcStartLng={(d) => (d as ArcD).startLng}
        arcEndLat={(d) => (d as ArcD).endLat}
        arcEndLng={(d) => (d as ArcD).endLng}
        arcColor={(d: object) => (d as ArcD).color}
        arcAltitude={(d: object) => (d as ArcD).altitude}
        // arcStroke not set → renders as screen-space Line (scales with zoom, always thin)
        arcDashLength={1}
        arcDashGap={0}
        arcDashAnimateTime={0}
        arcLabel={(d: object) => (d as ArcD).label}

        // Points (all places)
        pointsData={points}
        pointLat={(d) => (d as PointD).lat}
        pointLng={(d) => (d as PointD).lng}
        pointColor={(d) => (d as PointD).color}
        pointAltitude={0.01}
        pointRadius={(d: object) => (d as PointD).layer === 'photo' ? 0.2 : 0.35}
        pointsMerge={false}
        pointLabel={(d: object) => { const p = d as PointD; return `${p.em} ${p.label}` }}

        enablePointerInteraction={true}
      />

      {/* ── Texture selector ─────────────────────────────── */}
      <div style={{ ...card, position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 1000, display: 'flex', gap: 3, flexWrap: 'wrap', maxWidth: 'min(95vw, 600px)', padding: '5px 10px', justifyContent: 'center' }}>
        {(Object.entries(GLOBE_TEXTURES) as [TextureKey, typeof GLOBE_TEXTURES[TextureKey]][]).map(([k, p]) => (
          <button key={k} onClick={() => setTexture(k)}
            style={{ padding: '2px 9px', borderRadius: 10, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: texture === k ? 700 : 400, background: texture === k ? '#3b82f6' : 'transparent', color: texture === k ? 'white' : 'rgba(255,255,255,0.7)', transition: 'all 0.15s', whiteSpace: 'nowrap' }}>
            {p.name}
          </button>
        ))}
      </div>

      {/* ── Filters ──────────────────────────────────────── */}
      {(availableYears.length > 0 || availableTravels.length > 0) && (
        <div style={{ ...card, position: 'absolute', top: 10, left: 60, zIndex: 1000, display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px' }}>
          {availableYears.length > 0 && (
            <select style={selectStyle} value={yearFilter ?? ''} onChange={e => onYearFilter?.(e.target.value ? parseInt(e.target.value) : undefined)}>
              <option value="">Wszystkie lata</option>
              {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
          {availableTravels.length > 0 && (
            <select style={{ ...selectStyle, minWidth: 140 }} value={travelIdFilter ?? ''} onChange={e => onTravelFilter?.(e.target.value || undefined)}>
              <option value="">Wszystkie podróże</option>
              {availableTravels.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          )}
          {(yearFilter || travelIdFilter) && (
            <button
              onClick={() => { onYearFilter?.(undefined); onTravelFilter?.(undefined) }}
              style={{ padding: '3px 8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(239,68,68,0.3)', color: '#fca5a5', fontSize: 11, cursor: 'pointer', fontWeight: 600 }}
              title="Wyczyść filtry"
            >✕</button>
          )}
        </div>
      )}

      {/* ── Fullscreen ───────────────────────────────────── */}
      <button onClick={toggleFullscreen}
        style={{ ...card, position: 'absolute', top: 10, right: 10, zIndex: 1000, padding: '6px 10px', border: 'none', cursor: 'pointer', fontSize: 16, borderRadius: 10 }}>
        {isFullscreen ? '✕' : '⛶'}
      </button>

      {/* ── Layer toggles ────────────────────────────────── */}
      <div style={{ ...card, position: 'absolute', bottom: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 1000, padding: '7px 12px', maxWidth: 'min(95vw, 1000px)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'center', alignItems: 'center' }}>
          {GROUPS.map((g, gi) => {
            const layersToShow = g.keys
              .map(k => ({ k, layer: LAYERS.find(l => l.key === k)!, n: cnt(k, data, byType) }))
              .filter(({ n }) => n > 0)
            if (layersToShow.length === 0) return null
            return (
              <div key={g.label} style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)', marginRight: 2, userSelect: 'none', whiteSpace: 'nowrap' }}>{g.label}:</span>
                {layersToShow.map(({ k, layer, n }) => {
                  const on = visible[k]
                  return (
                    <button key={k} onClick={() => toggle(k)}
                      style={{ display: 'flex', alignItems: 'center', gap: 3, padding: '2px 7px', borderRadius: 9, border: `1.5px solid ${on ? '#3b82f6' : 'rgba(255,255,255,0.15)'}`, cursor: 'pointer', fontSize: 11, background: on ? 'rgba(59,130,246,0.25)' : 'transparent', color: on ? '#93c5fd' : 'rgba(255,255,255,0.4)', transition: 'all 0.15s', whiteSpace: 'nowrap' }}>
                      <span>{layer.em}</span>
                      <span style={{ fontWeight: on ? 600 : 400 }}>{layer.label}</span>
                      <span style={{ background: on ? '#3b82f6' : 'rgba(255,255,255,0.15)', color: on ? 'white' : 'rgba(255,255,255,0.5)', borderRadius: 7, padding: '0 4px', fontSize: 10 }}>{n}</span>
                    </button>
                  )
                })}
                {gi < GROUPS.length - 1 && (
                  <span style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.15)', margin: '0 4px', display: 'inline-block' }} />
                )}
              </div>
            )
          })}
        </div>
      </div>

    </div>
  )
}
