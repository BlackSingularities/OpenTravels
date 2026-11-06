import { useState, useEffect, useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Image as ImageIcon, Play, Video, X, AlertTriangle, MapPinOff } from 'lucide-react'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { queryKeys } from '../../config/queryKeys'
import { useAuthStore } from '../../stores/authStore'
import type { Photo } from '../../types'
import MediaImage from '../../components/ui/MediaImage'
import { isImageFile } from '../../utils/fileType'
import { extractExif } from '../../utils/exif'
import { hasCoordinates } from '../../utils/photoCoords'
import PhotoMetaModal, { photoSrc } from '../../components/photos/PhotoMetaModal'

interface StepPhotosProps {
  travelId: string
}

interface UploadingPhoto {
  id: string
  name: string
  preview: string
  status: 'uploading' | 'done' | 'error'
  kind: 'photo' | 'video'
  errorMessage?: string
}

function uploadErrorMessage(err: unknown): string {
  const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
  if (typeof detail === 'string' && detail) return detail
  const message = (err as { message?: string })?.message
  return message || 'Nieznany błąd wgrywania'
}

// --- Main component ---
export default function StepPhotos({ travelId }: StepPhotosProps) {
  const queryClient = useQueryClient()
  const { isAdmin } = useAuthStore()
  const [photos, setPhotos] = useState<Photo[]>([])
  const [uploading, setUploading] = useState<UploadingPhoto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [videoDragOver, setVideoDragOver] = useState(false)
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)

  const loadPhotos = useCallback(async () => {
    try {
      const data = await travelsApi.photos(travelId)
      setPhotos(Array.isArray(data) ? data : (data as { items?: Photo[] }).items ?? [])
    } catch {
      setPhotos([])
    } finally {
      setLoading(false)
    }
  }, [travelId])

  useEffect(() => { loadPhotos() }, [loadPhotos])

  const uploadFiles = async (files: FileList | File[], kind: 'photo' | 'video' = 'photo') => {
    const fileArray = Array.from(files).filter(f => kind === 'video' ? f.type.startsWith('video/') : isImageFile(f))
    if (fileArray.length === 0) return

    const newUploading: UploadingPhoto[] = fileArray.map((f, i) => ({
      id: `${Date.now()}-${i}`,
      name: f.name,
      preview: URL.createObjectURL(f),
      status: 'uploading' as const,
      kind,
    }))

    setUploading(prev => [...prev, ...newUploading])
    setError(null)

    let failedCount = 0
    await Promise.all(
      fileArray.map(async (file, i) => {
        const uid = newUploading[i].id
        try {
          if (kind === 'video') {
            await editorApi.uploadVideo(travelId, file)
          } else {
            // Extract EXIF before upload
            const exif = await extractExif(file)
            await editorApi.uploadPhoto(travelId, file, exif as Record<string, unknown>)
          }
          setUploading(prev => prev.map(p => p.id === uid ? { ...p, status: 'done' as const } : p))
        } catch (err) {
          failedCount += 1
          setUploading(prev => prev.map(p => p.id === uid ? { ...p, status: 'error' as const, errorMessage: uploadErrorMessage(err) } : p))
        }
      })
    )

    await loadPhotos()
    void queryClient.invalidateQueries({ queryKey: queryKeys.travels.photos(travelId) })
    void queryClient.invalidateQueries({ queryKey: ['photos'] })
    // Drop only the successful placeholders — the real photo now renders from
    // `photos` below. Failed ones stay visible (with their error) until the
    // user dismisses them, instead of silently vanishing with no explanation.
    setUploading(prev => prev.filter(p => p.status !== 'done'))
    if (failedCount > 0) {
      setError(`Nie udało się wgrać ${failedCount} z ${fileArray.length} ${fileArray.length === 1 ? 'pliku' : 'plików'} — najedź na czerwoną miniaturę, żeby zobaczyć powód.`)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files.length > 0) uploadFiles(e.dataTransfer.files, 'photo')
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      uploadFiles(e.target.files, 'photo')
      e.target.value = ''
    }
  }

  const handleVideoDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setVideoDragOver(false)
    if (e.dataTransfer.files.length > 0) uploadFiles(e.dataTransfer.files, 'video')
  }

  const handleVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      uploadFiles(e.target.files, 'video')
      e.target.value = ''
    }
  }

  const handleDelete = async (photo: Photo) => {
    if (!(await confirm(photo.mediaType === 'video' ? 'Usunąć to wideo?' : 'Usunąć to zdjęcie?'))) return
    try {
      await editorApi.deletePhoto(photo.id)
      setPhotos(prev => prev.filter(p => p.id !== photo.id))
      if (editingPhotoId === photo.id) setEditingPhotoId(null)
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.photos(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['photos'] })
    } catch {
      setError('Błąd podczas usuwania zdjęcia.')
    }
  }

  const handleMetaSaved = (updated: Photo) => {
    setPhotos(prev => prev.map(p => p.id === updated.id ? updated : p))
    void queryClient.invalidateQueries({ queryKey: queryKeys.travels.photos(travelId) })
    void queryClient.invalidateQueries({ queryKey: ['photos'] })
  }

  const editingPhoto = photos.find(p => p.id === editingPhotoId) ?? null
  const uploadingCount = uploading.filter(u => u.status === 'uploading').length

  return (
    <div>
      {/* Drop zone */}
      <div
        className={`photo-drop-zone${dragOver ? ' drag-over' : ''}`}
        onDrop={handleDrop}
        onDragOver={e => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onClick={() => fileInputRef.current?.click()}
        style={{ cursor: 'pointer' }}
      >
        <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}></div>
        Przeciągnij zdjęcia tutaj lub{' '}
        <span style={{ color: 'var(--accent-primary)', textDecoration: 'underline' }}>kliknij aby wybrać</span>
        <input ref={fileInputRef} type="file" multiple accept="image/*" hidden onChange={handleFileChange} />
      </div>

      {isAdmin && (
        <div
          className={`photo-drop-zone video-drop-zone${videoDragOver ? ' drag-over' : ''}`}
          onDrop={handleVideoDrop}
          onDragOver={e => { e.preventDefault(); setVideoDragOver(true) }}
          onDragLeave={() => setVideoDragOver(false)}
          onClick={() => videoInputRef.current?.click()}
          style={{ cursor: 'pointer', marginTop: '0.75rem' }}
        >
          <Video size={20} style={{ marginBottom: '0.35rem' }} />
          {' '}Przeciągnij wideo (max 100 MB) tutaj lub{' '}
          <span style={{ color: 'var(--accent-primary)', textDecoration: 'underline' }}>kliknij aby wybrać</span>
          <small style={{ display: 'block', marginTop: '0.25rem', color: 'var(--text-tertiary)' }}>Widoczne tylko dla administratora — dodawanie wideo jest ograniczone do Twojego konta</small>
          <input ref={videoInputRef} type="file" multiple accept="video/*" hidden onChange={handleVideoFileChange} />
        </div>
      )}

      {uploadingCount > 0 && (
        <div className="upload-progress">
          Wgrywanie {uploading.length - uploadingCount}/{uploading.length}...
        </div>
      )}

      {error && <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem', marginTop: '0.5rem' }}>{error}</div>}

      {/* Photo grid */}
      {!loading && (
        <div className="photos-upload-grid">
          {/* Uploading placeholders */}
          {uploading.map(u => (
            <div key={u.id} className="photo-thumb" title={u.status === 'error' ? u.errorMessage : undefined}>
              {u.kind === 'video'
                ? <video src={u.preview} muted playsInline preload="metadata" />
                : <img src={u.preview} alt={u.name} />}
              <div className="photo-thumb-status" style={u.status === 'error' ? { background: 'rgba(185,28,28,0.55)' } : undefined}>
                {u.status === 'uploading' && (
                  <div style={{ width: 24, height: 24, border: '3px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                )}
                {u.status === 'error' && (
                  <>
                    <AlertTriangle size={22} color="#fff" />
                    <button
                      type="button"
                      onClick={() => setUploading(prev => prev.filter(p => p.id !== u.id))}
                      style={{
                        position: 'absolute', top: 4, right: 4, width: 20, height: 20,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        background: 'rgba(0,0,0,0.4)', border: 'none', borderRadius: '50%',
                        color: '#fff', cursor: 'pointer',
                      }}
                      title="Odrzuć"
                    >
                      <X size={12} />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}

          {/* Saved photos & videos */}
          {photos.map(photo => {
            const isVideo = photo.mediaType === 'video'
            return (
              <div
                key={photo.id}
                className="photo-thumb"
                role="button"
                tabIndex={0}
                onClick={() => setEditingPhotoId(photo.id)}
                onKeyDown={e => { if (e.key === 'Enter') setEditingPhotoId(photo.id) }}
                style={{ cursor: 'pointer' }}
                title={isVideo ? 'Kliknij, aby edytować metadane wideo' : 'Kliknij, aby edytować metadane'}
              >
                {isVideo ? (
                  <video
                    src={photoSrc(photo)}
                    muted
                    playsInline
                    preload="metadata"
                  />
                ) : (
                  <MediaImage
                    sources={[photo.thumbnailPath, photo.imagePath, (photo as Photo & { url?: string }).url]}
                    alt={photo.filename}
                    loading="lazy"
                    fallback={<div className="photo-thumb-missing"><ImageIcon size={24} /></div>}
                  />
                )}

                {/* Video badge */}
                {isVideo && (
                  <div style={{
                    position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: '#fff', textShadow: '0 1px 6px rgba(0,0,0,0.6)', pointerEvents: 'none',
                  }}>
                    <Play size={22} fill="white" />
                  </div>
                )}

                {/* Delete button — NAS frames are only linked, there is nothing to delete */}
                {photo.source !== 'library' && <button
                  className="photo-thumb-delete"
                  type="button"
                  onClick={e => { e.stopPropagation(); handleDelete(photo) }}
                  title="Usuń"
                ><X size={12} /></button>}

                {/* EXIF badge */}
                {!isVideo && photo.camera && (
                  <div style={{
                    position: 'absolute', top: 4, left: 4,
                    background: 'rgba(0,0,0,0.6)', color: '#fff',
                    borderRadius: 4, fontSize: '0.6rem', padding: '1px 4px',
                    maxWidth: '80%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {photo.camera}
                  </div>
                )}

                {/* No-GPS badge */}
                {!isVideo && !hasCoordinates(photo) && (
                  <div
                    title="Brak współrzędnych GPS"
                    style={{
                      position: 'absolute', bottom: 4, left: 4,
                      background: 'rgba(0,0,0,0.6)', color: '#fff',
                      borderRadius: 4, padding: '2px 3px', display: 'flex',
                    }}
                  >
                    <MapPinOff size={12} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {editingPhoto && (
        <PhotoMetaModal
          photo={editingPhoto}
          onSaved={handleMetaSaved}
          onClose={() => setEditingPhotoId(null)}
        />
      )}

      {!loading && photos.length === 0 && uploading.length === 0 && (
        <div className="empty-state" style={{ marginTop: '1rem' }}>
          Brak zdjęć. Dodaj zdjęcia z podróży!
        </div>
      )}
    </div>
  )
}
