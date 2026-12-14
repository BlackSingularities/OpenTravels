/** `GET /api/photos/{id}/nearby-gps` — see backend services/photo_location_hints.py::nearby_gps_photos. */
export interface NearbyGpsPhoto {
  id: string
  source: 'upload' | 'library' | string
  filename: string | null
  location: string | null
  coordinates: [number, number]
  gpsSource: 'exif' | 'manual' | string | null
  /** Local wall time at that photo's place, as the server computed it. */
  at: string
  timezone: string | null
  /** Minutes from this photo's moment (negative = before), from the server. */
  deltaMinutes: number
  thumbnailPath: string | null
  travelId: string | null
}

export interface NearbyGpsResponse {
  moment: string | null
  minutes: number
  photos: NearbyGpsPhoto[]
  dayOnly: boolean
}
