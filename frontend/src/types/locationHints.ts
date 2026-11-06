/** `POST /api/photos/location-hints` — see backend services/photo_location_hints.py. */
export type LocationHintKind =
  | 'recorder' | 'flight' | 'transport' | 'car' | 'stay' | 'activity' | 'purchase' | 'timeline' | 'photo'

export interface LocationHint {
  kind: LocationHintKind
  kindLabel: string
  title: string
  detail: string
  coordinates: [number, number]
  /** Local wall time at the hint's place ("2025-07-30T00:10") or a bare day. */
  at: string | null
  timezone: string | null
  span: string | null
  /** Minutes from the photo's moment (negative = before). */
  deltaMinutes: number | null
  travelId: string | null
  ref: string | null
  score: number
  count?: number
  thumbnailPath?: string | null
}

export interface LocationHintsResponse {
  moment: {
    utc: string
    camera: string
    cameraZone: string
    local: string | null
    localZone: string | null
    dayOnly: boolean
    spreadMinutes: number
  } | null
  photos: { id: string; filename: string; source: string; clock: string; cameraTime: string; utc: string | null; dayOnly: boolean }[]
  hints: LocationHint[]
  note?: string
}
