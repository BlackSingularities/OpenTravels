import nightArtwork from "./nightVehicles.json" with { type: "json" }

export interface VehicleLayer { d: string; fill?: string; stroke?: string; strokeWidth?: number; detail?: boolean; opacity?: number; step?: "left" | "right" }

const navy = '#273A50'
const tireInk = '#2B3E52'
const metal = '#577995'
const chrome = '#AAC0D1'
const glass = '#BBE7F5'
const sky = '#DDF5FE'
const glassShade = '#639BBA'
const white = '#F7FBFF'
const yellow = '#FFD47B'

const fill = (d: string, color: string): VehicleLayer => ({ d, fill: color })
const shell = (d: string, color: string, stroke = navy, strokeWidth = 1.05): VehicleLayer => ({ d, fill: color, stroke, strokeWidth })
const line = (d: string, stroke: string, strokeWidth = .85): VehicleLayer => ({ d, stroke, strokeWidth })
const detailLine = (d: string, color: string, width: number): VehicleLayer =>
  ({ ...line(d, color, width), detail: true })

export const vehicleDarkTones: Record<string, string> = {
  '#273A50': '#8FADCB',
  '#2B3E52': '#3A526B',
  '#577995': '#ACCAF0',
  '#639BBA': '#8BBBD6',
  '#7794AE': '#A3BAD4',
  '#2C7D91': '#6ED9E9',
  '#A46D31': '#FFBE74',
  '#665D88': '#B1A2DA',
  '#4E819E': '#326183',
  '#267280': '#357C88',
  '#258062': '#349473',
  '#745AA3': '#8267AE',
  '#AC6E45': '#C78757',
}

export function vehicleStrokeWidth(width: number | undefined, compact: boolean): number {
  return compact ? Math.max(width ?? 1, 1.12) : width ?? 1
}

const circle = (x: number, y: number, r: number) =>
  'M' + (x-r) + ' ' + y + 'a' + r + ' ' + r + ' 0 1 0 ' + (2*r) + ' 0a' + r + ' ' + r + ' 0 1 0 ' + (-2*r) + ' 0Z'
const wheel = (x: number, y: number, r: number): VehicleLayer[] => [
  shell(circle(x, y, r), tireInk, navy, .7),
  fill(circle(x, y, r * .58), chrome),
  fill(circle(x, y, r * .24), '#E9F1F6'),
]
const light = (x: number, y: number, r = .82) => fill(circle(x, y, r), yellow)

function sedan(body: string, shade: string, taxi = false): VehicleLayer[] {
  return [
    shell('M2.4 15.4v-1.6l1.9-2 2.4-3.1a2.1 2.1 0 0 1 1.6-.8h7.1c.7 0 1.2.3 1.6.7l3.1 3.2 1.6.7v3.8l-.9 1.4H3.5Z', body),
    fill('M3 15.1h18.2v1.1l-.5 1H3.8Z', shade),
    shell('m6 11.6 1.7-2.4h3.8v2.4Zm6.7-2.4h2.5c.3 0 .6.2.8.4l1.9 2h-5.2Z', glass, navy, .6),
    detailLine('M8.2 10.1h1.7m4.2-.1h1.3', sky, .75),
    detailLine('M11.9 12.1v3.4m1.5-2.4h1.3', shade, .7),
    fill('M19.6 13h1.7v1.15h-1.7Z', yellow),
    fill('M2.8 13.3h1.3v1.2H3Z', '#FF9A88'),
    ...(taxi ? [shell('M10 7.7l.5-1.8h3.3l.6 1.8Z', yellow, navy, .7), line('M9.6 14.3h6.9', navy, .75)] : []),
    ...wheel(6.7, 17.6, 2.05), ...wheel(17.65, 17.6, 2.05),
  ]
}

const trainFace = 'M6.5 10.2V8.6A4.6 4.6 0 0 1 11.1 4h1.8a4.6 4.6 0 0 1 4.6 4.6v8.3c0 1.8-1 2.8-2.7 2.8H9.2c-1.7 0-2.7-1-2.7-2.8Z'
const trainWindow = 'M8.2 9a1.2 1.2 0 0 1 1.2-1.2h5.2A1.2 1.2 0 0 1 15.8 9v4H8.2Z'
const rails = [
  line('M9.1 19.8 6.7 22.1m8.2-2.3 2.4 2.3M7.9 21h8.2', '#7794AE', .9),
]

