import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { photosApi } from '../../api'
import { imgUrl } from '../../utils/imageUrl'
import { useUIStore } from '../../stores/uiStore'
import QueuedImage from '../ui/QueuedImage'
import VideoMark from '../ui/VideoMark'
import type { Photo } from '../../types'
import { t } from '../../i18n'

/** A record's photo list holds photo ids (uploads, NAS `lib:…`) and, in older
 *  records, plain image paths. */
const isPath = (ref: string) => ref.startsWith('/') || /^https?:/.test(ref)

/**
 * The photos a record points at, in its order: ids are looked up in `known`
 * (the photos a view already has) and the rest fetched once by id — a photo of
 * another trip or a NAS frame outside the trip's list still shows. Ids that no
 * longer exist are dropped, never drawn as empty frames. Paths come back apart.
 */
export function useRecordPhotos(refs?: unknown[] | null, known?: Map<string, Photo>) {
  const list = useMemo(() => (refs ?? []).filter((r): r is string => typeof r === 'string' && !!r), [refs])
  const missing = useMemo(() => list.filter(r => !isPath(r) && !known?.has(r)), [list, known])
  const q = useQuery<Photo[]>({
    queryKey: ['photos', 'by-ids', missing],
    queryFn: () => photosApi.byIds(missing),
    enabled: missing.length > 0,
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
  return useMemo(() => {
    const fetched = new Map((q.data ?? []).map(p => [p.id, p]))
    const photos: Photo[] = []
    const paths: string[] = []
    for (const ref of list) {
      if (isPath(ref)) { paths.push(ref); continue }
      const p = known?.get(ref) ?? fetched.get(ref)
      if (p) photos.push(p)
    }
    return { photos, paths, loading: q.isLoading && missing.length > 0 }
  }, [list, known, q.data, q.isLoading, missing.length])
}

const GRID_MAX = 12

/** The record's photos as small tiles in its detail modal; a click opens the viewer over the modal. */
export function RecordPhotoGrid({ refs, known, title = t('Zdjęcia') }: {
  refs?: unknown[] | null; known?: Map<string, Photo>; title?: string
}) {
  const { photos, loading } = useRecordPhotos(refs, known)
  const openLightbox = useUIStore(s => s.openLightbox)
  if (!photos.length) return loading ? <div className="expense-modal-section record-photos-loading" aria-busy="true" /> : null
  const ids = photos.map(p => p.id)
  return (
    <div className="expense-modal-section">
      <div className="record-photos-head">{title} <span className="num">{photos.length}</span></div>
      <div className="activity-modal-photos record-photos">
        {photos.slice(0, GRID_MAX).map((p, i) => (
          <button key={p.id} type="button" className="activity-modal-photo" onClick={() => openLightbox(p.id, ids)}
            title={p.description || p.location || p.filename || undefined}>
            <QueuedImage src={imgUrl(p.thumbnailPath || p.imagePath)} alt="" decoding="async" />
            <VideoMark photo={p} compact />
            {i === GRID_MAX - 1 && photos.length > GRID_MAX && <span className="record-photos-more">+{photos.length - GRID_MAX}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}
