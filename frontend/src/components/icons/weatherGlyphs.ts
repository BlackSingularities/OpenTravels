export type WeatherMotion = 'rays' | 'light' | 'wind' | 'fall' | 'snow' | 'pulse'

export interface WeatherLayer {
  d: string
  fill?: string
  stroke?: string
  strokeWidth?: number
  motion?: WeatherMotion
  phase?: number
}

const paint = (d: string, fill: string, stroke?: string): WeatherLayer => ({ d, fill, stroke })
const line = (d: string, stroke: string, strokeWidth = 2): WeatherLayer => ({ d, stroke, strokeWidth })
const motion = (layer: WeatherLayer, mode: WeatherMotion, phase = 0): WeatherLayer => ({ ...layer, motion: mode, phase })

const amber = '#9F461C'
const gold = '#FFCF59'
const glow = '#FFF3AE'
const orange = '#F49826'
const blue = '#25658D'
const cyan = '#4EBBEA'
const ice = '#B2ECFF'

const sun = [
  motion(line('M16 2v3.2m0 21.6V30M2 16h3.2m21.6 0H30M6 6l2.4 2.4m15.2 15.2 2.4 2.4M6 26l2.4-2.4M23.6 8.4 26 6', amber, 2.5), 'rays'),
  paint('M16 7.7a8.3 8.3 0 1 1 0 16.6 8.3 8.3 0 0 1 0-16.6Z', gold, amber),
  paint('M22.8 12.5a7.7 7.7 0 0 1-10.4 10.1 8.2 8.2 0 0 0 10.4-10.1Z', orange),
  line('M11.5 14.4a4.9 4.9 0 0 1 4.4-3.4', glow, 1.65),
  motion(line('M4.6 11.5h.02m23 9h.02M11.5 27.5h.02m9-23h.02', orange, 1.7), 'light', .35),
]

const sunBehind = [
  motion(line('M10.7 2v2.4M2 10.7h2.3m0-6.2L6 6.2m9.5 0 1.8-1.7m0 6.2h2.4', amber, 2.1), 'rays'),
  paint('M10.7 5.4a5.4 5.4 0 1 1 0 10.8 5.4 5.4 0 0 1 0-10.8Z', gold, amber),
  line('M7.9 10.4a2.8 2.8 0 0 1 2.7-2.7', glow, 1.2),
]

const cloudShape = 'M8 18.5a5.5 5.5 0 1 1 .6-11 7.9 7.9 0 0 1 14.9 2 4.6 4.6 0 1 1 .9 9Z'
const cloudShadow = 'M3.3 14.3c1.7 1.1 3.8 1.7 6.2 1.7h14.2c2.3 0 3.7-.7 4.8-2.1a4 4 0 0 1-4.1 4H8a4.9 4.9 0 0 1-4.7-3.6Z'
const cloudRim = 'M11 8.8c1.3-2.1 4.2-3.3 6.8-2.3m6.5 5.6c1-.1 2 .3 2.5 1'
const cloud = [
  paint(cloudShape, '#EBF7FF', '#507392'),
  paint(cloudShadow, '#A9C9E2'),
  line(cloudRim, '#FFFFFF', 1.45),
]
const storm = [
  paint(cloudShape, '#849AC7', '#435881'),
  paint(cloudShadow, '#5F73A4'),
  line(cloudRim, '#C1D3F2', 1.35),
]

const lowCloud = [
  paint('M12.1 23.8a4.5 4.5 0 0 1-.2-9A6.9 6.9 0 0 1 25 15a4.4 4.4 0 0 1-.2 8.8Z', '#EBF7FF', '#507392'),
  paint('M8.2 20.1c1.4 1 3.6 1.4 5.4 1.4h10.8c2.1 0 3.5-.6 4.1-1.5a3.9 3.9 0 0 1-3.7 3.2H12.1a4.1 4.1 0 0 1-3.9-3.1Z', '#A9C9E2'),
  line('M14.4 14.9a4.5 4.5 0 0 1 5.1-2.3m5.9 4.2c1-.1 2.1.3 2.5 1.1', '#FFFFFF', 1.3),
]

const moon = [
  paint('M24.1 23.5A10.7 10.7 0 0 1 13.3 7a11 11 0 1 0 10.8 16.5Z', '#D9CFFF', '#65519A'),
  paint('M8.7 12.2a10.3 10.3 0 0 0 12.5 14 10.5 10.5 0 0 1-13.8-12Z', '#AC91DF'),
  motion(line('M9.2 14.5c-.9 2.8-.6 5.2.9 7.1', '#F6ECFF', 1.3), 'light'),
  line('M13.1 19.5h.02m1.9 3.1h.02', '#A083DA', 1.5),
]

