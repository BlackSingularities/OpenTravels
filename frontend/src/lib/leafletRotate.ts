import L from 'leaflet'
import 'leaflet-rotate'

// leaflet-rotate patches every L.Map and gives each one its compass control by
// default; once the world map has loaded it, card and day maps would show it too.
// No map in the app wants it — rotation stays on the gestures.
L.Map.mergeOptions({ rotateControl: false })
