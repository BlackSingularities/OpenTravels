import { forwardRef } from 'react'
import type { LucideIcon } from 'lucide-react'
import TransportIcon from './TransportIcon'
import type { TransportGlyphName } from './transportGlyphs'

function asTransportIcon(name: TransportGlyphName): LucideIcon {
  return forwardRef<SVGSVGElement, React.ComponentPropsWithoutRef<LucideIcon>>(
    function VehicleIcon({ absoluteStrokeWidth: _absoluteStrokeWidth, ...props }, ref) {
      return <TransportIcon ref={ref} {...props} name={name} />
    },
  )
}

export const Bike = asTransportIcon('bicycle')
export const Bus = asTransportIcon('bus')
export const Car = asTransportIcon('car')
export const CarTaxiFront = asTransportIcon('taxi')
export const Footprints = asTransportIcon('walk')
export const Plane = asTransportIcon('plane')
export const Ship = asTransportIcon('ferry')
export const Train = asTransportIcon('train')
export const TrainFront = Train
export const TramFront = asTransportIcon('tram')
export const Metro = asTransportIcon('metro')
export const OtherTransport = asTransportIcon('transport-other')
