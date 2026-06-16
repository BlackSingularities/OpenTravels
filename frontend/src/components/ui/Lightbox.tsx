import { useEffect, useCallback } from 'react'
import { X, Camera, Aperture, Timer, Gauge } from 'lucide-react'
import { useUIStore } from '../../stores/uiStore'
import { useQuery } from '@tanstack/react-query'
import { photosApi } from '../../api/index'
import { queryKeys } from '../../config/queryKeys'
import { imgUrl } from '../../utils/imageUrl'

export default function Lightbox() {
  const { lightboxPhotoId, closeLightbox } = useUIStore()
  const { data: photo } = useQuery({
    queryKey: queryKeys.photos.detail(lightboxPhotoId ?? ''),
    queryFn: () => photosApi.get(lightboxPhotoId!),
    enabled: !!lightboxPhotoId,
  })

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') closeLightbox()
  }, [closeLightbox])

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/95"
      onClick={closeLightbox}
    >
      <button
        className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors z-10"
        onClick={closeLightbox}
      >
        <X size={20} />
      </button>

      <div
        className="relative max-w-6xl max-h-[90vh] flex flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        {photo && (
          <>
            <img
              src={imgUrl(photo.imagePath)}
              alt={photo.description || photo.filename}
              className="max-h-[80vh] max-w-full object-contain rounded-xl"
            />
            <div className="mt-3 w-full px-2">
              {photo.description && (
                <p className="text-white text-sm text-center mb-2">{photo.description}</p>
              )}
              {photo.location && (
                <p className="text-gray-400 text-xs text-center mb-2">{photo.location}</p>
              )}
              {(photo.camera || photo.aperture || photo.shutterSpeed || photo.iso) && (
                <div className="flex flex-wrap justify-center gap-3">
                  {photo.camera && (
                    <span className="flex items-center gap-1.5 text-xs text-gray-300">
                      <Camera size={13} />
                      {photo.camera}
                    </span>
                  )}
                  {photo.aperture && (
                    <span className="flex items-center gap-1.5 text-xs text-gray-300">
                      <Aperture size={13} />
                      {photo.aperture}
                    </span>
                  )}
                  {photo.shutterSpeed && (
                    <span className="flex items-center gap-1.5 text-xs text-gray-300">
                      <Timer size={13} />
                      {photo.shutterSpeed}
                    </span>
                  )}
                  {photo.iso && (
                    <span className="flex items-center gap-1.5 text-xs text-gray-300">
                      <Gauge size={13} />
                      ISO {photo.iso}
                    </span>
                  )}
                  {photo.focalLength && (
                    <span className="text-xs text-gray-300">{photo.focalLength}</span>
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
