import { Play } from '../icons/symbols'
import type { Photo } from '../../types'

/** A video uploaded to the app has no picture of its own: its tile plays the file
 *  (muted, first frame). NAS and Immich videos carry a rendered frame like photos. */
export const needsVideoTag = (p: Pick<Photo, 'mediaType' | 'thumbnailPath'>) => p.mediaType === 'video' && !p.thumbnailPath

export function clipLength(seconds?: number | null): string {
  if (!seconds || seconds < 0.5) return ''
  const s = Math.round(seconds)
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

/** The mark of a video on any tile of photos: play sign and length, bottom left. */
export default function VideoMark({ photo, compact = false }: { photo: Pick<Photo, 'mediaType' | 'duration'>; compact?: boolean }) {
  if (photo.mediaType !== 'video') return null
  const length = compact ? '' : clipLength(photo.duration)
  return (
    <span className={`video-mark${compact ? ' is-compact' : ''}`} aria-hidden="true">
      <Play size={compact ? 12 : 14} />{length && <span className="num">{length}</span>}
    </span>
  )
}