const rain = (x: number, y: number, phase: number): WeatherLayer[] => [
  motion(paint('M'+x+' '+y+'c-1.5 2-2.2 3.1-2.2 4.2a2.2 2.2 0 0 0 4.4 0c0-1.1-.7-2.2-2.2-4.2Z', cyan, blue), 'fall', phase),
  motion(line('M'+(x-.75)+' '+(y+4.1)+'h.02', ice, 1.05), 'fall', phase),
]
const streak = (d: string, phase: number, highlight = false): WeatherLayer[] => [
  motion(line(d, blue, 2.25), 'fall', phase),
  ...(highlight ? [motion(line(d, cyan, .9), 'fall', phase)] : []),
]
const drizzle = (d: string, phase: number, color = blue) => motion(line(d, color, 2.2), 'fall', phase)

const flake = (x: number, y: number, phase: number): WeatherLayer[] => {
  const spokes = 'M'+x+' '+(y-2.15)+'v4.3m-1.85-3.2 3.7 2.1m0-2.1-3.7 2.1'
  return [motion(line(spokes, blue, 1.55), 'snow', phase), motion(line(spokes, ice, .7), 'snow', phase)]
}
const hail = (d: string, phase: number) => motion(paint(d, ice, blue), 'fall', phase)
const bolt = 'M18 16.3l-6.8 8.1h4.4l-1.5 6 8.2-9.4H18l2.1-4.7Z'

