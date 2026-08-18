import { useState, useEffect, useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Image as ImageIcon, Play, Video, X, AlertTriangle, MapPinOff } from 'lucide-react'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { parseCoordInput } from '../../config/constants'
import { confirm } from '../../components/ui/confirm'
import { queryKeys } from '../../config/queryKeys'
import { useAuthStore } from '../../stores/authStore'
import type { Photo } from '../../types'
import LocationPicker from '../../components/ui/LocationPicker'
import EditorModal from '../../components/ui/EditorModal'
import { imgUrl } from '../../utils/imageUrl'
import MediaImage from '../../components/ui/MediaImage'
import { isImageFile } from '../../utils/fileType'

interface StepPhotosProps {
  travelId: string
}

/** Prefer the re-signed paths — the stored `url` may carry an expired signature. */
const photoSrc = (photo: Photo & { url?: string }) =>
  imgUrl(photo.thumbnailPath || photo.imagePath || photo.url)

// `coordinates` may be a "lat,lng" string or a [lat, lng] tuple (see types/index.ts
// `Coordinates`) — either counts as "has a location" here.
const hasCoordinates = (photo: Photo) =>
  Array.isArray(photo.coordinates) ? photo.coordinates.length === 2 : Boolean(photo.coordinates)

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

interface PhotoMetaForm {
  description: string
  date: string
  time: string
  location: string
  coordinates: string
  tags: string[]
  camera: string
  lens: string
  focalLength: string
  aperture: string
  shutterSpeed: string
  iso: string
  people: string[]
}

// --- EXIF extraction via exifr (lazy import to avoid blocking) ---
async function extractExif(file: File): Promise<Partial<PhotoMetaForm> & { coordinates?: string }> {
  try {
    const exifr = await import('exifr')
    const exif = await exifr.parse(file, {
      tiff: true, exif: true, gps: true,
      pick: ['DateTimeOriginal', 'Make', 'Model', 'LensModel', 'FocalLength',
             'FNumber', 'ExposureTime', 'ISO', 'latitude', 'longitude'],
    })
    if (!exif) return {}

    const result: Partial<PhotoMetaForm> & { coordinates?: string } = {}

    if (exif.DateTimeOriginal) {
      const d = new Date(exif.DateTimeOriginal)
      if (!isNaN(d.getTime())) {
        result.date = d.toISOString().slice(0, 10)
        result.time = d.toTimeString().slice(0, 5)
      }
    }
    if (exif.Make || exif.Model) {
      result.camera = [exif.Make, exif.Model].filter(Boolean).join(' ')
    }
    if (exif.LensModel) result.lens = String(exif.LensModel)
    if (exif.FocalLength) result.focalLength = `${Math.round(exif.FocalLength)}mm`
    if (exif.FNumber) result.aperture = `f/${exif.FNumber}`
    if (exif.ExposureTime) {
      const t = exif.ExposureTime as number
      result.shutterSpeed = t < 1 ? `1/${Math.round(1 / t)}` : `${t}s`
    }
    if (exif.ISO) result.iso = String(exif.ISO)
    const latitude = Number(exif.latitude)
    const longitude = Number(exif.longitude)
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      result.coordinates = `${latitude.toFixed(6)},${longitude.toFixed(6)}`
    }

    return result
  } catch {
    return {}
  }
}

// --- TagInput ---
function TagInput({
  label, values, onChange, placeholder,
}: {
  label: string; values: string[]; onChange: (v: string[]) => void; placeholder?: string
}) {
  const [input, setInput] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  const add = (v: string) => {
    const t = v.trim().replace(/,+$/, '').trim()
    if (t && !values.includes(t)) onChange([...values, t])
    setInput('')
  }
  return (
    <div className="field">
      <label>{label}</label>
      <div className="tag-input-container" onClick={() => ref.current?.focus()}>
        {values.map(tag => (
          <span key={tag} className="tag-item">
            {tag}
            <button type="button" onClick={() => onChange(values.filter(v => v !== tag))}><X size={11} /></button>
          </span>
        ))}
        <input
          ref={ref}
          className="tag-input-field"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(input) }
            else if (e.key === 'Backspace' && input === '' && values.length > 0) onChange(values.slice(0, -1))
          }}
          onBlur={() => { if (input.trim()) add(input) }}
          placeholder={values.length === 0 ? (placeholder ?? 'Wpisz i naciśnij Enter') : ''}
        />
      </div>
    </div>
  )
}

