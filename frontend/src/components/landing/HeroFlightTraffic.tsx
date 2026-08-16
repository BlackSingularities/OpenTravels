import { useState, type CSSProperties } from 'react'
import AppIcon, { type AppIconName } from '../icons/AppIcon'

type MapCity = {
  code: string
  name: string
  latitude: number
  longitude: number
}

type FlightRouteOption = {
  from: keyof typeof LAND_CITIES
  to: keyof typeof LAND_CITIES
}

type ActiveFlight = FlightRouteOption & {
  id: string
  path: string
  duration: number
  delay: number
  color: number
  destinationIcons: AppIconName[]
}

const MAP_WIDTH = 1440
const MAP_HEIGHT = 720
const ACTIVE_FLIGHT_COUNT = 5
const MIN_HERO_FLIGHT_PATH_LENGTH = 280
const MIN_HERO_FLIGHT_DURATION_SECONDS = 12
const MIN_DESTINATION_SEPARATION = 90
const HERO_PLANE_SPEED_PX_PER_SECOND = 40
const HERO_PLANE_SPEED_VARIANCE = .05
const DESTINATION_ICON_POOL: AppIconName[] = ['bus', 'train', 'metro', 'taxi', 'car', 'bicycle', 'walk', 'hotel']
const DESTINATION_ICON_OFFSETS = [[-25, 18], [0, 26], [25, 18]] as const

// Every endpoint is a real city/airport located on land. Coordinates are
// projected into the same Web Mercator view used by world-contours.svg.
const LAND_CITIES = {
  WAW: { code: 'WAW', name: 'Lotnisko Chopina', latitude: 52.1657, longitude: 20.9671 },
  LIS: { code: 'LIS', name: 'Humberto Delgado', latitude: 38.7742, longitude: -9.1342 },
  LHR: { code: 'LHR', name: 'Londyn', latitude: 51.5074, longitude: -0.1278 },
  CDG: { code: 'CDG', name: 'Paryż', latitude: 48.8566, longitude: 2.3522 },
  FRA: { code: 'FRA', name: 'Frankfurt', latitude: 50.1109, longitude: 8.6821 },
  MAD: { code: 'MAD', name: 'Madryt', latitude: 40.4168, longitude: -3.7038 },
  ROM: { code: 'ROM', name: 'Rzym', latitude: 41.9028, longitude: 12.4964 },
  REK: { code: 'REK', name: 'Reykjavík', latitude: 64.1466, longitude: -21.9426 },
  IST: { code: 'IST', name: 'Stambuł', latitude: 41.0082, longitude: 28.9784 },
  CAI: { code: 'CAI', name: 'Kair', latitude: 30.0444, longitude: 31.2357 },
  DKR: { code: 'DKR', name: 'Dakar', latitude: 14.7167, longitude: -17.4677 },
  NBO: { code: 'NBO', name: 'Nairobi', latitude: -1.2921, longitude: 36.8219 },
  CPT: { code: 'CPT', name: 'Cape Town International', latitude: -33.9715, longitude: 18.6021 },
  DXB: { code: 'DXB', name: 'Dubaj', latitude: 25.2048, longitude: 55.2708 },
  DEL: { code: 'DEL', name: 'Delhi', latitude: 28.6139, longitude: 77.209 },
  BOM: { code: 'BOM', name: 'Mumbaj', latitude: 19.076, longitude: 72.8777 },
  BKK: { code: 'BKK', name: 'Bangkok', latitude: 13.7563, longitude: 100.5018 },
  SIN: { code: 'SIN', name: 'Singapur', latitude: 1.3521, longitude: 103.8198 },
  SEL: { code: 'SEL', name: 'Seul', latitude: 37.5665, longitude: 126.978 },
  TYO: { code: 'HND', name: 'Tokyo Haneda', latitude: 35.5494, longitude: 139.7798 },
  SYD: { code: 'SYD', name: 'Kingsford Smith', latitude: -33.9399, longitude: 151.1753 },
  YUL: { code: 'YUL', name: 'Montreal', latitude: 45.5019, longitude: -73.5674 },
  NYC: { code: 'JFK', name: 'Nowy Jork', latitude: 40.6413, longitude: -73.7781 },
  LAX: { code: 'LAX', name: 'Los Angeles', latitude: 33.9416, longitude: -118.4085 },
  MIA: { code: 'MIA', name: 'Miami', latitude: 25.7617, longitude: -80.1918 },
  MEX: { code: 'MEX', name: 'Meksyk', latitude: 19.4326, longitude: -99.1332 },
  BOG: { code: 'BOG', name: 'Bogota', latitude: 4.711, longitude: -74.0721 },
  LIM: { code: 'LIM', name: 'Lima', latitude: -12.0464, longitude: -77.0428 },
  SCL: { code: 'SCL', name: 'Santiago', latitude: -33.4489, longitude: -70.6693 },
  GRU: { code: 'GRU', name: 'São Paulo', latitude: -23.5505, longitude: -46.6333 },
} satisfies Record<string, MapCity>

