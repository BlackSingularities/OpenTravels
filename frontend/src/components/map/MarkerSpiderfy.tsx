import { useEffect } from 'react'
import { useMap } from '../../lib/leaflet-react'
import L from 'leaflet'

const OVERLAP_RADIUS_PX = 26

/** Group badges open themselves (ClusterLayer), never as part of a stack. */
const isGroup = (marker: L.Marker) => String((marker.options.icon as L.DivIcon | undefined)?.options?.html ?? '').includes('mk-cluster')

/**
 * Lightweight Leaflet spiderfier for the application's own markers. Clicking
 * a stack fans its markers out around their shared point and draws connector
 * legs. Clicking the map, dragging or zooming restores the original positions.
 */
export default function MarkerSpiderfy() {
  const map = useMap()

  useEffect(() => {
    const handlers = new Map<L.Marker, (event: L.LeafletMouseEvent) => void>()
    const originals = new Map<L.Marker, L.LatLng>()
    const originalOffsets = new Map<L.Marker, number>()
    let legs: L.Polyline[] = []

    const restore = () => {
      originals.forEach((position, marker) => {
        if (map.hasLayer(marker)) {
          marker.setLatLng(position)
          marker.setZIndexOffset(originalOffsets.get(marker) ?? 0)
        }
      })
      originals.clear()
      originalOffsets.clear()
      legs.forEach(leg => leg.removeFrom(map))
      legs = []
    }

    const markersOnMap = () => {
      const markers: L.Marker[] = []
      map.eachLayer(layer => {
        if (layer instanceof L.Marker && !layer.options.draggable && !isGroup(layer)) markers.push(layer)
      })
      return markers
    }

    const handleClick = (event: L.LeafletMouseEvent) => {
      if (originals.size) return

      const selected = event.target as L.Marker
      const origin = selected.getLatLng()
      const originPoint = map.latLngToLayerPoint(origin)
      const cluster = markersOnMap().filter(marker => (
        map.latLngToLayerPoint(marker.getLatLng()).distanceTo(originPoint) <= OVERLAP_RADIUS_PX
      ))

      if (cluster.length < 2) return

      map.closePopup()
      if (event.originalEvent) L.DomEvent.stopPropagation(event.originalEvent)

      const radius = Math.max(38, Math.min(72, cluster.length * 8))
      const startAngle = cluster.length === 2 ? Math.PI : -Math.PI / 2

      cluster.forEach((marker, index) => {
        const original = marker.getLatLng()
        originals.set(marker, original)
        originalOffsets.set(marker, marker.options.zIndexOffset ?? 0)
        const angle = startAngle + (Math.PI * 2 * index) / cluster.length
        const targetPoint = originPoint.add(L.point(Math.cos(angle) * radius, Math.sin(angle) * radius))
        const target = map.layerPointToLatLng(targetPoint)

        legs.push(L.polyline([origin, target], {
          pane: 'overlayPane',
          color: '#176bff',
          weight: 2,
          opacity: 0.62,
          dashArray: '3 4',
          interactive: false,
        }).addTo(map))
        marker.setLatLng(target)
        marker.setZIndexOffset(1000 + index)
      })
    }

    const bind = (marker: L.Marker) => {
      if (handlers.has(marker) || marker.options.draggable || isGroup(marker)) return
      const handler = (event: L.LeafletMouseEvent) => handleClick(event)
      handlers.set(marker, handler)
      marker.on('click', handler)
    }

    markersOnMap().forEach(bind)
    const onLayerAdd = ({ layer }: L.LayerEvent) => {
      if (layer instanceof L.Marker) bind(layer)
    }

    map.on('layeradd', onLayerAdd)
    map.on('click zoomstart dragstart', restore)

    return () => {
      restore()
      handlers.forEach((handler, marker) => marker.off('click', handler))
      map.off('layeradd', onLayerAdd)
      map.off('click zoomstart dragstart', restore)
    }
  }, [map])

  return null
}
