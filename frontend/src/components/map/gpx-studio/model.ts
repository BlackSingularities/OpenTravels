import { t } from '../../../i18n'
/**
 * GPX Studio — pure model (no React, no Leaflet).
 *
 * A route is a list of waypoints; leg `i` joins waypoint i and i+1 and has its
 * own mode, so one track can be "walk to the station → train → walk". Each
 * routed leg is snapped independently by the backend (`/routing/route`, the
 * same BRouter as the route finder) and cached by its endpoints + mode, so
 * moving one point re-routes only the two legs that touch it.
 */

export type LatLng = [number, number]
export type LegMode = 'straight' | 'driving' | 'walking' | 'cycling' | 'rail' | 'ferry' | 'flight'

export const LEG_MODES: { id: LegMode; label: string; short: string; routed: boolean; color: string }[] = [
  { id: 'driving', label: t('Drogami (auto)'), short: t('Auto'), routed: true, color: '#c2392d' },
  { id: 'walking', label: t('Pieszo (ścieżki)'), short: t('Pieszo'), routed: true, color: '#3e8a46' },
  { id: 'cycling', label: t('Rowerem'), short: t('Rower'), routed: true, color: '#b7791f' },
  { id: 'rail', label: t('Po torach (pociąg, metro)'), short: t('Tory'), routed: true, color: '#2c64a8' },
  { id: 'ferry', label: t('Prom / statek (linia)'), short: t('Prom'), routed: false, color: '#138a83' },
  { id: 'flight', label: t('Lot (ortodroma)'), short: t('Lot'), routed: false, color: '#7c5cff' },
  { id: 'straight', label: t('Linia prosta'), short: t('Prosto'), routed: false, color: '#6b7c8e' },
]
export const modeInfo = (m: LegMode) => LEG_MODES.find(x => x.id === m) ?? LEG_MODES[LEG_MODES.length - 1]

export interface Waypoint {
  id: string
  at: LatLng
  name?: string
}

export interface StudioState {
  waypoints: Waypoint[]
  /** legModes[i] = mode of the leg waypoints[i] → waypoints[i+1]; length = waypoints.length - 1 (or more, ignored) */
  legModes: LegMode[]
}

export interface LegResult {
  geometry: LatLng[]
  elevation: (number | null)[] | null
  distanceKm: number
  durationMin: number | null
  snapped: boolean
  error?: string | null
}

let seq = 0
export const newId = () => `w${Date.now().toString(36)}${(seq++).toString(36)}`
export const wp = (at: LatLng, name?: string): Waypoint => ({ id: newId(), at, name })

// ── geometry ──────────────────────────────────────────────────────────────────

const toRad = (d: number) => (d * Math.PI) / 180
const toDeg = (r: number) => (r * 180) / Math.PI

export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b[0] - a[0]), dLon = toRad(b[1] - a[1])
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(s)))
}

export function pathKm(points: LatLng[]): number {
  let value = 0
  for (let i = 1; i < points.length; i++) value += haversineKm(points[i - 1], points[i])
  return value
}

/** Great-circle arc, ~1 point per 25 km — a flight drawn as on the travel map. */
export function greatCircle(a: LatLng, b: LatLng): LatLng[] {
  const [la1, lo1, la2, lo2] = [toRad(a[0]), toRad(a[1]), toRad(b[0]), toRad(b[1])]
  const d = 2 * Math.asin(Math.sqrt(Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2))
  if (d === 0) return [a, b]
  const n = Math.max(2, Math.min(256, Math.round((d * 6371) / 25)))
  const out: LatLng[] = []
  for (let i = 0; i <= n; i++) {
    const f = i / n
    const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d)
    const x = A * Math.cos(la1) * Math.cos(lo1) + B * Math.cos(la2) * Math.cos(lo2)
    const y = A * Math.cos(la1) * Math.sin(lo1) + B * Math.cos(la2) * Math.sin(lo2)
    const z = A * Math.sin(la1) + B * Math.sin(la2)
    out.push([toDeg(Math.atan2(z, Math.sqrt(x * x + y * y))), toDeg(Math.atan2(y, x))])
  }
  return out
}

/** Local metric projection around a point — good enough for simplify/nearest at route scale. */
function project(p: LatLng, ref: LatLng): [number, number] {
  const k = Math.cos(toRad(ref[0]))
  return [(p[1] - ref[1]) * 111.32 * k * 1000, (p[0] - ref[0]) * 110.57 * 1000]
}

function segDistM(p: LatLng, a: LatLng, b: LatLng): { d: number; t: number } {
  const [px, py] = project(p, a), [bx, by] = project(b, a)
  const len2 = bx * bx + by * by
  const value = len2 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0
  return { d: Math.hypot(px - value * bx, py - value * by), t: value }
}

