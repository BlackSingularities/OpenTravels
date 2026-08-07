import type { ReactNode } from 'react'

type WeatherKind =
  | 'clear' | 'mostly-sunny' | 'partly-cloudy' | 'overcast' | 'fog'
  | 'drizzle' | 'heavy-drizzle' | 'rain' | 'heavy-rain' | 'showers'
  | 'snow' | 'heavy-snow' | 'snow-showers' | 'sleet'
  | 'thunderstorm' | 'hail' | 'temperature'

const aliases: Record<string, WeatherKind> = {
  sun: 'clear',
  'cloud-sun': 'partly-cloudy',
  cloud: 'overcast',
  smog: 'fog',
  'cloud-rain': 'rain',
  snowflake: 'snow',
  'cloud-bolt': 'thunderstorm',
}

const Sun = ({ x = 10, y = 10, small = false }: { x?: number; y?: number; small?: boolean }) => (
  <g className="weather-symbol__sun">
    <circle cx={x} cy={y} r={small ? 3.7 : 5.2} fill="#ffc84a" stroke="#e79517" strokeWidth="1.4" />
    <path
      d={`M${x} ${y - 8}v2M${x} ${y + 6}v2M${x - 8} ${y}h2M${x + 6} ${y}h2M${x - 5.7} ${y - 5.7}l1.5 1.5M${x + 4.2} ${y + 4.2}l1.5 1.5M${x - 5.7} ${y + 5.7}l1.5-1.5M${x + 4.2} ${y - 4.2}l1.5-1.5`}
      stroke="#f0a51f" strokeWidth="1.45" strokeLinecap="round"
    />
  </g>
)

const Cloud = ({ dark = false, x = 0, y = 0 }: { dark?: boolean; x?: number; y?: number }) => (
  <path
    d="M7.1 22.5h17.2a5.1 5.1 0 0 0 .3-10.2 7.8 7.8 0 0 0-14.8 1.9 4.3 4.3 0 0 0-2.7 8.3Z"
    transform={`translate(${x} ${y})`}
    fill={dark ? '#71869d' : '#d9e8f5'} stroke={dark ? '#42566d' : '#7896b1'} strokeWidth="1.45"
    strokeLinejoin="round"
  />
)

const RainDrops = ({ heavy = false, icy = false }: { heavy?: boolean; icy?: boolean }) => (
  <g stroke={icy ? '#5bb6e8' : '#258ad5'} strokeWidth={heavy ? 2.2 : 1.7} strokeLinecap="round">
    <path d="m10 25-1.2 2.5M16 25l-1.2 2.5M22 25l-1.2 2.5" />
    {heavy && <path d="m27 24.4-1.4 3" />}
  </g>
)

const Snowflakes = ({ heavy = false }: { heavy?: boolean }) => (
  <g fill="#63baf0" stroke="#338cca" strokeWidth=".65">
    <path d="M9.5 24v5m-2-4 4 3m0-3-4 3M17 24v5m-2-4 4 3m0-3-4 3M24.5 24v5m-2-4 4 3m0-3-4 3" />
    {heavy && <circle cx="13.2" cy="26" r="1" stroke="none" />}
  </g>
)

function glyph(kind: WeatherKind): ReactNode {
  switch (kind) {
    case 'clear':
      return <Sun x={16} y={16} />
    case 'mostly-sunny':
      return <><Sun x={12} y={11} /><Cloud x={2} y={1} /></>
    case 'partly-cloudy':
      return <><Sun x={10} y={9} small /><Cloud x={1} y={1} /></>
    case 'overcast':
      return <><Cloud x={-2} y={-3} dark /><Cloud x={2} y={2} /></>
    case 'fog':
      return <><Cloud x={0} y={-4} /><g stroke="#6aa5aa" strokeWidth="1.7" strokeLinecap="round"><path d="M5 22h20M8 26h18M5 30h15" /></g></>
    case 'drizzle':
      return <><Cloud y={-2} /><g fill="#55aee6"><circle cx="10" cy="26" r="1.1"/><circle cx="16" cy="28" r="1.1"/><circle cx="22" cy="26" r="1.1"/></g></>
    case 'heavy-drizzle':
      return <><Cloud y={-2} dark /><g fill="#368fcf"><circle cx="8" cy="26" r="1.35"/><circle cx="14" cy="28.5" r="1.35"/><circle cx="20" cy="26" r="1.35"/><circle cx="26" cy="28.5" r="1.35"/></g></>
    case 'rain':
      return <><Cloud y={-2} /><RainDrops /></>
    case 'heavy-rain':
      return <><Cloud y={-2} dark /><RainDrops heavy /></>
    case 'showers':
      return <><Sun x={10} y={9} small /><Cloud x={1} y={-1} /><RainDrops /></>
    case 'snow':
      return <><Cloud y={-2} /><Snowflakes /></>
    case 'heavy-snow':
      return <><Cloud y={-2} dark /><Snowflakes heavy /></>
    case 'snow-showers':
      return <><Sun x={10} y={9} small /><Cloud x={1} y={-1} /><Snowflakes /></>
    case 'sleet':
      return <><Cloud y={-2} dark /><RainDrops icy /><g fill="#eef8ff" stroke="#4c9ed4" strokeWidth=".7"><circle cx="12" cy="29" r="1.15"/><circle cx="21" cy="29" r="1.15"/></g></>
    case 'thunderstorm':
      return <><Cloud y={-3} dark /><path d="m17.5 21-4 6h3l-1 4.2 6-7.3h-3.2l2.2-2.9Z" fill="#ffc53d" stroke="#dc8e00" strokeWidth="1" strokeLinejoin="round" /></>
    case 'hail':
      return <><Cloud y={-3} dark /><path d="m16 21-3 5h2.6l-1 3.7 5.3-6.3h-3Z" fill="#ffc53d" stroke="#dc8e00" strokeWidth=".9"/><g fill="#dff4ff" stroke="#4598cf" strokeWidth=".75"><circle cx="9" cy="27" r="1.45"/><circle cx="23.5" cy="27.5" r="1.45"/></g></>
    default:
      return <><path d="M13 6a3 3 0 0 1 6 0v12.1a6 6 0 1 1-6 0Z" fill="#dcecff" stroke="#4f79a5" strokeWidth="1.5"/><path d="M16 9v12" stroke="#ef6b4a" strokeWidth="2.2" strokeLinecap="round"/><circle cx="16" cy="23" r="2.6" fill="#ef6b4a"/></>
  }
}

export default function WeatherIcon({ code, size = 16 }: { code?: string; size?: number }) {
  const kind = aliases[code ?? ''] ?? (code as WeatherKind) ?? 'temperature'
  const safeKind: WeatherKind = kind && [
    'clear', 'mostly-sunny', 'partly-cloudy', 'overcast', 'fog', 'drizzle', 'heavy-drizzle',
    'rain', 'heavy-rain', 'showers', 'snow', 'heavy-snow', 'snow-showers', 'sleet',
    'thunderstorm', 'hail', 'temperature',
  ].includes(kind) ? kind : 'temperature'

  return (
    <svg className={`weather-symbol weather-symbol--${safeKind}`} viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      {glyph(safeKind)}
    </svg>
  )
}