const HERO_AIRPORT_LABELS = [
  { city: 'LIS', label: 'HUMBERTO DELGADO', align: 'east' },
  { city: 'NYC', label: 'JOHN F. KENNEDY', align: 'east' },
  { city: 'WAW', label: 'LOTNISKO CHOPINA', align: 'east' },
  { city: 'TYO', label: 'TOKYO HANEDA', align: 'west' },
  { city: 'SYD', label: 'KINGSFORD SMITH', align: 'west' },
  { city: 'CPT', label: 'CAPE TOWN INTL', align: 'east' },
] as const

// The animation randomly selects ten entries from this fixed set of 40
// land-to-land routes on every visit.
export const HERO_FLIGHT_ROUTE_OPTIONS: readonly FlightRouteOption[] = [
  { from: 'WAW', to: 'LHR' }, { from: 'WAW', to: 'CDG' },
  { from: 'WAW', to: 'ROM' }, { from: 'WAW', to: 'IST' },
  { from: 'WAW', to: 'DXB' }, { from: 'LHR', to: 'NYC' },
  { from: 'LHR', to: 'LAX' }, { from: 'LHR', to: 'MIA' },
  { from: 'LHR', to: 'DXB' }, { from: 'LHR', to: 'SIN' },
  { from: 'CDG', to: 'NYC' }, { from: 'CDG', to: 'LAX' },
  { from: 'CDG', to: 'YUL' }, { from: 'CDG', to: 'DXB' },
  { from: 'CDG', to: 'TYO' }, { from: 'FRA', to: 'NYC' },
  { from: 'FRA', to: 'LAX' }, { from: 'FRA', to: 'DXB' },
  { from: 'FRA', to: 'BKK' }, { from: 'FRA', to: 'SIN' },
  { from: 'DXB', to: 'NYC' }, { from: 'DXB', to: 'LAX' },
  { from: 'DXB', to: 'SYD' }, { from: 'DXB', to: 'SIN' },
  { from: 'DXB', to: 'CPT' }, { from: 'NYC', to: 'LAX' },
  { from: 'NYC', to: 'MIA' }, { from: 'NYC', to: 'MEX' },
  { from: 'NYC', to: 'GRU' }, { from: 'NYC', to: 'YUL' },
  { from: 'LAX', to: 'MEX' }, { from: 'MAD', to: 'NYC' },
  { from: 'MAD', to: 'MEX' }, { from: 'IST', to: 'NYC' },
  { from: 'LAX', to: 'YUL' }, { from: 'SIN', to: 'SYD' },
  { from: 'SIN', to: 'TYO' }, { from: 'SIN', to: 'BKK' },
  { from: 'TYO', to: 'SYD' }, { from: 'GRU', to: 'SCL' },
] as const

// world-contours.svg is a stylized illustration, not a precise coastline
// trace — a couple of small/detailed regions (Japan's islands, the Sydney
// coast) land slightly off their true Mercator position. These nudge only
// the on-screen dot for those cities; displayed coordinates stay real.
const MAP_POSITION_CORRECTIONS: Partial<Record<keyof typeof LAND_CITIES, { dx: number; dy: number }>> = {
  TYO: { dx: -58, dy: 36 },
  SYD: { dx: -16, dy: 18 },
}

