import type { CSSProperties } from 'react'

type Track = [number, number, number, number]
type Wheel = [number, number, number]
type Particle = [number, number, number, number, number, number]
interface VehicleCue { tracks?: Track[]; wheels?: Wheel[]; particles?: Particle[]; road?: boolean }

export const vehicleCues: Record<string, VehicleCue> = {
  "plane": {"particles": [[18.3, 1.3, 2, 17.6, 0, 0.92], [22.8, 5.2, 5.8, 22.2, 0.19, 1.01], [22.8, 10.1, 10.2, 22.7, 0.39, 0.83], [14.2, 1.2, 1.2, 14.2, 0.59, 0.8], [21.5, 2.2, 2.6, 21.1, 0.8, 1.02]]},
  "helicopter": {"tracks": [[11.7, 4.3, 5.2, 4.3], [14.2, 4.3, 20.7, 4.3]]},
  "bicycle": {"wheels": [[5, 16.4, 2.05], [19, 16.4, 2.05]], "road": true},
  "motorcycle": {"wheels": [[5.5, 17.3, 1.65], [18.9, 17.3, 1.65]], "road": true},
  "scooter": {"tracks": [[18, 21.3, 5, 21.3]], "wheels": [[5.3, 17.7, 1.3], [18.7, 17.7, 1.3]]},
  "tuk-tuk": {"tracks": [[18, 21.3, 5, 21.3]], "wheels": [[6.6, 17.5, 1.05], [17.05, 17.5, 1.05]]},
  "car": {"tracks": [[18, 21.3, 5, 21.3]], "wheels": [[6.7, 17.6, 1.15], [17.65, 17.6, 1.15]]},
  "taxi": {"tracks": [[18, 21.3, 5, 21.3]], "wheels": [[6.7, 17.6, 1.15], [17.65, 17.6, 1.15]]},
  "bus": {"tracks": [[18, 21.3, 5, 21.3]], "wheels": [[6.4, 17.4, 1.15], [17.1, 17.4, 1.15]]},
  "train": {"tracks": [[7.8, 20.25, 4.6, 23], [16.2, 20.25, 19.4, 23]]},
  "metro": {"tracks": [[7.8, 20.25, 4.6, 23], [16.2, 20.25, 19.4, 23]]},
  "tram": {"tracks": [[7.8, 20.25, 4.6, 23], [16.2, 20.25, 19.4, 23]]},
  "ferry": {"tracks": [[7.5, 21.3, 2.5, 21.8], [16.5, 21.3, 21.5, 21.8]]},
  "cable-car": {"tracks": [[8, 4.1, 3.2, 5.3], [22.1, 0.9, 17.5, 2]]},
  "transport-other": {"tracks": [[8.9, 17.6, 6.3, 19.8], [16.4, 10.2, 18.9, 8]]},
}

export const vehiclePalette: Record<string, [string, string]> = {
  "plane": ["#A63E36", "#FFAB95"],
  "helicopter": ["#6F4A8F", "#D6B2F0"],
  "car": ["#9A542C", "#F1AA7A"],
  "taxi": ["#865C0D", "#F2CC71"],
  "bus": ["#137451", "#80DDB4"],
  "train": ["#315EAA", "#A1C2FF"],
  "metro": ["#6844A0", "#C7AEFF"],
  "tram": ["#216C68", "#79D6CF"],
  "ferry": ["#156E8A", "#8FDEF4"],
  "bicycle": ["#4E721D", "#B4D981"],
  "motorcycle": ["#A83464", "#FAB1CD"],
  "scooter": ["#A23550", "#FFA9BA"],
  "tuk-tuk": ["#963D91", "#F2ADEE"],
  "cable-car": ["#61515A", "#D6B9CB"],
  "walk": ["#496278", "#B0CEE3"],
  "mixed": ["#99601B", "#F3BE83"],
  "transport-other": ["#496278", "#B0CEE3"],
}

export function vehicleStyle(name: string, style?: CSSProperties): CSSProperties | undefined {
  const tones = vehiclePalette[name]
  return tones ? { '--vehicle-ink-light': tones[0], '--vehicle-ink-dark': tones[1], ...style } as CSSProperties : style
}

export function airParticleMarkup(name: string): string {
  const particles = vehicleCues[name]?.particles
  if (!particles) return ''
  return '<g class="vehicle-cues" aria-hidden="true" fill="currentColor">' + particles.map(
    ([x, y, endX, endY, phase, radius]) =>
      '<circle class="vehicle-air" cx="' + x + '" cy="' + y + '" r="' + radius +
      '" style="--air-x:' + (endX - x) + 'px;--air-y:' + (endY - y) + 'px;animation-delay:' + (-phase * 2.2) + 's"/>',
  ).join('') + '</g>'
}
