/**
 * React bindings for Leaflet, written for this app.
 *
 * They cover what the maps here use: MapContainer, TileLayer, Marker, Polyline,
 * CircleMarker, Tooltip, Popup, useMap and useMapEvents, with the same props as
 * the common bindings. Like those, `center` and `zoom` of MapContainer are read
 * once; move the map with useMap(). Layers are created once and updated in place
 * when their props change, so a re-render never rebuilds the map.
 */
import {
  createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import L from 'leaflet'

type LatLng = L.LatLngExpression
type Handlers = L.LeafletEventHandlerFnMap

/** Leaflet copies every key into its options, `undefined` too, which would switch defaults off. */
function defined<T extends object>(options: T): T {
  return Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined)) as T
}

const MapCtx = createContext<L.Map | null>(null)
/** The layer a Tooltip or Popup child attaches to. */
const LayerCtx = createContext<L.Layer | null>(null)

export function useMap(): L.Map {
  const map = useContext(MapCtx)
  if (!map) throw new Error('useMap() needs a <MapContainer> around it')
  return map
}

/** Subscribes to map events for the component's lifetime; the latest handlers always run. */
export function useMapEvents(handlers: Handlers): L.Map {
  const map = useMap()
  const latest = useRef(handlers)
  latest.current = handlers
  const names = Object.keys(handlers).sort().join(' ')
  useEffect(() => {
    type Fn = (e: L.LeafletEvent) => void
    const bound: Record<string, Fn> = {}
    for (const name of names.split(' ').filter(Boolean)) {
      bound[name] = e => ((latest.current as Record<string, Fn | undefined>)[name])?.(e)
    }
    map.on(bound as Handlers)
    return () => { map.off(bound as Handlers) }
  }, [map, names])
  return map
}

export type MapContainerProps = L.MapOptions & {
  center?: LatLng
  zoom?: number
  className?: string
  style?: CSSProperties
  children?: ReactNode
  /** Extra options some plugins read from the map, e.g. leaflet-rotate's `rotateControl`. */
  [option: string]: unknown
}

export function MapContainer({ center, zoom, className, style, children, ...options }: MapContainerProps) {
  const el = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<L.Map | null>(null)
  useLayoutEffect(() => {
    if (!el.current) return
    const m = L.map(el.current, defined(options) as L.MapOptions)
    if (center !== undefined && zoom !== undefined) m.setView(center, zoom)
    setMap(m)
    return () => { m.remove(); setMap(null) }
    // The map is built once, like the usual bindings: options are initial values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div ref={el} className={className} style={style}>
      {map && <MapCtx.Provider value={map}>{children}</MapCtx.Provider>}
    </div>
  )
}

/** Adds the layer to the map on mount, removes it on unmount, keeps event handlers current. */
function useLayer<T extends L.Layer>(create: () => T, eventHandlers?: Handlers): T {
  const map = useMap()
  const layer = useMemo(create, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    layer.addTo(map)
    return () => { layer.remove() }
  }, [map, layer])
  useEffect(() => {
    if (!eventHandlers) return
    layer.on(eventHandlers)
    return () => { layer.off(eventHandlers) }
  }, [layer, eventHandlers])
  return layer
}

