// leaflet-rotate ships no typings — it patches L.Map with a bearing (degrees, clockwise).
import 'leaflet'

declare module 'leaflet' {
  interface MapOptions {
    rotate?: boolean
    bearing?: number
    rotateControl?: boolean
    touchRotate?: boolean
    shiftKeyRotate?: boolean
  }
  interface Map {
    setBearing(degrees: number): this
    getBearing(): number
  }
}

declare module 'leaflet-rotate'
