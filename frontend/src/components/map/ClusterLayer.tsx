import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Marker, Polyline, Popup, useMap } from '../../lib/leaflet-react'
import L from 'leaflet'
import { clusterPoints, clusterIcon, type ClusterInput } from './mapVisuals'

export interface PointMarker extends ClusterInput {
  icon: L.DivIcon
  popup: ReactNode
  /** When set, a click calls it instead of opening the popup. */
  onClick?: (at: [number, number]) => void
  /** Sort key — higher values draw on top of lower ones. */
  priority?: number
}

/**
 * Point layer with screen-space clustering.
 *
 * Without it the map turns into a pile of overlapping pins the moment a city
 * is visited twice (see Europe at world zoom). Markers are grouped per visible
 * cell; clicking a group fans out what it holds around it, at the same zoom,
 * so the view never jumps and no record is lost. A click on the map, a zoom
 * or another group folds it back.
 *
 * Only pins near the view are put on the map (they come back as it moves),
 * which keeps the DOM and the photo thumbnails it loads small.
 */
/** Grid cell in screen pixels — about one marker, so only pins that would
 *  actually sit on top of each other are grouped. */
const CELL_PX = 32
/** Fewer than this many pins in a cell are simply drawn side by side. */
const MIN_GROUP = 3
/** From city zoom on, nothing is grouped at all. */
const NO_CLUSTER_FROM_ZOOM = 12
/** Distance between fanned-out pins, in screen pixels. */
const FAN_GAP = 46
/** How far beyond the view pins are still drawn (share of its size). */
const VIEW_PAD = 0.5

/** Points around a centre, FAN_GAP apart: a ring for a few, a spiral for many. */
function fan(n: number): L.Point[] {
  if (n <= 9) {
    const r = Math.max(FAN_GAP, (FAN_GAP * n) / (2 * Math.PI))
    const start = n === 2 ? Math.PI : -Math.PI / 2
    return Array.from({ length: n }, (_, i) => {
      const a = start + (2 * Math.PI * i) / n
      return L.point(Math.cos(a) * r, Math.sin(a) * r)
    })
  }
  const out: L.Point[] = []
  let r = FAN_GAP * 0.9, a = -Math.PI / 2
  for (let i = 0; i < n; i++) {
    out.push(L.point(Math.cos(a) * r, Math.sin(a) * r))
    const step = FAN_GAP / r
    a += step
    r += (FAN_GAP / (2 * Math.PI)) * step
  }
  return out
}

export default function ClusterLayer({ points, cell = CELL_PX }: { points: PointMarker[]; cell?: number }) {
  const map = useMap()
  const [view, setView] = useState(() => map.getBounds().pad(VIEW_PAD))
  const [zoom, setZoom] = useState(() => map.getZoom())
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    const moved = () => setView(map.getBounds().pad(VIEW_PAD))
    const zoomed = () => { setZoom(map.getZoom()); setOpen(null) }
    const fold = () => setOpen(null)
    map.on('moveend', moved)
    map.on('zoomend', zoomed)
    map.on('click zoomstart', fold)
    return () => { map.off('moveend', moved); map.off('zoomend', zoomed); map.off('click zoomstart', fold) }
  }, [map])

  // clustering depends on the zoom only: panning reuses it
  const groups = useMemo(
    () => zoom >= NO_CLUSTER_FROM_ZOOM
      ? points.map(p => ({ key: p.id, pos: p.pos, items: [p] }))
      : clusterPoints(points, pos => map.project(L.latLng(pos[0], pos[1]), zoom), cell),
    [points, cell, zoom, map],
  )

  const single = (p: PointMarker, at: [number, number] = p.pos, lift = 0) => (
    p.onClick
      ? <Marker key={p.id} position={at} icon={p.icon} zIndexOffset={(p.priority ?? 0) + lift} eventHandlers={{ click: () => p.onClick!(at) }} />
      : <Marker key={p.id} position={at} icon={p.icon} zIndexOffset={(p.priority ?? 0) + lift}>
          <Popup>{p.popup}</Popup>
        </Marker>
  )

  return (
    <>
      {groups.flatMap(group => {
        if (group.key !== open && !view.contains(L.latLng(group.pos[0], group.pos[1]))) return []
        if (group.items.length < MIN_GROUP) return group.items.map(p => single(p))

        const bounds = L.latLngBounds(group.items.map(i => L.latLng(i.pos[0], i.pos[1])))
        // Records pinned to the very same coordinates can never be separated by
        // zooming, so they are drawn as the stack they are — MarkerSpiderfy
        // fans that stack out on click.
        if (bounds.getNorthEast().equals(bounds.getSouthWest(), 1e-6)) return group.items.map(p => single(p))

        if (group.key === open) {
          const centre = map.project(L.latLng(group.pos[0], group.pos[1]), zoom)
          return fan(group.items.length).flatMap((offset, i) => {
            const ll = map.unproject(centre.add(offset), zoom)
            const at: [number, number] = [ll.lat, ll.lng]
            const p = group.items[i]
            return [
              <Polyline key={`${p.id}-leg`} positions={[group.pos, at]} interactive={false}
                pathOptions={{ color: '#176bff', weight: 1.5, opacity: 0.55, dashArray: '3 4' }} />,
              single(p, at, 3000),
            ]
          })
        }

        const tones = [...new Set(group.items.map(i => i.tone))]
        return [(
          <Marker
            key={group.key}
            position={group.pos}
            icon={clusterIcon(group.items.length, tones)}
            zIndexOffset={2000}
            eventHandlers={{ click: e => { if (e.originalEvent) L.DomEvent.stopPropagation(e.originalEvent); map.closePopup(); setOpen(group.key) } }}
          />
        )]
      })}
    </>
  )
}