function projectToMap(cityKey: keyof typeof LAND_CITIES) {
  const city = LAND_CITIES[cityKey]
  const latitude = Math.max(-85, Math.min(85, city.latitude)) * Math.PI / 180
  const correction = MAP_POSITION_CORRECTIONS[cityKey]
  return {
    x: (city.longitude + 180) / 360 * MAP_WIDTH + (correction?.dx ?? 0),
    y: (1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2 * MAP_HEIGHT + (correction?.dy ?? 0),
  }
}

function createFlightGeometry(route: FlightRouteOption, optionIndex: number) {
  const start = projectToMap(route.from)
  const end = projectToMap(route.to)
  const dx = end.x - start.x
  const dy = end.y - start.y
  const distance = Math.max(1, Math.hypot(dx, dy))
  const bend = Math.min(112, Math.max(24, distance * .16))
  const direction = optionIndex % 3 === 0 ? 1 : -1
  const controlX = (start.x + end.x) / 2 - dy / distance * bend * direction
  const controlY = (start.y + end.y) / 2 + dx / distance * bend * direction
  const path = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${controlX.toFixed(1)} ${controlY.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`

  // Approximate the curve length so every plane covers the same number of
  // on-screen pixels per second, regardless of how long its route is.
  let pathLength = 0
  let previous = start
  for (let step = 1; step <= 24; step += 1) {
    const t = step / 24
    const inverse = 1 - t
    const point = {
      x: inverse * inverse * start.x + 2 * inverse * t * controlX + t * t * end.x,
      y: inverse * inverse * start.y + 2 * inverse * t * controlY + t * t * end.y,
    }
    pathLength += Math.hypot(point.x - previous.x, point.y - previous.y)
    previous = point
  }

  return { path, pathLength }
}

function formatCoordinate(value: number, positive: string, negative: string) {
  return `${Math.abs(value).toFixed(4)}° ${value >= 0 ? positive : negative}`
}

export function HeroAirportLabels() {
  return (
    <>
      {HERO_AIRPORT_LABELS.map(({ city, label, align }) => {
        const airport = LAND_CITIES[city]
        const point = projectToMap(city)
        return (
          <div
            key={airport.code}
            className={`landing-hero-node${align === 'west' ? ' align-west' : ''}`}
            style={{ left: `${point.x / MAP_WIDTH * 100}%`, top: `${point.y / MAP_HEIGHT * 100}%` }}
          >
            <i />
            <div>
              <span>{airport.code} · {label}</span>
              <small>{formatCoordinate(airport.latitude, 'N', 'S')} · {formatCoordinate(airport.longitude, 'E', 'W')}</small>
            </div>
          </div>
        )
      })}
    </>
  )
}

function createActiveFlights(): ActiveFlight[] {
  const shuffled = HERO_FLIGHT_ROUTE_OPTIONS
    .map((route, optionIndex) => ({
      route,
      optionIndex,
      ...createFlightGeometry(route, optionIndex),
      sort: Math.random(),
    }))
    // Short regional hops made a plane finish and restart every few seconds.
    // The hero now shows only routes that read as full flights at this scale.
    .filter(({ pathLength }) => pathLength >= MIN_HERO_FLIGHT_PATH_LENGTH)
    .sort((a, b) => a.sort - b.sort)

  const destinationPoints: Array<{ x: number; y: number }> = []
  const diversified = shuffled.filter(({ route }) => {
    const destination = projectToMap(route.to)
    const overlapsAnotherDestination = destinationPoints.some(point => (
      Math.hypot(destination.x - point.x, destination.y - point.y) < MIN_DESTINATION_SEPARATION
    ))
    if (overlapsAnotherDestination) return false
    destinationPoints.push(destination)
    return true
  }).slice(0, ACTIVE_FLIGHT_COUNT)

  return diversified.map(({ route, path, pathLength }, index) => {
    const speedVariance = 1 - HERO_PLANE_SPEED_VARIANCE + Math.random() * HERO_PLANE_SPEED_VARIANCE * 2
    const duration = Math.max(
      MIN_HERO_FLIGHT_DURATION_SECONDS,
      pathLength / (HERO_PLANE_SPEED_PX_PER_SECOND * speedVariance),
    )
    const iconCount = 2 + Math.floor(Math.random() * 2)
    const destinationIcons = [...DESTINATION_ICON_POOL]
      .sort(() => Math.random() - .5)
      .slice(0, iconCount)
    return {
      ...route,
      id: `${route.from}-${route.to}`,
      path,
      duration,
      delay: -(Math.random() * duration),
      color: index % 3,
      destinationIcons,
    }
  })
}

export default function HeroFlightTraffic() {
  const [flights] = useState(createActiveFlights)

  return (
    <svg className="landing-world-flight-traffic" viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} preserveAspectRatio="none">
      {flights.map(flight => {
        const from = LAND_CITIES[flight.from]
        const to = LAND_CITIES[flight.to]
        const start = projectToMap(flight.from)
        const end = projectToMap(flight.to)
        return (
          <g key={flight.id} className={`landing-world-flight flight-color-${flight.color}`}>
            <title>{`${from.name} (${from.code}) – ${to.name} (${to.code})`}</title>
            <path className="landing-world-flight-route" d={flight.path} />
            <circle className="landing-world-flight-endpoint" cx={start.x} cy={start.y} r="3.2" />
            <circle className="landing-world-flight-endpoint" cx={end.x} cy={end.y} r="3.2" />
            <g className="landing-world-flight-plane">
              <g transform="rotate(90)">
                <AppIcon name="plane" x={-12} y={-12} width={24} height={24} />
              </g>
              <animateMotion
                path={flight.path}
                dur={`${flight.duration.toFixed(2)}s`}
                begin={`${flight.delay.toFixed(2)}s`}
                rotate="auto"
                repeatCount="indefinite"
              />
            </g>
            <g
              className="landing-flight-destination-cluster"
              transform={`translate(${end.x.toFixed(1)} ${end.y.toFixed(1)})`}
              style={{
                '--arrival-delay': `${(flight.duration + flight.delay).toFixed(2)}s`,
                '--flight-duration': `${flight.duration.toFixed(2)}s`,
              } as CSSProperties}
            >
              {flight.destinationIcons.map((icon, index) => {
                const [x, y] = DESTINATION_ICON_OFFSETS[index]
                return (
                  <g key={`${icon}-${index}`} transform={`translate(${x} ${y})`}>
                    <circle r="10.5" />
                    <AppIcon name={icon} x={-6.5} y={-6.5} width={13} height={13} />
                  </g>
                )
              })}
            </g>
          </g>
        )
      })}
    </svg>
  )
}
