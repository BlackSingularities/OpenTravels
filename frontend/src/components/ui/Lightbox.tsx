import { useEffect, useCallback } from 'react'
import { MapContainer, TileLayer, CircleMarker } from 'react-leaflet'
import {
  X, Camera, Aperture, Timer, Gauge, ChevronLeft, ChevronRight,
  MapPin, Calendar, Tag, Route, Image as ImageIcon,
} from 'lucide-react'
import { useUIStore } from '../../stores/uiStore'
import { useQuery } from '@tanstack/react-query'
import { photosApi } from '../../api/index'
import { queryKeys } from '../../config/queryKeys'
import { imgUrl } from '../../utils/imageUrl'
import { formatDate } from '../../utils/formatters'
import { useMapTiles } from '../../hooks/useMapTiles'
// Coordinates arrive as "lat,lng" (older uploads) or [lat, lng] (bulk edits,
// NAS library) — the shared parser accepts both.
import { parseCoordinates } from '../../utils/photoCoords'

function DetailRow({ icon, label, value }: { icon: React.ReactNode; label: string; value?: React.ReactNode }) {
  if (value == null || value === '') return null
  return (
    <div className="photo-lightbox-detail-row">
      <div className="photo-lightbox-detail-label">{icon}{label}</div>
      <div className="photo-lightbox-detail-value">{value}</div>
    </div>
  )
}

function PhotoLightboxMap({ coordinates }: { coordinates: [number, number] }) {
  const provider = useMapTiles()
  const providerKey = provider.key

  return (
    <MapContainer
      center={coordinates}
      zoom={13}
      className="photo-lightbox-map-leaflet"
      zoomControl={false}
      attributionControl={false}
      scrollWheelZoom={false}
    >
      <TileLayer key={providerKey} url={provider.url} attribution={provider.attribution} />
      <CircleMarker
        center={coordinates}
        radius={8}
        color="white"
        fillColor="#3b82f6"
        fillOpacity={1}
        weight={3}
      />
    </MapContainer>
  )
}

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
  const currentIndex = lightboxPhotoIds.indexOf(lightboxPhotoId)
  const parsed = parseCoordinates(photo?.coordinates)
  const coordinates = parsed && parsed.every(Number.isFinite) ? parsed : null
  const cameraParams = [
    photo?.camera && { icon: <Camera size={13} />, label: 'Aparat', value: photo.camera },
    photo?.lens && { icon: <ImageIcon size={13} />, label: 'Obiektyw', value: photo.lens },
    photo?.focalLength && { icon: <Route size={13} />, label: 'Ogniskowa', value: photo.focalLength },
    photo?.aperture && { icon: <Aperture size={13} />, label: 'Przysłona', value: photo.aperture },
    photo?.shutterSpeed && { icon: <Timer size={13} />, label: 'Czas', value: photo.shutterSpeed },
    photo?.iso && { icon: <Gauge size={13} />, label: 'ISO', value: photo.iso },
  ].filter(Boolean) as Array<{ icon: React.ReactNode; label: string; value: React.ReactNode }>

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
            <div className="photo-lightbox-stage">
              {photo.mediaType === 'video' ? (
                <video
                  src={imgUrl(photo.imagePath)}
                  className="photo-lightbox-image"
                  controls
                  autoPlay
                  playsInline
                />
              ) : (
                <img
                  src={imgUrl(photo.imagePath)}
                  alt={photo.description || photo.filename}
                  className="photo-lightbox-image"
                />
              )}
            </div>
            <aside className="photo-lightbox-sidebar">
              <div className="photo-lightbox-sidebar-header">
                <span className="photo-lightbox-sidebar-kicker">{photo.mediaType === 'video' ? 'Wideo' : 'Zdjęcie'}</span>
                <strong>{currentIndex >= 0 ? `${currentIndex + 1} / ${lightboxPhotoIds.length}` : photo.filename}</strong>
              </div>

              {photo.description && (
                <div className="photo-lightbox-description">
                  {photo.description}
                </div>
              )}

              {coordinates ? (
                <div className="photo-lightbox-map">
                  <PhotoLightboxMap coordinates={coordinates} />
                </div>
              ) : photo.location ? (
                <div className="photo-lightbox-map-placeholder">
                  <MapPin size={18} />
                  Brak współrzędnych mapy
                </div>
              ) : null}

              <div className="photo-lightbox-details">
                <DetailRow icon={<MapPin size={13} />} label="Lokalizacja" value={photo.location} />
                <DetailRow icon={<Calendar size={13} />} label="Data" value={photo.date ? `${formatDate(photo.date)}${photo.time ? `, ${photo.time}` : ''}` : null} />
                {photo.source === 'library' && (
                  <DetailRow icon={<ImageIcon size={13} />} label="Źródło" value={`Biblioteka NAS${photo.camera ? ` · ${photo.camera}` : ''}`} />
                )}
                <DetailRow icon={<Route size={13} />} label="Współrzędne" value={coordinates ? `${coordinates[0].toFixed(5)}, ${coordinates[1].toFixed(5)}` : null} />
                <DetailRow icon={<ImageIcon size={13} />} label="Plik" value={photo.filename} />
              </div>

              {cameraParams.length > 0 && (
                <div className="photo-lightbox-section">
                  <div className="photo-lightbox-section-title">Parametry</div>
                  <div className="photo-lightbox-params">
                    {cameraParams.map(param => (
                      <div key={param.label} className="photo-lightbox-param">
                        <span>{param.icon}{param.label}</span>
                        <strong>{param.value}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {photo.tags && photo.tags.length > 0 && (
                <div className="photo-lightbox-section">
                  <div className="photo-lightbox-section-title">Tagi</div>
                  <div className="photo-lightbox-tags">
                    {photo.tags.map((tag: string) => (
                      <span key={tag}><Tag size={11} />{tag}</span>
                    ))}
                  </div>
                </div>
              )}
            </aside>
          </>
        )}
      </div>
    </div>
  )
}