/** Runs `apply` when a value changes after the first render (the constructor already used it). */
function useUpdate<V>(value: V, apply: (v: V) => void) {
  const first = useRef(true)
  const key = typeof value === 'object' ? JSON.stringify(value) : value
  useEffect(() => {
    if (first.current) { first.current = false; return }
    apply(value)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
}

const PATH_KEYS = ['stroke', 'color', 'weight', 'opacity', 'lineCap', 'lineJoin', 'dashArray', 'dashOffset', 'fill', 'fillColor', 'fillOpacity', 'fillRule', 'className'] as const
type PathProps = L.PathOptions & { pathOptions?: L.PathOptions; eventHandlers?: Handlers; children?: ReactNode }

function pathStyle(props: PathProps): L.PathOptions {
  const own: Record<string, unknown> = {}
  for (const k of PATH_KEYS) if ((props as Record<string, unknown>)[k] !== undefined) own[k] = (props as Record<string, unknown>)[k]
  return { ...own, ...props.pathOptions }
}

/** `setStyle` only merges, so a key that went away (a dash once the recorded track
 *  arrives) is deleted first and falls back to Leaflet's own default. */
function restyle(layer: L.Path, style: L.PathOptions) {
  const next = defined(style) as Record<string, unknown>
  const own = layer.options as Record<string, unknown>
  for (const k of PATH_KEYS) if (!(k in next)) delete own[k]
  layer.setStyle(next)
}

export function TileLayer({ url, eventHandlers, ...options }: L.TileLayerOptions & { url: string; eventHandlers?: Handlers }) {
  const layer = useLayer(() => L.tileLayer(url, defined(options)), eventHandlers)
  useUpdate(url, u => layer.setUrl(u))
  useUpdate(options.opacity, o => { if (o !== undefined) layer.setOpacity(o) })
  useUpdate(options.zIndex, z => { if (z !== undefined) layer.setZIndex(z) })
  return null
}

export function Polyline({ positions, ...props }: PathProps & L.PolylineOptions & { positions: LatLng[] | LatLng[][] }) {
  const style = pathStyle(props)
  const layer = useLayer(() => L.polyline(positions, defined({ ...style, interactive: props.interactive, smoothFactor: props.smoothFactor })), props.eventHandlers)
  useUpdate(positions, p => layer.setLatLngs(p))
  useUpdate(style, s => restyle(layer, s))
  return <LayerCtx.Provider value={layer}>{props.children}</LayerCtx.Provider>
}

export function CircleMarker({ center, radius = 10, ...props }: PathProps & { center: LatLng; radius?: number; interactive?: boolean }) {
  const style = pathStyle(props)
  const layer = useLayer(() => L.circleMarker(center, defined({ ...style, radius, interactive: props.interactive })), props.eventHandlers)
  useUpdate(center, c => layer.setLatLng(c))
  useUpdate(radius, r => layer.setRadius(r))
  useUpdate(style, s => restyle(layer, s))
  return <LayerCtx.Provider value={layer}>{props.children}</LayerCtx.Provider>
}

type MarkerProps = L.MarkerOptions & { position: LatLng; eventHandlers?: Handlers; children?: ReactNode }

export function Marker({ position, eventHandlers, children, ...options }: MarkerProps) {
  const layer = useLayer(() => L.marker(position, defined(options)), eventHandlers)
  useUpdate(position, p => layer.setLatLng(p))
  useUpdate(options.icon, i => { if (i) layer.setIcon(i) })
  useUpdate(options.zIndexOffset, z => layer.setZIndexOffset(z ?? 0))
  useUpdate(options.opacity, o => layer.setOpacity(o ?? 1))
  useUpdate(options.draggable, d => { if (layer.dragging) { if (d) layer.dragging.enable(); else layer.dragging.disable() } })
  return <LayerCtx.Provider value={layer}>{children}</LayerCtx.Provider>
}

/** Tooltip and Popup render their children into the overlay's own element. */
function useOverlay<T extends L.Tooltip | L.Popup>(create: (options: object) => T, bind: (parent: L.Layer, o: T) => void, unbind: (parent: L.Layer) => void, options: object, children: ReactNode) {
  const parent = useContext(LayerCtx)
  const node = useMemo(() => document.createElement('div'), [])
  const overlay = useMemo(() => create(defined(options)).setContent(node) as T, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!parent) return
    bind(parent, overlay)
    return () => unbind(parent)
  }, [parent, overlay]) // eslint-disable-line react-hooks/exhaustive-deps
  // Content size can change with the children; let the overlay reposition itself.
  useEffect(() => { if (overlay.isOpen()) overlay.update() })
  return createPortal(children, node)
}

export function Tooltip({ children, ...options }: L.TooltipOptions & { children?: ReactNode }) {
  return useOverlay(o => L.tooltip(o), (p, t) => p.bindTooltip(t), p => p.unbindTooltip(), options, children)
}

export function Popup({ children, ...options }: L.PopupOptions & { children?: ReactNode }) {
  return useOverlay(o => L.popup(o), (p, t) => p.bindPopup(t), p => p.unbindPopup(), options, children)
}