// --- Metadata editor modal ---
function PhotoMetaModal({
  photo,
  onSaved,
  onClose,
}: {
  photo: Photo
  onSaved: (updated: Photo) => void
  onClose: () => void
}) {
  const [form, setForm] = useState<PhotoMetaForm>({
    description: photo.description ?? '',
    date: photo.date ?? '',
    time: photo.time ?? '',
    location: photo.location ?? '',
    // `coordinates` is stored as either a "lat,lng" string or a [lat, lng]
    // tuple depending on how it was written (see types/index.ts `Coordinates`)
    // — LocationPicker only accepts a string, so normalize here like
    // StepAccommodation/EntityFieldsForm already do.
    coordinates: Array.isArray(photo.coordinates) ? photo.coordinates.join(',') : (photo.coordinates ?? ''),
    // Legacy/imported records have occasionally stored these as a single
    // string instead of an array — TagInput.map() would crash on render.
    tags: Array.isArray(photo.tags) ? photo.tags : [],
    camera: photo.camera ?? '',
    lens: photo.lens ?? '',
    focalLength: photo.focalLength ?? '',
    aperture: photo.aperture ?? '',
    shutterSpeed: photo.shutterSpeed ?? '',
    iso: photo.iso != null ? String(photo.iso) : '',
    people: Array.isArray(photo.people) ? photo.people : [],
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = <K extends keyof PhotoMetaForm>(k: K, v: PhotoMetaForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const isVideo = photo.mediaType === 'video'
  const imgSrc = photoSrc(photo)

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    // Only the edited metadata — spreading the whole GET-returned photo would
    // push freshly signed imagePath/thumbnailPath values back into the blob.
    const patch = {
      description: form.description || undefined,
      date: form.date || undefined,
      time: form.time || undefined,
      location: form.location || undefined,
      coordinates: parseCoordInput(form.coordinates),
      tags: form.tags.length ? form.tags : undefined,
      camera: form.camera || undefined,
      lens: form.lens || undefined,
      focalLength: form.focalLength || undefined,
      aperture: form.aperture || undefined,
      shutterSpeed: form.shutterSpeed || undefined,
      iso: form.iso ? parseInt(form.iso) : undefined,
      people: form.people.length ? form.people : undefined,
    }
    try {
      await editorApi.updatePhoto(photo.id, patch as Record<string, unknown>)
      onSaved({ ...photo, ...patch } as Photo)
      onClose()
    } catch {
      setError('Błąd zapisu.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <EditorModal
      title={isVideo ? 'Metadane wideo' : 'Metadane zdjęcia'}
      subtitle={photo.filename || photo.id}
      icon={isVideo
        ? <Video size={22} />
        : (imgSrc ? <MediaImage sources={[photo.thumbnailPath, photo.imagePath, (photo as Photo & { url?: string }).url]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} fallback={<ImageIcon size={22} />} /> : <ImageIcon size={22} />)}
      maxWidth={760}
      onClose={onClose}
      onSubmit={handleSave}
      saving={saving}
      saveLabel="Zapisz metadane"
      error={error}
    >
      <div className="form-row">

        {/* Left column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div className="editor-modal-section-label">Opis i lokalizacja</div>
          <div className="field">
            <label>Opis</label>
            <textarea
              value={form.description}
              onChange={e => set('description', e.target.value)}
              rows={3}
              placeholder={isVideo ? 'Co widać na nagraniu...' : 'Co widać na zdjęciu...'}
            />
          </div>

          <div className="form-row" style={{ gap: '0.75rem' }}>
            <div className="field">
              <label>Data</label>
              <input type="date" value={form.date} onChange={e => set('date', e.target.value)} />
            </div>
            <div className="field">
              <label>Godzina</label>
              <input type="time" value={form.time} onChange={e => set('time', e.target.value)} />
            </div>
          </div>

          <LocationPicker
            label={isVideo ? 'Lokalizacja nagrania' : 'Lokalizacja zdjęcia'}
            coordinates={form.coordinates}
            address={form.location}
            onChange={(coords, addr) => {
              set('coordinates', coords)
              if (addr) set('location', addr)
            }}
          />

          <TagInput label="Tagi" values={form.tags} onChange={v => set('tags', v)} placeholder="np. zachód słońca, góry..." />
          <TagInput label={isVideo ? 'Osoby na nagraniu' : 'Osoby na zdjęciu'} values={form.people} onChange={v => set('people', v)} placeholder="np. Adam, Kasia..." />
        </div>

        {/* Right column — EXIF (photos only; meaningless for video files) */}
        {!isVideo && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div className="editor-modal-section-label">Dane techniczne (EXIF)</div>

            <div className="field">
              <label>Aparat</label>
              <input type="text" value={form.camera} onChange={e => set('camera', e.target.value)} placeholder="np. Sony A7 IV" />
            </div>

            <div className="field">
              <label>Obiektyw</label>
              <input type="text" value={form.lens} onChange={e => set('lens', e.target.value)} placeholder="np. FE 35mm f/1.8" />
            </div>

            <div className="form-row" style={{ gap: '0.75rem' }}>
              <div className="field">
                <label>Ogniskowa</label>
                <input type="text" value={form.focalLength} onChange={e => set('focalLength', e.target.value)} placeholder="35mm" />
              </div>
              <div className="field">
                <label>Przysłona</label>
                <input type="text" value={form.aperture} onChange={e => set('aperture', e.target.value)} placeholder="f/2.8" />
              </div>
            </div>

            <div className="form-row" style={{ gap: '0.75rem' }}>
              <div className="field">
                <label>Czas naświetlania</label>
                <input type="text" value={form.shutterSpeed} onChange={e => set('shutterSpeed', e.target.value)} placeholder="1/250" />
              </div>
              <div className="field">
                <label>ISO</label>
                <input type="number" min="0" value={form.iso} onChange={e => set('iso', e.target.value)} placeholder="400" />
              </div>
            </div>
          </div>
        )}
      </div>
    </EditorModal>
  )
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

                {/* Delete button */}
                <button
                  className="photo-thumb-delete"
                  type="button"
                  onClick={e => { e.stopPropagation(); handleDelete(photo) }}
                  title="Usuń"
                ><X size={12} /></button>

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
