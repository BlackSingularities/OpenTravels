import { useEffect, useMemo } from 'react'
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from '../../lib/leaflet-react'
import L from 'leaflet'
import { useMapTiles } from '../../hooks/useMapTiles'
import type { DraftItem, TrackPoint } from '../../types/recorder'
import { itemTitle, modeColor } from './recorderFormat'
import { t } from '../../i18n'

// Leaflet writes colours into SVG attributes, where CSS variables don't resolve.
const KIND_COLOR = { stay: '#2c64a8', visit: '#b7791f', stop: '#6b7c8e' } as const

function Fit({ points, focus }: { points: [number, number][]; focus: [number, number][] | null }) {
  const map = useMap()
  useEffect(() => {
    if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [24, 24] })
  }, [map, points])
  useEffect(() => {
    if (!focus || focus.length === 0) return
    if (focus.length === 1) map.flyTo(focus[0], Math.max(map.getZoom(), 15), { duration: 0.6 })
    else map.flyToBounds(L.latLngBounds(focus), { padding: [40, 40], duration: 0.6 })
  }, [map, focus])
  return null
}

export default function RecordingMap({
  track, items, accepted, focusKey, onPick,
}: {
  track: TrackPoint[]
  items: DraftItem[]
  accepted: (key: string) => boolean
  focusKey: string | null
  onPick: (key: string) => void
}) {
  const tiles = useMapTiles()
  const all = useMemo(() => track.map(p => [p[0], p[1]] as [number, number]), [track])

  // Movement polylines are cut from the thinned track by each segment's time window.
  const moves = useMemo(() => items.filter(i => i.kind === 'move').map(it => {
    const pts = track.filter(p => p[2] >= it.start - 1 && p[2] <= it.end + 1)
    const line = pts.length >= 2 ? pts.map(p => [p[0], p[1]] as [number, number]) : [it.fromCoord!, it.toCoord!]
    return { it, line, imported: pts.some(p => p[3] === 1) }
  }), [items, track])

  const focus = useMemo(() => {
    if (!focusKey) return null
    const it = items.find(i => i.key === focusKey)
    if (!it) return null
    if (it.kind === 'move') return moves.find(m => m.it.key === focusKey)?.line ?? null
    return it.center ? [it.center] : null
  }, [focusKey, items, moves])

  if (all.length === 0) return <div className="rec-map rec-map--empty">{t('Brak punktów do pokazania')}</div>

  return (
    <MapContainer className="rec-map" center={all[0]} zoom={12} scrollWheelZoom>
      <TileLayer url={tiles.url} attribution={tiles.attribution} />
      <Fit points={all} focus={focus} />
      {items.length === 0 && <Polyline positions={all} pathOptions={{ color: '#cf6a2e', weight: 3 }} />}
      {moves.map(({ it, line, imported }) => {
        const on = accepted(it.key) || !!it.match
        const focused = focusKey === it.key
        return (
          <Polyline key={it.key} positions={line}
            eventHandlers={{ click: () => onPick(it.key) }}
            pathOptions={{
              color: modeColor(it.mode),
              weight: focused ? 7 : 4,
              opacity: on ? 0.95 : 0.35,
              dashArray: it.mode === 'flight' || imported ? '6 7' : undefined,
            }}>
            <Tooltip sticky>{itemTitle(it)}</Tooltip>
          </Polyline>
        )
      })}
      {items.filter(i => i.kind !== 'move' && i.center && (i.kind !== 'stay' || i.groupLead)).map(it => (
        <CircleMarker key={it.key} center={it.center!}
          radius={it.kind === 'stay' ? 9 : it.kind === 'visit' ? 7 : 4}
          eventHandlers={{ click: () => onPick(it.key) }}
          pathOptions={{
            color: '#fff', weight: focusKey === it.key ? 3 : 2,
            fillColor: KIND_COLOR[it.kind as keyof typeof KIND_COLOR],
            fillOpacity: accepted(it.key) || it.match ? 1 : 0.45,
          }}>
          <Tooltip>{itemTitle(it)}</Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  )
}
