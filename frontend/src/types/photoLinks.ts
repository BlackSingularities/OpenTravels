/** GET /api/photos/{id}/links — see backend services/photo_links.py. */
export type PhotoLinkKind = 'flight' | 'carTrip' | 'transport' | 'activity' | 'purchase' | 'stay'

export interface PhotoLinkRef { kind: PhotoLinkKind; id: string; travelId?: string }

export interface PhotoLinkCandidate extends PhotoLinkRef {
  title: string
  detail: string
  /** local start, "YYYY-MM-DDTHH:MM" (or just the day) */
  at: string
  /** local end time "HH:MM" for legs and timed activities */
  until: string | null
  inProgress: boolean
  /** start/end minus the photo's moment; null when only the day is known */
  deltaMinutes: number | null
  /** close to the photo's moment (the default suggestions); false = found in the trip by name */
  near?: boolean
  /** activity hours after linking, when they miss the photo's moment */
  stretch?: { time?: string; endTime?: string } | null
  /** where the record puts the photo: its own place, or the leg's point at the photo's moment */
  place?: PhotoLinkPlace | null
}

export interface PhotoLinkPlace {
  coordinates: [number, number]
  location: string
  source: PhotoLinkKind
  detail: string
}

/** GET /api/photos/link-suggestions — unlinked photos of a trip with their likely records. */
export interface PhotoLinkSuggestion {
  photo: {
    id: string; source?: string; filename?: string; thumbnailPath?: string; mediaType?: string; duration?: number
    at: string; coordinates?: [number, number] | null; location?: string | null
  }
  options: PhotoLinkCandidate[]
}

/** A record the photo is tied to, as the viewer shows it (its own local times). */
export interface PhotoLinkedRecord extends Omit<PhotoLinkRef, 'travelId'> {
  title: string
  detail: string
  at: string
  until: string | null
  travelId: string | null
  travelName: string | null
  /** the record itself, for its detail modal */
  record: Record<string, unknown>
}

export interface PhotoLinks { linked: PhotoLinkRef[]; records?: PhotoLinkedRecord[]; candidates: PhotoLinkCandidate[] }
