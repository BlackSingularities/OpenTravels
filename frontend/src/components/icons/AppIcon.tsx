import { forwardRef, type CSSProperties, type SVGProps } from 'react'
import { appIcons, type AppIconName } from './appIcons'
import TransportIcon from './TransportIcon'
import { isTransportGlyph } from './transportGlyphs'

export type { AppIconName } from './appIcons'

export interface AppIconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: AppIconName
  size?: number | string
  title?: string
}

const AppIcon = forwardRef<SVGSVGElement, AppIconProps>(function AppIcon({ name, size = 20, title, style, color, ...props }, ref) {
  const label = { 'aria-hidden': title ? undefined : true, role: title ? 'img' : undefined, 'aria-label': title }
  const heading = title ? <title>{title}</title> : null
  if (isTransportGlyph(name)) {
    return <TransportIcon ref={ref} name={name} size={size} style={style} color={color} {...label} {...props}>{heading}</TransportIcon>
  }

  const Icon = Object.hasOwn(appIcons, name) ? appIcons[name] : appIcons.info
  return <Icon ref={ref} size={size} style={style} color={color} {...label} {...props}>{heading}</Icon>
})

export default AppIcon

// Sylwetka pojedynczego kontynentu wypełniająca kadr 64×64 — przy 40 px ikony
// wyróżnienie fragmentu miniaturowej mapy świata było nieczytelne (Europa i
// Ameryka Północna wyglądały identycznie). Kontury to uproszczone wieloboki
// wyliczone z punktów geograficznych; każdy rzutowany osobno (x = lon·cos(śr.
// szerokości), y = −lat), więc kontynent nie jest rozciągnięty jak w projekcji
// równoprostokątnej. Antarktyda w projekcji biegunowej — inaczej byłaby paskiem.
const CONTINENT_SHAPES = {
  northAmerica: 'M4.0 15.3 5.5 12.0 10.5 12.0 20.5 12.7 28.0 12.7 38.0 11.4 45.5 10.7 53.0 14.0 56.0 19.2 60.0 24.5 58.0 27.7 54.5 29.1 53.0 31.0 50.0 34.3 47.5 38.2 48.0 42.2 46.0 38.9 43.0 38.9 41.0 39.5 39.5 41.5 39.5 44.8 42.0 46.7 44.0 44.8 45.0 48.1 46.5 52.0 48.5 52.6 46.5 53.3 44.5 50.0 42.0 48.7 40.0 48.1 37.0 46.7 33.0 42.8 31.0 38.2 29.5 37.6 28.0 36.3 27.0 34.3 26.0 32.3 26.0 27.1 23.0 23.2 20.5 20.5 15.5 19.2 12.0 20.5 8.0 22.5 5.5 19.2Z',
  southAmerica: 'M13.4 12.6 18.2 4.0 30.4 4.0 38.5 8.3 43.3 14.3 50.6 16.9 47.4 26.4 40.1 34.2 36.1 41.9 28.8 47.1 26.3 54.0 23.9 60.0 18.2 55.7 19.8 47.1 21.5 38.5 22.3 28.1 18.2 24.7 13.4 17.8Z',
  europe: 'M4.8 44.3 4.8 50.5 7.2 52.9 10.4 51.7 12.0 49.3 14.4 45.6 16.0 44.3 17.6 43.1 19.2 43.1 20.0 45.6 21.6 46.8 24.8 50.5 25.6 48.0 26.4 48.0 24.0 45.6 22.4 41.9 24.8 44.3 27.2 45.6 28.8 50.5 31.2 48.0 32.8 48.0 35.2 46.8 40.8 46.8 44.8 44.3 48.0 43.1 50.4 40.6 53.6 39.4 58.4 33.2 60.0 25.8 60.0 16.0 52.0 13.5 45.6 16.0 38.4 13.5 34.4 11.1 28.0 12.3 23.2 14.7 20.0 19.7 16.0 24.6 18.4 25.8 18.4 30.8 15.2 32.0 13.6 34.5 10.4 38.2 8.8 38.2 11.2 40.6 10.4 44.3Z M8.0 35.7 12.8 34.5 12.0 30.8 10.4 28.3 9.6 25.8 8.0 27.1 9.6 30.8 8.0 33.2Z M4.0 33.2 7.2 33.2 7.2 29.5 4.8 29.5Z',
  africa: 'M5.5 21.4 6.2 16.6 9.4 11.1 14.0 4.8 21.1 4.0 26.5 4.0 34.3 7.9 40.6 8.7 43.7 8.7 46.1 13.5 49.2 21.4 52.3 24.5 58.5 23.7 53.9 29.2 50.7 34.8 50.0 41.1 46.1 49.0 44.5 53.7 39.8 60.0 32.8 60.0 28.1 47.4 25.8 34.0 25.8 30.0 21.1 28.5 12.5 30.0 8.6 26.1Z',
  asia: 'M15.1 19.5 19.4 16.4 27.9 14.3 36.5 14.3 45.0 15.9 53.6 16.4 60.0 18.5 57.9 21.6 55.7 23.7 50.6 25.8 49.3 27.8 47.2 30.4 45.0 33.0 43.8 35.6 41.6 37.7 38.6 41.9 36.5 42.9 36.1 47.1 34.8 49.2 33.9 49.7 32.2 49.2 31.4 47.1 30.5 45.0 29.6 42.9 27.9 42.4 26.7 42.9 25.4 44.0 24.1 46.0 22.8 49.7 21.1 47.1 20.2 43.4 18.5 41.4 16.8 40.8 15.5 40.8 13.8 40.8 14.3 41.9 11.7 45.5 8.7 47.1 7.8 45.0 6.1 42.9 4.4 39.3 4.0 37.7 4.9 35.1 7.0 32.5 8.7 32.0 10.0 30.4 11.7 29.4 13.4 26.8 15.1 22.6Z',
  oceania: 'M4.0 25.5 5.7 36.5 8.3 38.5 12.6 37.5 17.8 35.5 22.1 35.5 24.7 38.5 28.1 41.5 32.4 42.5 35.9 40.5 38.5 35.5 38.5 31.5 35.0 24.5 32.4 22.5 29.0 14.4 26.4 20.5 23.8 15.4 21.2 14.4 18.6 15.4 16.1 17.4 11.8 19.5 6.6 23.5Z M31.6 44.5 34.2 44.5 33.3 46.6 31.6 46.6Z M54.8 44.5 57.4 40.5 60.0 41.5 58.3 44.5Z M50.5 49.6 54.0 48.6 56.6 44.5 53.1 46.6Z',
  antarctica: 'M4.0 45.4 10.3 44.7 17.0 43.9 22.4 42.7 25.0 50.9 32.2 54.5 40.3 53.1 48.9 50.8 55.6 44.6 60.0 35.9 60.0 26.2 56.7 17.0 50.4 9.5 42.2 9.8 35.9 13.8 32.2 17.0 29.8 17.2 25.8 17.2 20.2 16.7 15.0 21.1 12.6 27.6 11.2 32.9 9.9 38.3Z',
} as const

