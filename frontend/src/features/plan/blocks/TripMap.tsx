import { useEffect, useMemo } from 'react'
import { MapContainer, TileLayer, Marker, Polyline, Tooltip, useMap, useMapEvents } from '../../../lib/leaflet-react'
import L from 'leaflet'
import { useMapTiles } from '../../../hooks/useMapTiles'
import type { PlanMapLeg, PlanMapPlace, PlanTransportMode } from '../../../types'
import { pickedOption, MODE_LABEL } from '../planModel'
import { t } from '../../../i18n'

/** Line style per mode — rail ticks, dashed bus, dotted walk, long-dash ferry, thin arc for flights. */
export const MODE_STROKE: Record<PlanTransportMode, { dash?: string; weight: number; color: string }> = {
  train: { weight: 4, color: 'var(--plan-route)' },
  metro: { weight: 3, color: 'var(--plan-route)', dash: '2 5' },
  bus: { weight: 3.5, color: 'var(--plan-road)', dash: '10 6' },
  car: { weight: 3.5, color: 'var(--plan-road)' },
  taxi: { weight: 3, color: 'var(--plan-road)', dash: '4 4' },
  flight: { weight: 2, color: 'var(--plan-air)', dash: '1 7' },
  ferry: { weight: 3, color: 'var(--plan-sea)', dash: '14 8' },
  walk: { weight: 3, color: 'var(--plan-walk)', dash: '1 6' },
  bike: { weight: 3, color: 'var(--plan-walk)', dash: '6 5' },
  other: { weight: 2.5, color: 'var(--ink-3)', dash: '6 6' },
}

const arc = (a: [number, number], b: [number, number]): [number, number][] => {
  // Gentle bow so a flight reads as "through the air", not a road.
  const pts: [number, number][] = []
  const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const d = Math.hypot(b[0] - a[0], b[1] - a[1])
  const c: [number, number] = [mx + (b[1] - a[1]) * 0.18, my - (b[0] - a[0]) * 0.18]
  for (let timer = 0; timer <= 1.0001; timer += 0.05) pts.push([(1 - timer) ** 2 * a[0] + 2 * (1 - timer) * timer * c[0] + timer * timer * b[0], (1 - timer) ** 2 * a[1] + 2 * (1 - timer) * timer * c[1] + timer * timer * b[1]])
  return d > 0 ? pts : [a, b]
}

const pin = (n: number, kind: string, active: boolean) => L.divIcon({
  className: '', iconSize: [30, 30], iconAnchor: [15, 15],
  html: `<span class="plan-pin is-${kind}${active ? ' is-active' : ''}">${n}</span>`,
})

function Fit({ points }: { points: [number, number][] }) {
  const map = useMap()
  const key = points.map(p => p.join(',')).join(';')
  useEffect(() => {
    if (!points.length) return
    if (points.length === 1) map.setView(points[0], 10)
    else map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 12 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return null
}

/** The card can resize (sidebar, outline, fonts) — keep Leaflet's tile grid in step. */
function KeepSized() {
  const map = useMap()
  useEffect(() => {
    const el = map.getContainer()
    const ro = new ResizeObserver(() => map.invalidateSize({ animate: false }))
    ro.observe(el)
    const timer = window.setTimeout(() => map.invalidateSize(), 250)
    return () => { ro.disconnect(); window.clearTimeout(timer) }
  }, [map])
  return null
}

function ClickToAdd({ onAdd }: { onAdd?: (lat: number, lon: number) => void }) {
  useMapEvents({ click: e => onAdd?.(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)) })
  return null
}

export default function TripMap({ places, legs, activeId, onSelect, onMove, onAdd, adding }: {
  places: PlanMapPlace[]; legs: PlanMapLeg[]; activeId?: string | null
  onSelect?: (id: string) => void; onMove?: (id: string, lat: number, lon: number) => void
  onAdd?: (lat: number, lon: number) => void; adding?: boolean
}) {
  const tiles = useMapTiles()
  const located = places.filter(p => p.lat != null && p.lon != null)
  const byId = useMemo(() => new Map(places.map(p => [p.id, p])), [places])
  const points = located.map(p => [p.lat!, p.lon!] as [number, number])
  const order = new Map(places.map((p, i) => [p.id, i + 1]))

  return <div className={`plan-map${adding ? ' is-adding' : ''}`}>
    <MapContainer center={points[0] ?? [50, 15]} zoom={points.length ? 6 : 4} scrollWheelZoom={false} className="plan-map-canvas" attributionControl>
      <TileLayer url={tiles.url} attribution={tiles.attribution} />
      <Fit points={points} />
      <KeepSized />
      {adding && <ClickToAdd onAdd={onAdd} />}
      {legs.map(leg => {
        const a = byId.get(leg.from), b = byId.get(leg.to)
        if (a?.lat == null || b?.lat == null) return null
        const opt = pickedOption(leg)
        const mode = opt?.mode ?? 'other'
        const st = MODE_STROKE[mode]
        const ab: [[number, number], [number, number]] = [[a.lat!, a.lon!], [b.lat!, b.lon!]]
        const path = mode === 'flight' ? arc(...ab) : ab
        return <Polyline key={leg.id} positions={path} pathOptions={{ color: getComputedColor(st.color), weight: st.weight, dashArray: st.dash ?? '8 7', lineCap: 'round', opacity: 0.9 }}>
          <Tooltip sticky>{a.name} → {b.name}{opt ? ` · ${MODE_LABEL[mode]}${opt.duration ? `, ${opt.duration}` : ''}` : ''}</Tooltip>
        </Polyline>
      })}
      {located.map(p => <Marker key={p.id} position={[p.lat!, p.lon!]} icon={pin(order.get(p.id)!, p.kind, p.id === activeId)}
        draggable={!!onMove} eventHandlers={{
          click: () => onSelect?.(p.id),
          dragend: e => { const ll = (e.target as L.Marker).getLatLng(); onMove?.(p.id, +ll.lat.toFixed(6), +ll.lng.toFixed(6)) },
        }}>
        <Tooltip direction="top" offset={[0, -14]}>{p.name}</Tooltip>
      </Marker>)}
    </MapContainer>
    {!located.length && <div className="plan-map-empty">{adding ? t('Kliknij na mapie, aby postawić pierwsze miejsce') : t('Dodaj miejsca — pojawią się tutaj z trasą między nimi')}</div>}
  </div>
}

/** Leaflet paints SVG strokes from attributes, where var() doesn't resolve — read the token. */
function getComputedColor(value: string) {
  const m = /^var\((--[\w-]+)\)$/.exec(value)
  if (!m) return value
  const el = document.querySelector('.travel-plan') ?? document.documentElement
  return getComputedStyle(el).getPropertyValue(m[1]).trim() || '#cf6a2e'
}
