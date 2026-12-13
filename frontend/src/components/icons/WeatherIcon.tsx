import { forwardRef, type SVGProps } from 'react'
import { getWeatherGlyph, weatherGlyphs } from './weatherGlyphs'
import { iconViewBox } from './iconViewBox'

interface WeatherIconProps extends SVGProps<SVGSVGElement> {
  code?: string | null
  title?: string
  size?: number | string
}

const WeatherIcon = forwardRef<SVGSVGElement, WeatherIconProps>(function WeatherIcon(
  { code, size = 16, title, className, children, ...props }, ref,
) {
  const name = getWeatherGlyph(code)
  return (
    <svg
      key={name}
      ref={ref}
      className={className ? "weather-symbol " + className : "weather-symbol"}
      viewBox={iconViewBox('weather', name)}
      width={size}
      height={size}
      fill="none"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      {...props}
    >
      {title && <title>{title}</title>}
      {children}
      {weatherGlyphs[name].map(({ motion, phase = 0, ...paint }, i) => {
        const duration = motion === 'fall' ? 1.6 : motion === 'snow' ? 2.4 : 4.8
        return <path key={i} {...paint} className={motion ? 'weather-' + motion : undefined} style={phase ? { animationDelay: (-phase * duration) + 's' } : undefined} />
      })}
    </svg>
  )
})

export default WeatherIcon

export function ClimateIcon({ size }: { size?: number }) {
  return <WeatherIcon code="cloud-sun" size={size} />
}
