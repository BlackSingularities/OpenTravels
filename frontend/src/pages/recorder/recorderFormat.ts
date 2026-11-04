import { TRANSPORT_CONFIG } from '../../config/constants'
import type { DraftItem, Place, ProposalEntity, Recording, RecordingStatus } from '../../types/recorder'

export const STATUS_LABEL: Record<RecordingStatus, string> = {
  recording: 'Nagrywanie',
  stopped: 'Zatrzymane',
  analyzed: 'Do przejrzenia',
  applied: 'Zastosowane',
}

export const ENTITY_LABEL: Record<ProposalEntity | 'purchase', string> = {
  accommodation: 'Nocleg',
  activity: 'Aktywność',
  purchase: 'Zakup',
  flight: 'Lot',
  carTrip: 'Przejazd samochodem',
  otherTransport: 'Transport',
}

/** Entity → EntityFieldsForm section (activities are the "timeline" section there). */
export const ENTITY_SECTION: Record<ProposalEntity | 'purchase', string> = {
  accommodation: 'accommodation',
  activity: 'timeline',
  purchase: 'souvenir',
  flight: 'flight',
  carTrip: 'carTrip',
  otherTransport: 'otherTransport',
}

export const MATCH_ACTION: Record<string, string> = {
  link: 'już jest w podróży',
  update: 'uzupełni istniejący wpis',
  attachTrack: 'doda ślad GPS do istniejącego wpisu',
}

const pad = (n: number) => String(n).padStart(2, '0')

export function fmtEpoch(t?: number | null): string {
  if (!t) return '—'
  const d = new Date(t * 1000)
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function recordingSpan(r: Recording): string {
  const { firstAt, lastAt } = r.stats
  if (!firstAt) return 'brak punktów'
  const a = fmtEpoch(firstAt)
  const b = fmtEpoch(lastAt)
  return a.slice(0, 10) === b.slice(0, 10) ? `${a} – ${b.slice(11)}` : `${a} – ${b}`
}

export const hhmm = (local: string) => local?.slice(11, 16) ?? ''

export function fmtMinutes(min: number): string {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h >= 24) {
    const d = Math.floor(h / 24)
    return `${d} d ${h % 24} h`
  }
  return m ? `${h} h ${m} min` : `${h} h`
}

export function dayLabel(date: string): string {
  const d = new Date(`${date}T12:00:00`)
  return d.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })
}

export const placeLabel = (p?: Place | null, fallback = '') =>
  p?.name || p?.address || p?.city || fallback

export function modeColor(mode?: string): string {
  return TRANSPORT_CONFIG[mode ?? 'other']?.color ?? TRANSPORT_CONFIG.other.color
}

export function itemTitle(it: DraftItem): string {
  const p = it.proposal?.data as Record<string, unknown> | undefined
  if (it.match) return it.match.name
  if (it.kind === 'move') {
    if (p) {
      const from = typeof p.from === 'object' ? (p.from as Place)?.city : p.from
      const to = typeof p.to === 'object' ? (p.to as Place)?.city : p.to
      return `${from || 'Start'} → ${to || 'Cel'}`
    }
    return `${placeLabel(it.fromPlace, 'Start')} → ${placeLabel(it.toPlace, 'Cel')}`
  }
  if (p?.name) return String(p.name)
  return placeLabel(it.place, it.kind === 'stay' ? 'Nocleg' : 'Postój')
}

/** Which proposal entities a movement may be switched between in the review. */
export const MOVE_ENTITIES: ProposalEntity[] = ['otherTransport', 'carTrip', 'flight']
