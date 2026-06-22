import { useEffect, useCallback } from 'react'
import { X, Camera, Aperture, Timer, Gauge, ChevronLeft, ChevronRight, MapPin } from 'lucide-react'
import { useUIStore } from '../../stores/uiStore'
import { useQuery } from '@tanstack/react-query'
import { photosApi } from '../../api/index'
import { queryKeys } from '../../config/queryKeys'
import { imgUrl } from '../../utils/imageUrl'

export default function Lightbox() {
  const {
    lightboxPhotoId,
    lightboxPhotoIds,
    closeLightbox,
    showNextPhoto,
    showPreviousPhoto,
  } = useUIStore()
  const { data: photo } = useQuery({
    queryKey: queryKeys.photos.detail(lightboxPhotoId ?? ''),
    queryFn: () => photosApi.get(lightboxPhotoId!),
    enabled: !!lightboxPhotoId,
  })

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') closeLightbox()
    if (e.key === 'ArrowRight') showNextPhoto()
    if (e.key === 'ArrowLeft') showPreviousPhoto()
  }, [closeLightbox, showNextPhoto, showPreviousPhoto])

  useEffect(() => {
    if (lightboxPhotoId) {
      document.addEventListener('keydown', handleKeyDown)
      document.body.style.overflow = 'hidden'
    }
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = ''
    }
  }, [lightboxPhotoId, handleKeyDown])

  if (!lightboxPhotoId) return null

  const hasNavigation = lightboxPhotoIds.length > 1

  return (
    <div
      className="photo-lightbox"
      onClick={closeLightbox}
    >
      <button
        className="photo-lightbox-close"
        onClick={closeLightbox}
        type="button"
        title="Zamknij"
      >
        <X size={20} />
      </button>

      {hasNavigation && (
        <>
          <button className="photo-lightbox-nav photo-lightbox-prev" type="button" onClick={(e) => { e.stopPropagation(); showPreviousPhoto() }} title="Poprzednie zdjęcie">
            <ChevronLeft size={28} />
          </button>
          <button className="photo-lightbox-nav photo-lightbox-next" type="button" onClick={(e) => { e.stopPropagation(); showNextPhoto() }} title="Następne zdjęcie">
            <ChevronRight size={28} />
          </button>
        </>
      )}

      <div className="photo-lightbox-content" onClick={(e) => e.stopPropagation()}>
        {photo && (
          <>
            <img
              src={imgUrl(photo.imagePath)}
              alt={photo.description || photo.filename}
              className="photo-lightbox-image"
            />
            <div className="photo-lightbox-info">
              {photo.description && (
                <p className="photo-lightbox-title">{photo.description}</p>
              )}
              {photo.location && (
                <p className="photo-lightbox-location"><MapPin size={13} />{photo.location}</p>
              )}
              {(photo.camera || photo.aperture || photo.shutterSpeed || photo.iso) && (
                <div className="photo-lightbox-meta">
                  {photo.camera && (
                    <span>
                      <Camera size={13} />
                      {photo.camera}
                    </span>
                  )}
                  {photo.aperture && (
                    <span>
                      <Aperture size={13} />
                      {photo.aperture}
                    </span>
                  )}
                  {photo.shutterSpeed && (
                    <span>
                      <Timer size={13} />
                      {photo.shutterSpeed}
                    </span>
                  )}
                  {photo.iso && (
                    <span>
                      <Gauge size={13} />
                      ISO {photo.iso}
                    </span>
                  )}
                  {photo.focalLength && (
                    <span>{photo.focalLength}</span>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
