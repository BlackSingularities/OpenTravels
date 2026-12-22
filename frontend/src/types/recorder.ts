export type RecordingStatus = 'recording' | 'stopped' | 'analyzed' | 'applied'
export type ProposalEntity = 'accommodation' | 'activity' | 'flight' | 'carTrip' | 'otherTransport'
export type SegmentKind = 'stay' | 'visit' | 'stop' | 'move'

export interface RecordingStats {
  pointCount: number
  firstAt: number | null
  lastAt: number | null
  lastPoint: [number, number] | null
}

export interface Place {
  name?: string | null
  city?: string | null
  country?: string | null
  address?: string | null
}

export interface RecordingNote {
  id: string
  t: number
  lat?: number | null
  lon?: number | null
  text: string
  kind?: 'voice' | 'text'
}

export interface DraftMatch {
  entity: ProposalEntity
  id: string
  name: string
  action: 'link' | 'update' | 'attachTrack'
  changes: Record<string, unknown>
}

export interface DraftItem {
  key: string
  index: number
  kind: SegmentKind
  start: number
  end: number
  startLocal: string
  endLocal: string
  durationMin: number
  pointCount: number
  // stays / visits
  center?: [number, number]
  night?: boolean
  stayGroup?: string
  groupLead?: boolean
  groupLeadKey?: string
  groupNights?: number
  place?: Place | null
  // moves
  mode?: string
  modeConfidence?: number
  aiMode?: boolean
  distanceKm?: number
  avgKmh?: number
  p85Kmh?: number
  maxKmh?: number
  fromCoord?: [number, number]
  toCoord?: [number, number]
  fromPlace?: Place | null
  toPlace?: Place | null
  sources?: string[]
  // shared
  title?: string
  aiNote?: string
  match?: DraftMatch | null
  proposal?: { entity: ProposalEntity; data: Record<string, unknown> } | null
  accepted: boolean
  noteIds: string[]
  photoIds: string[]
  applied?: { entity: string; id: string; action: string } | null
  /** a leg joined through technical stops: how many stops it swallowed, and its parts */
  stopsInside?: number
  mergedFrom?: DraftItem[]
}

export interface DraftExtra {
  key: string
  entity: 'purchase' | 'activity'
  afterKey: string | null
  noteIds: string[]
  data: Record<string, unknown>
  accepted: boolean
  applied?: { id: string } | null
}

export interface DraftGeotag {
  photoId: string
  coordinates: [number, number]
  itemKey: string
  url?: string
  date?: string
  applied?: boolean
}

export interface RecordingDraft {
  generatedAt: string
  usedAi: boolean
  model: string | null
  items: DraftItem[]
  extras: DraftExtra[]
  geotags: DraftGeotag[]
  looseNotes: string[]
  remarks: string[]
  summary: {
    segments: number
    proposed: number
    byEntity: Record<string, number>
    updates: number
    linked: number
    extras: number
    geotags: number
    distanceKm: number
    days: string[]
  }
}

export interface RecordingImport {
  filename: string
  source: 'gpx' | 'csv'
  from: number
  to: number
  points: number
  replaced: number
  at: string
}

export interface Recording {
  id: string
  name: string | null
  travelId: string | null
  /** The trip was recognised from the dates of the track, nobody picked it. */
  travelAuto?: boolean
  status: RecordingStatus
  startedAt: string
  endedAt?: string | null
  device?: string | null
  mode?: string | null
  notes?: RecordingNote[]
  photoIds?: string[]
  imports?: RecordingImport[]
  /** Signed thumbnails for every photo the draft references (GET only). */
  photos?: Record<string, { thumb?: string; image?: string; date?: string }>
  draft?: RecordingDraft | null
  stats: RecordingStats
  noteCount?: number
  draftSummary?: RecordingDraft['summary'] | null
  draftGeneratedAt?: string | null
  appliedAt?: string | null
  updatedAt?: string
}

/** [lat, lon, epochSeconds, 0 = phone | 1 = imported] */
export type TrackPoint = [number, number, number, number]

export interface ApplyResult {
  ok: boolean
  travelId: string
  created: Array<{ kind: string; id: string; action: string; name?: string }>
  errors: string[]
}