export const transportGlyphs = {
  plane: [
    shell('M3.3 11.6h8.2l-2.7-5.8h2.4l5.5 5.8H20c1.2 0 2.45.65 2.9 1.65.45 1-.7 1.85-1.95 1.85H15l-4.1 3.8H8.65l1.8-3.8H4.4c-.9 0-1.45-.4-1.8-1.15L1.3 8.8H3l2.2 2.8Z', '#F3F9FF', '#294A68', .95),
    fill('M2.65 10l.9.06 1.25 1.96-1.48.32Z', '#437BA9'),
    fill('M4 13.95h18.1c-.32.44-.76.6-1.43.6h-5.9l-3.95 3.8H9.55l1.8-3.8H4.65Z', '#77A8D0'),
    fill('M9.6 6.4h1.35l4.8 5-2.7-.13Z', '#77A8D0'),
    shell('M12.2 15.1h2.6c.8 0 1.15.35 1.15.95s-.35 1-1.15 1h-2.6Z', '#C9E2F4', '#294A68', .66),
    line('M19.1 12.6h1.55l.85.51', '#245274', 1),
    line('M6.6 12.85h.5m1.5 0h.5m1.5 0h.5m1.5 0h.5m1.5 0h.5m1.5 0h.5', '#245274', .84),
  ],
  car: sedan('#51A9B2', '#267280'),
  taxi: sedan('#FFCF52', '#CB8D25', true),
  bus: [
    shell('M3.3 6.2h13.9c2.4 0 3.7 1.1 4.3 3.4l.35 6.7-1.1 1.6H3.7c-1 0-1.5-.6-1.5-1.5V7.5c0-.7.4-1.3 1.1-1.3Z', '#56BA90'),
    fill('M2.8 14.6h18.5v1.8l-.7.9H3.8a1 1 0 0 1-1-1Z', '#258062'),
    shell('M4 8.1h13.25c1.4 0 2.3.8 2.7 2.1l.3 2.2H4Z', glass, navy, .7),
    line('M8.3 8.2v4.1m4.1-4.1v4.1m4.1-4.1v4.1', '#4E819E', .7),
    detailLine('M4.6 9h2.5m6.3 0h1.9m2.3.1 1 .5', white, .7),
    fill('M18.5 13.5h2.7v1.2h-2.7Z', yellow),
    ...wheel(6.4,17.4,2.1), ...wheel(17.1,17.4,2.1),
  ],
  train: [
    ...rails,
    shell(trainFace, '#68A5EC'),
    fill('M7 15.15h10v1.7c0 1.4-.7 2.3-2.1 2.3H9.2c-1.4 0-2.2-.9-2.2-2.3Z', '#3879C6'),
    shell(trainWindow, glass, navy, .7),
    line('M12 8.1v4.6m-2.9-3.5h1.9', glassShade, .75),
    detailLine('M11 5.8h2', white, .95),
    light(9.2,15.8),light(14.8,15.8),
  ],
  metro: [
    shell('M2.6 20v-7.9a9.4 9.4 0 0 1 18.8 0V20h-2.5v-6.8a6.9 6.9 0 0 0-13.8 0V20Z', '#B4ACD2', '#665D88'),
    ...rails,
    shell('M7.1 11.2c0-2.1 1.4-3.5 3.5-3.5h2.8c2.1 0 3.5 1.4 3.5 3.5V17c0 1.5-.9 2.2-2.4 2.2h-5c-1.5 0-2.4-.7-2.4-2.2Z', '#A58ADE'),
    shell('M8.4 11.1c0-.9.6-1.4 1.5-1.4h4.2c.9 0 1.5.5 1.5 1.4v2.1H8.4Z', glass, navy, .62),
    detailLine('M9.3 10.7h2.1m.6 4.1h.01', sky, .75),
    light(9.1,16.3,.66),light(14.9,16.3,.66),
  ],
  tram: [
    ...rails,
    line('M4.4 3h15.2m-9.7 2.7L13 3l1.8 2.7', '#567488', 1.05),
    shell('M6.4 9.3c0-2 1.2-3.4 3.2-3.4h4.8c2 0 3.2 1.4 3.2 3.4v7.5c0 1.8-.9 2.8-2.7 2.8H9.1c-1.8 0-2.7-1-2.7-2.8Z', '#48BBBD'),
    shell('M8 9.7c0-.75.6-1.35 1.35-1.35h5.3c.75 0 1.35.6 1.35 1.35v4H8Z', glass, navy, .65),
    line('M12 8.7v4.7m-3.1-3.7h1.5', glassShade,.7),
    fill('M7 15.2h10v1.6c0 1.5-.7 2.2-2.1 2.2H9.1c-1.4 0-2.1-.7-2.1-2.2Z', '#2D8596'),
    light(9.1,16.5,.7),light(14.9,16.5,.7),
  ],
  ferry: [
    line('M2.5 19.6c1.6 0 1.9-1.2 3.2-1.2s1.75 1.2 3.15 1.2 1.7-1.2 3.15-1.2 1.75 1.2 3.15 1.2 1.8-1.2 3.2-1.2 1.7 1.2 3.15 1.2', '#4E9CC8', 1.45),
    shell('M6.7 12.5V8.2h10.6v4.3L12 14Z', '#EAF4F9'),
    shell('M10.2 8.2V4.9h3.6v3.3Z', '#F08B72', navy, .78),
    line('M8.5 10h1.1m1.3 0h1.1m1.4 0h1.1m1.2 0h.1', '#5499B7', .93),
    shell('m4.2 13.3 7.8-2.6 7.8 2.6-2.3 4.5-5.5-.8-5.5.8Z', '#4D91C9'),
    fill('m12 11.3 7 2.3-1.8 3.65-5.2-.8Z', '#2C6DA9'),
    line('M12 12.35v3.3', '#BDD9F3', .87),
  ],
  helicopter: [
    line('M12.9 4.3v4M5.2 4.3h15.4m-18 6.5v4.3m0-2.1h6.1m2.4 4.2-.7 2.2m6.5-2.2.7 2.2M7.5 19.55h12.7', metal, 1.25),
    shell('M7.4 13c0-2.3 1.7-4.5 4.2-4.5h3.7c2.4 0 5 1.7 5.9 4 .95 2.2-.2 4.5-2.7 4.5h-7.7c-2.2 0-3.4-1.7-3.4-4Z', '#A287CD'),
    fill('M8 14.1h12.75c-.2 1.4-1 2.3-2.25 2.3h-7.7c-1.4 0-2.4-1-2.8-2.3Z', '#745AA3'),
    shell('M14.4 9.6h.85c2.1 0 4 1.45 4.65 3.15h-5.5Z', glass, navy, .6),
    detailLine('M15.5 10.4h1.5m-6.7 1.25h1.35', white, .78),
  ],
  bicycle: [
    ...wheel(5,16.4,3.8), ...wheel(19,16.4,3.8),
    line('m5 16.4 4.4-7.2 3.45 7.2H5m7.85 0 4.35-6.2m-7.8 0h7.8m-1-3.7h2.1l.9 9.9', '#D6EB82', 2.25),
    line('m5 16.4 4.4-7.2 3.45 7.2H5m7.85 0 4.35-6.2m-7.8 0h7.8m-1-3.7h2.1l.9 9.9', '#548425', 1.35),
    line('M8 8.65h3.2m6.7-2.15h2.2', navy, 1),
  ],
  motorcycle: [
    ...wheel(5.5,17.3,3), ...wheel(18.9,17.3,3),
    line('m5.5 17.3 3.4-4.8h5.3l4.7 4.8m-1.3-4.6-1.5-4.9', navy, 1.05),
    shell('M3.5 11h4.4l2.1-.9 2.8.1 1.6 1.1 2.7-2.6 1.1 1.5-2.7 4.4-3.9 1.6H8.75l-.9-2.5H4.4Z', '#DF78A0'),
    fill('m10.5 11.2 2.2.05 1.25.78-1.25.8h-2.3Z', '#FFBDD3'),
    line('m15.4 7.2 1.65.6m-6.8 8.75h3.3', chrome, .8),
    light(18.2,10.05,.65),
  ],
  scooter: [
    ...wheel(5.3,17.7,2.5), ...wheel(18.7,17.7,2.5),
    line('M7.6 17.4h7.8l2.8-5.8L17 6.2h3', metal, 1.42),
    shell('M8.1 15.3h5.5l2.5-4.1 1.4.6-2.6 6.2H7.8Z', '#F18C9C', navy, .82),
    detailLine('M9.2 16.3h4.8', '#FFD3DF', .85),
    light(18.35,11.55,.65),
  ],
  'tuk-tuk': [
    shell('M3.25 16.55v-5.5l2.55-3.4h9.6l3.6 3.75 1.7 2.75v2.5l-1.4 1.05H4.4Z', '#D28AC7'),
    shell('m3.3 11 2.4-3.55h9.6l3.1 3.55Z', '#82529C', navy, .82),
    shell('M5 11.1h4.8V15H5Zm6.3 0h5.35l1.15 2.35V15h-6.5Z', glass, navy, .65),
    fill('M4.1 15.55H20v1.1l-.8.6H4.5Z', '#9A5BA4'),
    light(19.25,14.4,.65),
    ...wheel(6.6,17.5,1.9), ...wheel(17.05,17.5,1.9),
  ],
  'cable-car': [
    line('m2.5 7.8 19-4.65m-9.5 2.2v4.25', metal, 1.4),
    shell('m7.8 11 1.5-1.4h5.4l1.55 1.4a2.95 2.95 0 0 1 2.1 2.85v4.1a2.2 2.2 0 0 1-2.2 2.2H7.85a2.2 2.2 0 0 1-2.2-2.2v-4.1A2.95 2.95 0 0 1 7.8 11Z', '#E7A463'),
    shell('M7.35 14c0-.65.45-1.1 1.1-1.1h7.1c.65 0 1.1.45 1.1 1.1v2.7h-9.3Z', glass, navy, .64),
    line('M12 13.1v3.45m-3.8-2.5H10m3.1 0h1.7', glassShade, .7),
    fill('M6.2 17.5h11.6v.4c0 .95-.7 1.65-1.65 1.65H7.85c-.95 0-1.65-.7-1.65-1.65Z', '#AC6E45'),
  ],
  walk: [
    { ...shell('M4.1 11.8C3.45 10.2 3.1 9.3 3.1 7.6 3.1 5 4.55 3 6.45 3c1.75 0 2.8 1.8 2.8 3.85 0 1.8-.7 3.2-1.2 5Zm.55 1.45h3.2l-.2 2.2c-.15 1.1-1 1.8-1.9 1.7-.9-.05-1.6-.8-1.5-1.85Z', '#84B8CD'), step: 'left' },
    { ...shell('M14.1 15.8c-.65-1.6-1-2.5-1-4.2C13.1 9 14.55 7 16.45 7c1.75 0 2.8 1.8 2.8 3.85 0 1.8-.7 3.2-1.2 5Zm.55 1.45h3.2l-.2 2.2c-.15 1.1-1 1.8-1.9 1.7-.9-.05-1.6-.8-1.5-1.85Z', '#61A897'), step: 'right' },
    { ...detailLine('m4.7 9.4 2.6-.4', '#E2F8F1', .85), step: 'left' },
    { ...detailLine('m14.7 13.4 2.6-.4', '#E2F8F1', .85), step: 'right' },
  ],
  'transport-other': [
    shell('M6.3 4h11.4a3.1 3.1 0 0 1 3.1 3.1v9.8a3.1 3.1 0 0 1-3.1 3.1H6.3a3.1 3.1 0 0 1-3.1-3.1V7.1A3.1 3.1 0 0 1 6.3 4Z', '#EAF2FA'),
    line('M7.1 15.9c3.4 0 1.6-7.7 6.4-7.7h2.7', '#4E88B9', 1.5),
    shell(circle(7.1,15.9,1.45), '#6AB5A8', '#376D7B', .72),
    shell(circle(16.6,8.2,1.45), '#F2A57C', '#9C6459', .72),
  ],
  mixed: [
    line('M4.6 8.3h13l-3.1-3.1m3.1 3.1-3.1 3.1', '#2C7D91', 1.9),
    line('M19.4 15.7h-13l3.1-3.1m-3.1 3.1 3.1 3.1', '#A46D31', 1.9),
  ],
} satisfies Record<string, VehicleLayer[]>