/** Douglas–Peucker with the tolerance in metres. */
export function simplifyM(points: LatLng[], tolM: number): LatLng[] {
  if (points.length < 3) return points
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [s, e] = stack.pop()!
    let max = 0, idx = -1
    for (let i = s + 1; i < e; i++) {
      const { d } = segDistM(points[i], points[s], points[e])
      if (d > max) { max = d; idx = i }
    }
    if (idx > 0 && max > tolM) { keep[idx] = 1; stack.push([s, idx], [idx, e]) }
  }
  return points.filter((_, i) => keep[i])
}

/** Index of the leg (between waypoints) closest to `p` — where a click on the line inserts a point. */
export function nearestLeg(p: LatLng, legs: LatLng[][]): number {
  let best = -1, bestD = Infinity
  legs.forEach((g, li) => {
    for (let i = 1; i < g.length; i++) {
      const { d } = segDistM(p, g[i - 1], g[i])
      if (d < bestD) { bestD = d; best = li }
    }
  })
  return best
}

// ── state edits (immutable) ───────────────────────────────────────────────────

export function append(s: StudioState, at: LatLng, mode: LegMode, name?: string): StudioState {
  const waypoints = [...s.waypoints, wp(at, name)]
  const legModes = waypoints.length > 1 ? [...s.legModes.slice(0, waypoints.length - 2), mode] : []
  return { waypoints, legModes }
}

export function insertAt(s: StudioState, legIndex: number, at: LatLng): StudioState {
  const waypoints = [...s.waypoints]
  waypoints.splice(legIndex + 1, 0, wp(at))
  const legModes = [...s.legModes]
  legModes.splice(legIndex + 1, 0, legModes[legIndex] ?? 'straight') // both halves keep the leg's mode
  return { waypoints, legModes }
}

export function remove(s: StudioState, index: number): StudioState {
  const waypoints = s.waypoints.filter((_, i) => i !== index)
  const legModes = [...s.legModes]
  // removing an inner point merges its two legs — keep the mode of the leg before it
  legModes.splice(index === 0 ? 0 : index, 1)
  return { waypoints, legModes: legModes.slice(0, Math.max(0, waypoints.length - 1)) }
}

export function move(s: StudioState, index: number, at: LatLng): StudioState {
  return { ...s, waypoints: s.waypoints.map((w, i) => (i === index ? { ...w, at } : w)) }
}

export function reverse(s: StudioState): StudioState {
  return { waypoints: [...s.waypoints].reverse(), legModes: s.legModes.slice(0, s.waypoints.length - 1).reverse() }
}

export function setLegMode(s: StudioState, leg: number | 'all', mode: LegMode): StudioState {
  return { ...s, legModes: s.legModes.map((m, i) => (leg === 'all' || i === leg ? mode : m)) }
}

export function closeLoop(s: StudioState, mode: LegMode): StudioState {
  if (s.waypoints.length < 2) return s
  return append(s, s.waypoints[0].at, mode, s.waypoints[0].name)
}

// ── leg drawing ───────────────────────────────────────────────────────────────

export const legKey = (a: LatLng, b: LatLng, mode: LegMode) =>
  `${mode}:${a[0].toFixed(5)},${a[1].toFixed(5)}>${b[0].toFixed(5)},${b[1].toFixed(5)}`

export function unroutedLeg(a: LatLng, b: LatLng, mode: LegMode): LegResult {
  const geometry = mode === 'flight' ? greatCircle(a, b) : [a, b]
  return { geometry, elevation: null, distanceKm: pathKm(geometry), durationMin: null, snapped: mode !== 'straight' }
}

/** Full track = legs joined without duplicating the shared waypoint. */
export function joinLegs(legs: LegResult[]): { points: LatLng[]; elevation: (number | null)[] } {
  const points: LatLng[] = []
  const elevation: (number | null)[] = []
  legs.forEach((l, i) => {
    const from = i === 0 ? 0 : 1
    for (let k = from; k < l.geometry.length; k++) {
      points.push(l.geometry[k])
      elevation.push(l.elevation?.[k] ?? null)
    }
  })
  return { points, elevation }
}

export interface TrackStats {
  distanceKm: number
  durationMin: number | null
  ascentM: number | null
  descentM: number | null
  minEle: number | null
  maxEle: number | null
}

export function trackStats(legs: LegResult[]): TrackStats {
  const { points, elevation } = joinLegs(legs)
  let up = 0, down = 0, min = Infinity, max = -Infinity, prev: number | null = null, has = false
  for (const e of elevation) {
    if (e == null) continue
    has = true
    min = Math.min(min, e); max = Math.max(max, e)
    // 3 m hysteresis — raw DEM samples jitter
    if (prev == null) prev = e
    else if (e - prev > 3) { up += e - prev; prev = e }
    else if (prev - e > 3) { down += prev - e; prev = e }
  }
  const durations = legs.map(l => l.durationMin)
  return {
    distanceKm: pathKm(points),
    durationMin: durations.length && durations.every(d => d != null) ? durations.reduce((a, b) => a + (b ?? 0), 0) : null,
    ascentM: has ? Math.round(up) : null,
    descentM: has ? Math.round(down) : null,
    minEle: has ? Math.round(min) : null,
    maxEle: has ? Math.round(max) : null,
  }
}

