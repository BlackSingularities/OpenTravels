import { forwardRef, type CSSProperties } from 'react'
import type { LucideIcon, LucideProps } from 'lucide-react'
import artwork from './interfaceArtwork.json'
import TransportIcon from './TransportIcon'
import WeatherIcon from './WeatherIcon'
import { isTransportGlyph } from './transportGlyphs'
import { weatherGlyphs } from './weatherGlyphs'
import { iconFrame, iconViewBox } from './iconViewBox'

type Layer = [path: string, fill: string | null, stroke: string | null, width: number, opacity: number]
const glyphs = artwork.glyphs as unknown as Record<string, Layer[]>
const dayColors: Record<string, string> = artwork.dayColors

export function InterfaceArtwork({ name, strokeScale = 1 }: { name: string; strokeScale?: number }) {
  return (glyphs[name] ?? glyphs.info).map(([d, fill, stroke, width, opacity], index) => (
    <path
      key={index}
      d={d}
      fill={fill ? dayColors[fill] ?? fill : 'none'}
      stroke={stroke ? dayColors[stroke] ?? stroke : 'none'}
      strokeWidth={width * strokeScale}
      opacity={opacity}
      data-night-fill={fill || undefined}
      data-night-stroke={stroke || undefined}
      style={{ '--icon-night-fill': fill, '--icon-night-stroke': stroke } as CSSProperties}
    />
  ))
}

export function createInterfaceIcon(name: string): LucideIcon {
  const Icon = forwardRef<SVGSVGElement, LucideProps>(function InterfaceIcon(
    { size = 18, className = '', absoluteStrokeWidth, strokeWidth, children, ...props }, ref,
  ) {
    const classNames = ['lucide', 'lucide-' + name, className].filter(Boolean).join(' ')
    const hidden = props['aria-label'] || props['aria-labelledby'] || props.role ? undefined : true
    if (isTransportGlyph(name)) {
      return <TransportIcon ref={ref} size={size} aria-hidden={hidden} {...props} name={name} className={classNames}>{children}</TransportIcon>
    }
    if (Object.hasOwn(weatherGlyphs, name)) {
      return <WeatherIcon ref={ref} code={name} size={size} className={classNames} aria-hidden={hidden} {...props}>{children}</WeatherIcon>
    }
    const requestedWidth = Number(strokeWidth ?? 2)
    const iconSize = Number(size)
    const factor = absoluteStrokeWidth && iconSize > 0 ? 24 / iconSize : 1
    const scale = (Number.isFinite(requestedWidth) ? requestedWidth : 2) * factor / 2
    const glyphName = Object.hasOwn(glyphs, name) ? name : 'info'
    const stroke = scale > 1 ? Math.max(...glyphs[glyphName].map(layer => layer[2] ? layer[3] : 0)) * (scale - 1) : 0
    return (
      <svg ref={ref} viewBox={iconViewBox('interface', glyphName, stroke)} {...iconFrame(glyphName, size)} className={classNames}
        fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden={hidden} {...props} data-interface-icon={name}>
        <InterfaceArtwork name={name} strokeScale={scale} />
        {children}
      </svg>
    )
  })
  Icon.displayName = name
  return Icon
}