export type TransportGlyphName = keyof typeof transportGlyphs

type NightLayer = [string, string | null, string | null, number, number, VehicleLayer['step'] | null]

export const vehicleNightArtwork: Partial<Record<TransportGlyphName, VehicleLayer[]>> = Object.fromEntries(
  Object.entries(nightArtwork).map(([name, layers]) => [
    name,
    (layers as NightLayer[]).map(([d, fill, stroke, strokeWidth, opacity, step]) => (
      { d, fill: fill ?? undefined, stroke: stroke ?? undefined, strokeWidth, opacity, step: step ?? undefined }
    )),
  ]),
)

vehicleNightArtwork.plane = [
  ...transportGlyphs.plane.map(layer => ({
    ...layer,
    fill: layer.fill === '#F3F9FF' ? '#D8ECFF' : layer.fill,
    stroke: layer.stroke === '#294A68' ? '#89B6D7' : layer.stroke,
  })),
  { ...fill('M20.2 14.15l2.9-.5.7.63-.9.73Z', '#FFD98E'), opacity: .30 },
  fill(circle(21.65, 14.1, .61), '#FFF0AE'),
  fill(circle(3.1, 10.1, .43), '#FF8A96'),
  fill(circle(10.24, 18.06, .48), '#9BE8BB'),
]


export function isTransportGlyph(name: string): name is TransportGlyphName {
  return Object.hasOwn(transportGlyphs, name)
}

export function transportGlyphMarkup(name: TransportGlyphName, compact = false): string {
  const paint = (layers: VehicleLayer[]) => layers.filter(layer => !compact || !layer.detail)
    .map(({ d, fill, stroke, strokeWidth, opacity }) =>
      '<path d="' + d + '" fill="' + (fill ?? 'none') + '" stroke="' + (stroke ?? 'none') + '"' +
      (stroke ? ' stroke-width="' + vehicleStrokeWidth(strokeWidth, compact) + '"' : '') +
      (opacity === undefined ? '' : ' opacity="' + opacity + '"') + '/>',
    ).join('')
  const day = paint(transportGlyphs[name])
  const night = vehicleNightArtwork[name]
  return night
    ? '<g class="map-icon-day">' + day + '</g><g class="map-icon-night">' + paint(night) + '</g>'
    : day
}
