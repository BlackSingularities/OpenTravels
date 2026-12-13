import { forwardRef, type CSSProperties, type SVGProps } from 'react'
import { transportGlyphs, vehicleNightArtwork, vehicleDarkTones, vehicleStrokeWidth, type TransportGlyphName, type VehicleLayer } from './transportGlyphs'
import { vehicleCues, vehicleStyle } from './iconCues'
import { iconViewBox } from './iconViewBox'

export interface TransportIconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: TransportGlyphName
  size?: number | string
}

const TransportIcon = forwardRef<SVGSVGElement, TransportIconProps>(function TransportIcon(
  { name, size = 20, children, style, ...props }, ref,
) {
  const width = props.width ?? size
  const compact = typeof width === 'number' ? width <= 16 : /^\d+(?:\.\d+)?(?:px)?$/.test(width) && parseFloat(width) <= 16
  const hidden = props['aria-label'] || props['aria-labelledby'] || props.role ? undefined : true
  const cue = vehicleCues[name]
  const night = vehicleNightArtwork[name]
  const drawLayers = (layers: VehicleLayer[], colorFallback: boolean) => layers.map(
    ({ detail, stroke, fill, strokeWidth, d, step, opacity }, i) => {
      if (compact && detail) return null
      const darkFill = colorFallback && fill ? vehicleDarkTones[fill] : undefined
      const darkStroke = colorFallback && stroke ? vehicleDarkTones[stroke] : undefined
      return (
        <path
          key={i}
          d={d}
          className={step ? "vehicle-step vehicle-step-" + step : undefined}
          fill={fill}
          opacity={opacity}
          stroke={stroke}
          strokeWidth={stroke ? vehicleStrokeWidth(strokeWidth, compact) : undefined}
          data-dark-fill={darkFill}
          data-dark-stroke={darkStroke}
          style={darkFill || darkStroke ? { '--vehicle-dark-fill': darkFill, '--vehicle-dark-stroke': darkStroke } as CSSProperties : undefined}
        />
      )
    },
  )
  return (
    <svg
      ref={ref}
      viewBox={iconViewBox('transport', name)}
      width={size}
      height={size}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={hidden}
      {...props}
      data-vehicle={name}
      data-has-night={night ? "" : undefined}
      style={vehicleStyle(name, style)}
    >
      {children}
      {cue?.particles && <g className="vehicle-cues" aria-hidden="true" fill="currentColor">
        {cue.particles.map(([x, y, endX, endY, phase, radius]) => (
          <circle key={phase} className="vehicle-air" cx={x} cy={y} r={radius}
            style={{ '--air-x': (endX - x) + 'px', '--air-y': (endY - y) + 'px', animationDelay: (-phase * 2.2) + 's' } as CSSProperties} />
        ))}
      </g>}
      {cue?.road && <g className="vehicle-cues" stroke="currentColor" aria-hidden="true">
        <path d="M3 22H21" opacity=".36" />
        <path className="vehicle-road" d="M3 22H21" strokeDasharray="2.2 2.5" />
      </g>}
      <g className="vehicle-day">{drawLayers(transportGlyphs[name], !night)}</g>
      {night && <g className="vehicle-night">{drawLayers(night, false)}</g>}
      {cue && <g className="vehicle-cues" stroke="currentColor" aria-hidden="true">
        {cue.tracks?.map(([x, y, endX, endY]) => <path key={x + ':' + y} d={'M' + x + ' ' + y + 'L' + endX + ' ' + endY} className="vehicle-track" pathLength={1} />)}
        {cue.wheels?.map(([x, y, radius]) => <path key={x} className="vehicle-wheel"
          d={'M' + (x - radius) + ' ' + y + 'h' + (2 * radius) + 'M' + x + ' ' + y + 'v-' + radius} />)}
      </g>}
    </svg>
  )
})

export default TransportIcon
