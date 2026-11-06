import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Marker, Popup, useMap } from 'react-leaflet'
import L from 'leaflet'
import { clusterPoints, clusterIcon, type ClusterInput } from './mapVisuals'

export interface PointMarker extends ClusterInput {
  icon: L.DivIcon
  popup: ReactNode
  /** Sort key — higher values draw on top of lower ones. */
  priority?: number
}

/**
 * Point layer with screen-space clustering.
 *
 * Without it the map turns into a pile of overlapping pins the moment a city
 * is visited twice (see Europe at world zoom). Markers are grouped per visible
 * cell; clicking a group zooms to exactly what it holds, so the drill-down is
 * one click deep and never loses a record.
 */
export default function ClusterLayer({ points, cell = 58 }: { points: PointMarker[]; cell?: number }) {
  const map = useMap()
  const [, bump] = useState(0)

  useEffect(() => {
    const redraw = () => bump(n => n + 1)
    map.on('zoomend moveend', redraw)
    return () => { map.off('zoomend moveend', redraw) }
  }, [map])

  const zoom = map.getZoom()
  const groups = useMemo(
    () => clusterPoints(points, pos => map.project(L.latLng(pos[0], pos[1]), zoom), cell),
    // `zoom` is what actually changes the projection; map is stable.
    [points, cell, zoom, map],
  )

  return (
    <>
      {groups.flatMap(group => {
        const single = (p: PointMarker) => (
          <Marker key={p.id} position={p.pos} icon={p.icon} zIndexOffset={p.priority ?? 0}>
            <Popup>{p.popup}</Popup>
          </Marker>
        )
        if (group.items.length === 1) return [single(group.items[0])]

        const bounds = L.latLngBounds(group.items.map(i => L.latLng(i.pos[0], i.pos[1])))
        // Records pinned to the very same coordinates can never be separated by
        // zooming, so they are drawn as the stack they are — MarkerSpiderfy
        // fans that stack out on click.
        if (bounds.getNorthEast().equals(bounds.getSouthWest(), 1e-6)) return group.items.map(single)

        const tones = [...new Set(group.items.map(i => i.tone))]
        return [(
          <Marker
            key={group.key}
            position={group.pos}
            icon={clusterIcon(group.items.length, tones)}
            zIndexOffset={2000}
            eventHandlers={{ click: () => map.fitBounds(bounds, { padding: [70, 70], maxZoom: 17 }) }}
          />
        )]
      })}
    </>
  )
}
