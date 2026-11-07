import type { Photo } from '../types'

/**
 * Sort key for "when was it really taken": the API's `takenUtc` (camera clocks are Polish
 * time, phones local — backend services/photo_time.py), else the recorded wall time.
 * NAS frames keep their time inside `date` ("2025-07-24T19:04:00"), uploads in `time`.
 */
export function photoTimeKey(p: Pick<Photo, 'takenUtc' | 'date' | 'time'>): string {
  if (p.takenUtc) return p.takenUtc
  const d = String(p.date ?? '')
  return d.length > 10 ? d.replace(' ', 'T') : `${d}T${p.time ?? '12:00'}`
}

export const byTakenTime = <T extends Pick<Photo, 'takenUtc' | 'date' | 'time'>>(a: T, b: T) =>
  photoTimeKey(a).localeCompare(photoTimeKey(b))
