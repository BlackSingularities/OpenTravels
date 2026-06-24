import { useState, useEffect, useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { queryKeys } from '../../config/queryKeys'
import type { Photo } from '../../types'
import LocationPicker from '../../components/ui/LocationPicker'
import { imgUrl } from '../../utils/imageUrl'

interface StepPhotosProps {
  travelId: string
}

interface UploadingPhoto {
  id: string
  name: string
  preview: string
  status: 'uploading' | 'done' | 'error'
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
    if (exif.latitude != null && exif.longitude != null) {
      result.coordinates = `${(exif.latitude as number).toFixed(6)},${(exif.longitude as number).toFixed(6)}`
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
            <button type="button" onClick={() => onChange(values.filter(v => v !== tag))}>×</button>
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

// --- Full-width metadata editor panel ---
function PhotoMetaEditor({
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
    coordinates: (photo as Photo & { coordinates?: string }).coordinates ?? '',
    tags: photo.tags ?? [],
    camera: photo.camera ?? '',
    lens: photo.lens ?? '',
    focalLength: photo.focalLength ?? '',
    aperture: photo.aperture ?? '',
    shutterSpeed: photo.shutterSpeed ?? '',
    iso: photo.iso != null ? String(photo.iso) : '',
    people: photo.people ?? [],
  })
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = <K extends keyof PhotoMetaForm>(k: K, v: PhotoMetaForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const imgSrc = imgUrl((photo as Photo & { url?: string }).url || photo.thumbnailPath || photo.imagePath)

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const updated: Photo & { coordinates?: string } = {
      ...photo,
      description: form.description || undefined,
      date: form.date || undefined,
      time: form.time || undefined,
      location: form.location || undefined,
      coordinates: form.coordinates || undefined,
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
      await editorApi.updatePhoto(photo.id, updated as unknown as Record<string, unknown>)
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
      onSaved(updated as Photo)
    } catch {
      setError('Błąd zapisu.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{
      background: 'var(--bg-secondary)',
      border: '1px solid var(--accent-primary)',
      borderRadius: '14px',
      padding: '1.5rem',
      marginTop: '1.25rem',
    }}>
      {/* Header: thumbnail + filename */}
      <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
        {imgSrc && (
          <img
            src={imgSrc}
            alt=""
            style={{
              width: 100, height: 70, objectFit: 'cover',
              borderRadius: 8, flexShrink: 0,
              border: '1px solid var(--border-color)',
            }}
          />
        )}
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
            Metadane zdjęcia
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', wordBreak: 'break-all' }}>
            {photo.filename || photo.id}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{
            background: 'none', border: 'none', cursor: 'pointer',
            color: 'var(--text-muted)', fontSize: '1.2rem', padding: '0 0.25rem', lineHeight: 1,
          }}
          title="Zamknij"
        >×</button>
      </div>

      <form onSubmit={handleSave}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>

          {/* Left column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div className="field">
              <label>Opis</label>
              <textarea
                value={form.description}
                onChange={e => set('description', e.target.value)}
                rows={3}
                placeholder="Co widać na zdjęciu..."
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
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
              label="Lokalizacja zdjęcia"
              coordinates={form.coordinates}
              address={form.location}
              onChange={(coords, addr) => {
                set('coordinates', coords)
                if (addr) set('location', addr)
              }}
            />

            <TagInput label="Tagi" values={form.tags} onChange={v => set('tags', v)} placeholder="np. zachód słońca, góry..." />
            <TagInput label="Osoby na zdjęciu" values={form.people} onChange={v => set('people', v)} placeholder="np. Adam, Kasia..." />
          </div>

          {/* Right column — EXIF */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div style={{
              fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)',
              textTransform: 'uppercase', letterSpacing: '0.07em',
              borderBottom: '1px solid var(--border-color)', paddingBottom: '0.4rem',
            }}>
              Dane techniczne (EXIF)
            </div>

            <div className="field">
              <label>Aparat</label>
              <input type="text" value={form.camera} onChange={e => set('camera', e.target.value)} placeholder="np. Sony A7 IV" />
            </div>

            <div className="field">
              <label>Obiektyw</label>
              <input type="text" value={form.lens} onChange={e => set('lens', e.target.value)} placeholder="np. FE 35mm f/1.8" />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div className="field">
                <label>Ogniskowa</label>
                <input type="text" value={form.focalLength} onChange={e => set('focalLength', e.target.value)} placeholder="35mm" />
              </div>
              <div className="field">
                <label>Przysłona</label>
                <input type="text" value={form.aperture} onChange={e => set('aperture', e.target.value)} placeholder="f/2.8" />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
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
        </div>

        {error && <div style={{ color: 'var(--color-danger)', fontSize: '0.85rem', marginTop: '0.75rem' }}>{error}</div>}
        {saved && <div style={{ color: '#22c55e', fontSize: '0.85rem', marginTop: '0.75rem' }}>✓ Zapisano!</div>}

        <div className="editor-actions" style={{ marginTop: '1rem' }}>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Zapisywanie...' : 'Zapisz metadane'}
          </button>
          <button type="button" className="btn-secondary" onClick={onClose}>Zamknij</button>
        </div>
      </form>
    </div>
  )
}

// --- Main component ---
export default function StepPhotos({ travelId }: StepPhotosProps) {
  const queryClient = useQueryClient()
  const [photos, setPhotos] = useState<Photo[]>([])
  const [uploading, setUploading] = useState<UploadingPhoto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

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

  const uploadFiles = async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter(f => f.type.startsWith('image/'))
    if (fileArray.length === 0) return

    const newUploading: UploadingPhoto[] = fileArray.map((f, i) => ({
      id: `${Date.now()}-${i}`,
      name: f.name,
      preview: URL.createObjectURL(f),
      status: 'uploading' as const,
    }))

    setUploading(prev => [...prev, ...newUploading])
    setError(null)

    await Promise.all(
      fileArray.map(async (file, i) => {
        const uid = newUploading[i].id
        try {
          // Extract EXIF before upload
          const exif = await extractExif(file)
          await editorApi.uploadPhoto(travelId, file, exif as Record<string, unknown>)
          setUploading(prev => prev.map(p => p.id === uid ? { ...p, status: 'done' as const } : p))
        } catch {
          setUploading(prev => prev.map(p => p.id === uid ? { ...p, status: 'error' as const } : p))
        }
      })
    )

    await loadPhotos()
    void queryClient.invalidateQueries({ queryKey: queryKeys.travels.photos(travelId) })
    void queryClient.invalidateQueries({ queryKey: ['photos'] })
    setUploading([])
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files.length > 0) uploadFiles(e.dataTransfer.files)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      uploadFiles(e.target.files)
      e.target.value = ''
    }
  }

  const handleDelete = async (photo: Photo) => {
    if (!window.confirm('Usunąć to zdjęcie?')) return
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
      <div className="editor-step-header">
        <h2>Zdjęcia</h2>
        <p>Dodaj zdjęcia — EXIF (data, aparat, GPS) zostanie odczytany automatycznie</p>
      </div>

      {/* Drop zone */}
      <div
        className={`photo-drop-zone${dragOver ? ' drag-over' : ''}`}
        onDrop={handleDrop}
        onDragOver={e => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onClick={() => fileInputRef.current?.click()}
        style={{ cursor: 'pointer' }}
      >
        <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📷</div>
        Przeciągnij zdjęcia tutaj lub{' '}
        <span style={{ color: 'var(--accent-primary)', textDecoration: 'underline' }}>kliknij aby wybrać</span>
        <input ref={fileInputRef} type="file" multiple accept="image/*" hidden onChange={handleFileChange} />
      </div>

      {uploadingCount > 0 && (
        <div className="upload-progress">
          Wgrywanie {uploading.length - uploadingCount}/{uploading.length}...
        </div>
      )}

      {error && <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem', marginTop: '0.5rem' }}>{error}</div>}

      {/* Photo grid */}
      {!loading && (
        <div className="photos-upload-grid" style={{ marginBottom: editingPhoto ? '0' : undefined }}>
          {/* Uploading placeholders */}
          {uploading.map(u => (
            <div key={u.id} className="photo-thumb">
              <img src={u.preview} alt={u.name} />
              <div className="photo-thumb-status">
                {u.status === 'uploading' && (
                  <div style={{ width: 24, height: 24, border: '3px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                )}
                {u.status === 'done' && '✓'}
                {u.status === 'error' && '✕'}
              </div>
            </div>
          ))}

          {/* Saved photos */}
          {photos.map(photo => {
            const imgSrc = imgUrl((photo as Photo & { url?: string }).url || photo.thumbnailPath || photo.imagePath)
            const isEditing = editingPhotoId === photo.id
            return (
              <div
                key={photo.id}
                className="photo-thumb"
                style={{ outline: isEditing ? '2px solid var(--accent-primary)' : undefined }}
              >
                <img src={imgSrc} alt={photo.filename} loading="lazy" />

                {/* Delete button */}
                <button
                  className="photo-thumb-delete"
                  type="button"
                  onClick={() => handleDelete(photo)}
                  title="Usuń"
                >×</button>

                {/* Edit metadata button */}
                <button
                  type="button"
                  title="Edytuj metadane"
                  onClick={() => setEditingPhotoId(prev => prev === photo.id ? null : photo.id)}
                  style={{
                    position: 'absolute', bottom: 4, left: 4,
                    width: 26, height: 26, borderRadius: '50%',
                    background: isEditing ? 'var(--accent-primary)' : 'rgba(0,0,0,0.6)',
                    color: '#fff', border: 'none', cursor: 'pointer',
                    fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0,
                  }}
                >✏️</button>

                {/* EXIF badge */}
                {photo.camera && (
                  <div style={{
                    position: 'absolute', top: 4, left: 4,
                    background: 'rgba(0,0,0,0.6)', color: '#fff',
                    borderRadius: 4, fontSize: '0.6rem', padding: '1px 4px',
                    maxWidth: '80%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {photo.camera}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Full-width metadata editor — outside grid */}
      {editingPhoto && (
        <PhotoMetaEditor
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
