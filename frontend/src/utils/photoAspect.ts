import type { Photo } from '../types'

/** Fallback for frames whose size is unknown (older uploads) — a landscape
 *  frame is by far the most common case. */
const DEFAULT_ASPECT = 4 / 3

/**
 * Width ÷ height of a photo, as displayed. The server reports the size already
 * corrected for EXIF rotation (NAS library) or as stored (uploads).
 */
export function photoAspect(photo: Pick<Photo, 'width' | 'height'>): number {
  const w = Number(photo.width)
  const h = Number(photo.height)
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
    // clamp extreme panoramas so one tile never becomes a sliver
    return Math.min(3, Math.max(0.4, w / h))
  }
  return DEFAULT_ASPECT
}

/** The real proportion when the size is known, otherwise null (let the image
 *  define its own height once loaded). */
export function knownAspect(photo: Pick<Photo, 'width' | 'height'>): number | null {
  const w = Number(photo.width)
  const h = Number(photo.height)
  return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? photoAspect(photo) : null
}

/**
 * Split photos into `count` columns, each photo into the currently shortest
 * column — the classic masonry fill. Column height is the sum of 1/aspect
 * (tile height at unit width), so the columns end up roughly level while every
 * photo keeps its own proportions.
 */
export function masonryColumns<T extends Pick<Photo, 'width' | 'height'>>(photos: T[], count: number): T[][] {
  const n = Math.max(1, Math.min(count, photos.length || 1))
  const cols: T[][] = Array.from({ length: n }, () => [])
  const heights = new Array<number>(n).fill(0)
  for (const photo of photos) {
    let best = 0
    for (let i = 1; i < n; i++) if (heights[i] < heights[best] - 1e-6) best = i
    cols[best].push(photo)
    heights[best] += 1 / photoAspect(photo)
  }
  return cols
}
