import { getWeatherGlyph, weatherGlyphs } from './weatherGlyphs'

export default function WeatherIcon({ code, size = 16, title }: { code?: string | null; size?: number; title?: string }) {
  const name = getWeatherGlyph(code)
  return (
    <svg
      key={name}
      className="weather-symbol"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      {weatherGlyphs[name].map(({ motion, phase = 0, ...paint }, i) => {
        const duration = motion === 'fall' ? 1.6 : motion === 'snow' ? 2.4 : 4.8
        return <path key={i} {...paint} className={motion ? 'weather-' + motion : undefined} style={phase ? { animationDelay: (-phase * duration) + 's' } : undefined} />
      })}
    </svg>
  )
}

export function ClimateIcon({ size }: { size?: number }) {
  return <WeatherIcon code="cloud-sun" size={size} />
}