/** Distance (km) / elevation series for the profile chart, thinned to ≤ 400 samples. */
export function elevationSeries(legs: LegResult[]): { km: number; ele: number; at: LatLng }[] {
  const { points, elevation } = joinLegs(legs)
  const out: { km: number; ele: number; at: LatLng }[] = []
  let km = 0
  const step = Math.max(1, Math.ceil(points.length / 400))
  for (let i = 0; i < points.length; i++) {
    if (i > 0) km += haversineKm(points[i - 1], points[i])
    const e = elevation[i]
    if (e != null && (i % step === 0 || i === points.length - 1)) out.push({ km: Math.round(km * 100) / 100, ele: Math.round(e), at: points[i] })
  }
  return out
}

// ── GPX in / out ──────────────────────────────────────────────────────────────

export interface ParsedGpx {
  track: LatLng[]
  elevation: (number | null)[]
  times: (string | null)[]
  waypoints: Waypoint[]
  name?: string
}

/** Tracks, routes and named waypoints from any GPX 1.0/1.1 file. */
export function parseGpx(text: string): ParsedGpx {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  const read = (sel: string) => Array.from(doc.querySelectorAll(sel)).flatMap(pt => {
    const lat = parseFloat(pt.getAttribute('lat') ?? ''), lon = parseFloat(pt.getAttribute('lon') ?? '')
    if (isNaN(lat) || isNaN(lon)) return []
    const ele = parseFloat(pt.querySelector('ele')?.textContent ?? '')
    return [{ at: [lat, lon] as LatLng, ele: isNaN(ele) ? null : ele, time: pt.querySelector('time')?.textContent ?? null, name: pt.querySelector('name')?.textContent ?? undefined }]
  })
  let pts = read('trkpt')
  if (pts.length < 2) pts = read('rtept')
  const named = read('wpt')
  return {
    track: pts.map(p => p.at),
    elevation: pts.map(p => p.ele),
    times: pts.map(p => p.time),
    waypoints: named.map(p => wp(p.at, p.name)),
    name: doc.querySelector('trk > name, rte > name, metadata > name')?.textContent ?? undefined,
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function toGpx(points: LatLng[], elevation: (number | null)[], waypoints: Waypoint[], name = t('Trasa')): string {
  const wpts = waypoints.filter(w => w.name)
    .map(w => `  <wpt lat="${w.at[0].toFixed(6)}" lon="${w.at[1].toFixed(6)}"><name>${esc(w.name!)}</name></wpt>`).join('\n')
  const trk = points.map((p, i) => {
    const e = elevation[i]
    return `    <trkpt lat="${p[0].toFixed(6)}" lon="${p[1].toFixed(6)}">${e != null ? `<ele>${e.toFixed(1)}</ele>` : ''}</trkpt>`
  }).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Travels 2.0 GPX Studio" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${esc(name)}</name></metadata>
${wpts}
  <trk><name>${esc(name)}</name><trkseg>
${trk}
  </trkseg></trk>
</gpx>
`
}

/** An imported/loaded track becomes editable: simplified into waypoints, legs straight so the shape stays exact. */
export function stateFromTrack(track: LatLng[], maxPoints = 80): StudioState {
  let tol = 15
  let pts = simplifyM(track, tol)
  while (pts.length > maxPoints && tol < 5000) { tol *= 1.6; pts = simplifyM(track, tol) }
  return { waypoints: pts.map(p => wp(p)), legModes: pts.slice(1).map(() => 'straight' as LegMode) }
}

export function parseCoordStr(s?: string): LatLng | null {
  if (!s) return null
  const parts = s.split(',').map(p => parseFloat(p.trim()))
  return parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1]) ? [parts[0], parts[1]] : null
}

/** Default leg mode for a transport record. */
export function defaultMode(transportType: string, subtype?: string): LegMode {
  if (transportType === 'flight') return 'flight'
  if (transportType === 'car_trip') return 'driving'
  switch ((subtype ?? '').toLowerCase()) {
    case 'train': case 'metro': case 'tram': return 'rail'
    case 'walk': return 'walking'
    case 'bicycle': case 'scooter': return 'cycling'
    case 'bus': case 'taxi': case 'tuk-tuk': return 'driving'
    case 'ferry': return 'ferry'
    default: return 'straight'
  }
}
