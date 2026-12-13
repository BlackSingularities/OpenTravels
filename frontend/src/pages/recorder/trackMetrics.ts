/**
 * Pure analysis of a recording: the draft's segments plus the (thinned) GPS
 * track become per-day figures, a mode split, a speed series and the gaps in
 * the trace. Everything here is derived on the client and never stored.
 */
import type { DraftItem, TrackPoint } from '../../types/recorder'

export interface ModeShare { mode: string; km: number; min: number; count: number }
/** v = km/h; NaN breaks the line (gap in the trace). */
export interface SpeedSample { t: number; v: number }
export interface TraceGap { from: number; to: number; min: number }

export interface DayAnalysis {
  date: string
  /** Epoch seconds of local midnight (offset taken from the day's segments). */
  t0: number
  items: DraftItem[]
  movingMin: number
  placeMin: number
  stayMin: number
  distanceKm: number
  maxKmh: number
  byMode: ModeShare[]
  speed: SpeedSample[]
  gaps: TraceGap[]
}

export interface TrackAnalysisData {
  days: DayAnalysis[]
  byMode: ModeShare[]
  movingMin: number
  placeMin: number
  stayMin: number
  distanceKm: number
  maxKmh: number
  moves: number
  places: number
  nights: number
  gaps: TraceGap[]
  importedShare: number
  uncertain: number
}

const GAP_S = 15 * 60
const R = 6371

export function haversineKm(a: [number, number], b: [number, number]): number {
  const toRad = Math.PI / 180
  const dLat = (b[0] - a[0]) * toRad
  const dLon = (b[1] - a[1]) * toRad
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * toRad) * Math.cos(b[0] * toRad) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)))
}

const secOfDay = (local: string) => {
  const h = Number(local.slice(11, 13)) || 0
  const m = Number(local.slice(14, 16)) || 0
  const s = Number(local.slice(17, 19)) || 0
  return h * 3600 + m * 60 + s
}

/** Speeds between consecutive fixes, lightly smoothed (median of 3). */
export function speedSeries(track: TrackPoint[], from = -Infinity, to = Infinity): SpeedSample[] {
  const raw: SpeedSample[] = []
  let prev: TrackPoint | null = null
  for (const p of track) {
    if (p[2] < from || p[2] > to) { prev = p[2] < from ? p : prev; continue }
    if (prev) {
      const dt = p[2] - prev[2]
      if (dt > GAP_S) raw.push({ t: prev[2] + 1, v: NaN })
      else if (dt > 0) {
        const v = (haversineKm([prev[0], prev[1]], [p[0], p[1]]) / dt) * 3600
        if (v < 1100) raw.push({ t: p[2] - dt / 2, v })
      }
    }
    prev = p
  }
  return raw.map((s, i) => {
    if (Number.isNaN(s.v)) return s
    const w = [raw[i - 1]?.v, s.v, raw[i + 1]?.v].filter(v => v !== undefined && !Number.isNaN(v)) as number[]
    w.sort((a, b) => a - b)
    return { t: s.t, v: w[Math.floor(w.length / 2)] }
  })
}

function addMode(map: Map<string, ModeShare>, mode: string, km: number, min: number) {
  const m = map.get(mode) ?? { mode, km: 0, min: 0, count: 0 }
  m.km += km
  m.min += min
  m.count += 1
  map.set(mode, m)
}

const sortModes = (map: Map<string, ModeShare>) =>
  [...map.values()].sort((a, b) => b.km - a.km || b.min - a.min)

export function analyzeTrack(items: DraftItem[], track: TrackPoint[]): TrackAnalysisData {
  const dates = [...new Set(items.map(i => i.startLocal.slice(0, 10)))].sort()
  const anchored = new Map<string, number>()
  for (const it of items) {
    const d = it.startLocal.slice(0, 10)
    if (!anchored.has(d)) anchored.set(d, it.start - secOfDay(it.startLocal))
  }

  // Gaps: long silences that are not explained by a stay / place / stop.
  const still = items.filter(i => i.kind !== 'move')
  const gaps: TraceGap[] = []
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1][2]
    const b = track[i][2]
    if (b - a <= GAP_S) continue
    const mid = (a + b) / 2
    if (still.some(s => s.start <= mid && s.end >= mid)) continue
    gaps.push({ from: a, to: b, min: Math.round((b - a) / 60) })
  }

  const allSpeed = speedSeries(track)
  const total = new Map<string, ModeShare>()
  const days: DayAnalysis[] = dates.map(date => {
    const t0 = anchored.get(date)!
    const t1 = t0 + 86400
    const dayItems = items.filter(i => i.end > t0 && i.start < t1)
    const byMode = new Map<string, ModeShare>()
    let movingMin = 0, placeMin = 0, stayMin = 0, distanceKm = 0, maxKmh = 0
    for (const it of dayItems) {
      const clip = Math.max(0, Math.min(it.end, t1) - Math.max(it.start, t0)) / 60
      if (it.kind === 'move') {
        movingMin += clip
        // Distance belongs to the day the move started on.
        if (it.startLocal.slice(0, 10) === date) {
          distanceKm += it.distanceKm ?? 0
          maxKmh = Math.max(maxKmh, it.maxKmh ?? it.p85Kmh ?? it.avgKmh ?? 0)
          addMode(byMode, it.mode ?? 'other', it.distanceKm ?? 0, it.durationMin)
          addMode(total, it.mode ?? 'other', it.distanceKm ?? 0, it.durationMin)
        }
      } else if (it.kind === 'stay') stayMin += clip
      else placeMin += clip
    }
    return {
      date, t0, items: dayItems,
      movingMin: Math.round(movingMin), placeMin: Math.round(placeMin), stayMin: Math.round(stayMin),
      distanceKm: Math.round(distanceKm * 10) / 10, maxKmh: Math.round(maxKmh),
      byMode: sortModes(byMode),
      speed: allSpeed.filter(s => s.t >= t0 && s.t < t1),
      gaps: gaps.filter(g => g.to > t0 && g.from < t1),
    }
  })

  const sum = (k: 'movingMin' | 'placeMin' | 'stayMin' | 'distanceKm') => days.reduce((a, d) => a + d[k], 0)
  return {
    days,
    byMode: sortModes(total),
    movingMin: sum('movingMin'),
    placeMin: sum('placeMin'),
    stayMin: sum('stayMin'),
    distanceKm: Math.round(sum('distanceKm') * 10) / 10,
    maxKmh: Math.max(0, ...days.map(d => d.maxKmh)),
    moves: items.filter(i => i.kind === 'move').length,
    places: items.filter(i => i.kind === 'visit').length,
    nights: new Set(items.filter(i => i.kind === 'stay' && i.night).map(i => i.startLocal.slice(0, 10))).size,
    gaps,
    importedShare: track.length ? track.filter(p => p[3] === 1).length / track.length : 0,
    uncertain: items.filter(i => i.kind === 'move' && i.modeConfidence !== undefined && i.modeConfidence < 0.6).length,
  }
}