const continentMeta: Record<string, { key: keyof typeof CONTINENT_SHAPES; color: string }> = {
  europa: { key: 'europe', color: '#2C64A8' }, europe: { key: 'europe', color: '#2C64A8' },
  'ameryka polnocna': { key: 'northAmerica', color: '#CF6A2E' }, 'north america': { key: 'northAmerica', color: '#CF6A2E' },
  'ameryka poludniowa': { key: 'southAmerica', color: '#3E8A46' }, 'south america': { key: 'southAmerica', color: '#3E8A46' },
  azja: { key: 'asia', color: '#8A4FB5' }, asia: { key: 'asia', color: '#8A4FB5' },
  afryka: { key: 'africa', color: '#B7791F' }, africa: { key: 'africa', color: '#B7791F' },
  'australia i oceania': { key: 'oceania', color: '#138A83' }, oceania: { key: 'oceania', color: '#138A83' },
  antarktyda: { key: 'antarctica', color: '#5B8DB8' }, antarctica: { key: 'antarctica', color: '#5B8DB8' },
}

export function ContinentIcon({ name, size = 44 }: { name: string; size?: number }) {
  // NFD rozk\u0142ada tylko znaki z diakrytykiem \u0142\u0105cz\u0105cym \u2014 "\u0142" jest osobnym znakiem
  // i bez tej podmiany "Ameryka P\u00f3\u0142nocna" nigdy nie trafia\u0142a w klucz mapy.
  const normalized = name
    .toLocaleLowerCase('pl-PL')
    .replace(/\u0142/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  const meta = continentMeta[normalized]
  // Kraje spoza mapy kontynent\u00f3w l\u0105duj\u0105 w koszyku "Inne" \u2014 dostaj\u0105 globus,
  // a nie sylwetk\u0119 losowego kontynentu.
  const color = meta?.color ?? '#64748B'
  return (
    <span className="continent-mark" style={{ '--continent-color': color } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 64 64" width={size * .84} height={size * .84} aria-hidden="true">
        {meta ? (
          <path
            d={CONTINENT_SHAPES[meta.key]}
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        ) : (
          <g fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round">
            <circle cx="32" cy="32" r="21" />
            <path d="M11 32h42" />
            <path d="M32 11c6 6 9.5 13 9.5 21S38 47 32 53c-6-6-9.5-13-9.5-21S26 17 32 11Z" />
          </g>
        )}
      </svg>
    </span>
  )
}