export const weatherGlyphs = {
  sun,
  sunrise: [
    paint('M8.5 21a7.5 7.5 0 0 1 15 0Z', gold, amber),
    paint('M19.6 14.9a7 7 0 0 1 3.2 5.4h-5.5c2-1.3 2.7-3.4 2.3-5.4Z', orange),
    motion(line('M16 4v5M6.3 10.6l2.3 2.3m14.8 0 2.3-2.3M3.5 16h2.4m20.2 0h2.4', amber, 2.2), 'rays'),
    line('M3.4 21H29m-20.6 5H23', '#317682', 2.15),
    motion(line('M5.2 29h5.7M21.3 29h5.8', '#68ACB6', 1.4), 'wind'),
  ],
  moon,
  'moon-stars': [
    ...moon,
    motion(paint('M22.7 3.4l1.45 4.1 4.1 1.5-4.1 1.5-1.45 4.1-1.5-4.1L17.1 9l4.1-1.5Z', gold, amber), 'pulse'),
    motion(paint('M26.6 14l.9 2.2 2.2.9-2.2.85-.9 2.2-.85-2.2-2.2-.85 2.2-.9Z', orange), 'pulse', .45),
  ],
  thermometer: [
    paint('M12 8a4 4 0 0 1 8 0v11.1a6.1 6.1 0 1 1-8 0Z', '#FFF1E6', '#9E5861'),
    line('M16 10v12.7', '#D6604D', 2.6),
    paint('M16 20.7a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z', '#E16852'),
    motion(line('M14.5 23.8h.02', '#FFD6AC', 1.35), 'light'),
    line('M23.8 8.9h3M23.8 13.3h2m-2 4.4h3', '#9E5861', 1.65),
  ],
  cloud: [
    paint('M8 23a6 6 0 0 1-.4-12A8.6 8.6 0 0 1 24 13.5a4.8 4.8 0 0 1 .4 9.5Z', '#EBF7FF', '#507392'),
    paint('M2.8 18.2c1.8 1.4 4 1.7 6.4 1.7h15.1c2 0 3.4-.7 4.3-2.1a4.2 4.2 0 0 1-4.2 4.6H8a5.4 5.4 0 0 1-5.2-4.2Z', '#AAC9E2'),
    line('M10.5 12.3c1.5-3 5.1-4.4 8.1-2.7M24.9 16.4l1.6 1', '#FFFFFF', 1.5),
    motion(line('M8 27.4h6.6m2.8 0h1.7', '#6598AF', 1.35), 'wind'),
  ],
  cloudy: [
    motion(paint('M7.5 17.9a5.1 5.1 0 1 1 .3-10.2 6.2 6.2 0 0 1 11.5 1.6 4.3 4.3 0 0 1 1 8.6Z', '#8CA3C9', '#435881'), 'wind'),
    ...lowCloud,
  ],
  'mostly-sunny': [
    ...sun,
    paint('M19 24.9a3.5 3.5 0 1 1 .1-7 4.8 4.8 0 0 1 9 1 3 3 0 1 1-.6 6Z', '#EEF8FF', '#557696'),
    line('M21.7 18.3c1-1.4 2.4-1.8 3.8-1.3', '#FFFFFF', 1.1),
  ],
  'cloud-sun': [...sunBehind, ...lowCloud],
  'cloud-fog': [
    ...cloud,
    motion(line('M3.7 22.4h14m3 0h6.8', '#4D859B', 2), 'wind'),
    motion(line('M7 26.4h18.6m-20 3.5h10', '#659CA9', 1.75), 'wind', .55),
  ],
  'cloud-drizzle': [
    ...cloud,
    drizzle('M8 22v.3m9-.3v.3m8-.3v.3', 0),
    drizzle('M12 27v.3m9-.3v.3', .46, '#398AB3'),
  ],
  'heavy-drizzle': [
    ...storm,
    drizzle('M7 21.7v.25m8-.25v.25m8-.25v.25m4.5 5v.25', 0),
    drizzle('M10.5 25.7v.25m8-.25v.25m-3 3.1v.25', .48, '#398AB3'),
  ],
  'cloud-rain': [...cloud, ...rain(8,21.8,0), ...rain(16,21.8,.33), ...rain(24,21.8,.66)],
  'cloud-rain-wind': [
    ...storm,
    ...streak('M9.3 21.5l-3.8 6.5m18-6.5-3.8 6.5', .12, true),
    ...streak('M16.4 22.8l-3.9 6.4m17-6.6-2.8 5.1', .58, true),
  ],
  'cloud-sun-rain': [
    ...sunBehind, ...lowCloud,
    ...streak('M14.1 25.6l-1.6 3.5m14.3-3.5-1.6 3.5', 0, true),
    ...streak('M20.4 25.7l-1.6 3.5', .42, true),
  ],
  'cloud-snow': [...cloud, ...flake(9,24.5,.1), ...flake(22,25.8,.62)],
  'heavy-snow': [...storm, ...flake(8,23.5,.04), ...flake(16,27,.43), ...flake(24,23.5,.76)],
  'snow-showers': [...sunBehind, ...lowCloud, ...flake(14,26.9,.05), ...flake(23,26.9,.55)],
  snowflake: [
    line('M16 3v26M4.7 9.5l22.6 13M4.7 22.5l22.6-13M12 5l4 4 4-4m-8 22 4-4 4 4M5 14l5-1.5-1-5M23 24.5l-1-5 5-1.5M5 18l5 1.5-1 5m14-17-1 5 5 1.5', blue, 2.6),
    motion(line('M16 3v26M4.7 9.5l22.6 13M4.7 22.5l22.6-13', ice, 1.35), 'light'),
    paint('M16 13.9l1.8 1.05v2.1L16 18.1l-1.8-1.05v-2.1Z', ice, blue),
  ],
  'cloud-lightning': [
    ...storm,
    motion(paint(bolt, gold, amber), 'light'),
    motion(line('M16.5 20.1l-2.3 2.8', glow, 1.2), 'light'),
    ...streak('M7 21.4l-1.5 2.4m20.1.4-1.5 2.5', .46),
  ],
  'cloud-hail': [
    ...storm,
    motion(paint('M16.9 16.7l-4.6 6.7h3.1l-1 4.2 5.8-7.3h-3l1.5-3.6Z', gold, amber), 'light'),
    hail('M7.5 23l2.2 2.2-2.2 2.2-2.2-2.2Z', .12),
    hail('M25 25l2.1 2.1-2.1 2.1-2.1-2.1Z', .61),
  ],
  sleet: [
    ...cloud,
    ...streak('M9.2 22.6l-2.3 4.1m17.7-4.5-2.2 4', .3, true),
    hail('M13 25.1l1.8 1.8-1.8 1.8-1.8-1.8Z', .6),
    hail('M20 27l1.5 1.5-1.5 1.5-1.5-1.5Z', .08),
  ],
} satisfies Record<string, WeatherLayer[]>

export type WeatherGlyphName = keyof typeof weatherGlyphs

export const weatherAliases: Record<string, WeatherGlyphName> = {
  clear: 'sun',
  'partly-cloudy': 'cloud-sun',
  overcast: 'cloudy',
  fog: 'cloud-fog',
  smog: 'cloud-fog',
  drizzle: 'cloud-drizzle',
  rain: 'cloud-rain',
  'heavy-rain': 'cloud-rain-wind',
  showers: 'cloud-sun-rain',
  snow: 'cloud-snow',
  thunderstorm: 'cloud-lightning',
  'cloud-bolt': 'cloud-lightning',
  hail: 'cloud-hail',
  temperature: 'thermometer',
}

export function getWeatherGlyph(code?: string | null): WeatherGlyphName {
  if (code && Object.hasOwn(weatherGlyphs, code)) return code as WeatherGlyphName
  if (code && Object.hasOwn(weatherAliases, code)) return weatherAliases[code]
  return 'thermometer'
}
