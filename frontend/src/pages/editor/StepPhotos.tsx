import { useState, useEffect, useCallback, useRef } from 'react'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import type { Photo } from '../../types'

interface StepPhotosProps {
  travelId: string
}

interface UploadingPhoto {
  id: string
  name: string
  preview: string
  status: 'uploading' | 'done' | 'error'
  url?: string
}

interface PhotoMetaForm {
  description: string
  date: string
  time: string
  location: string
  tags: string[]
  camera: string
  lens: string
  focalLength: string
  aperture: string
  shutterSpeed: string
  iso: string
  people: string[]
}

function TagInput({
  label,
  values,
  onChange,
  placeholder,
}: {
  label: string
  values: string[]
  onChange: (v: string[]) => void
  placeholder?: string
}) {
  const [input, setInput] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const addTag = (value: string) => {
    const trimmed = value.trim().replace(/,+$/, '').trim()
    if (trimmed && !values.includes(trimmed)) {
      onChange([...values, trimmed])
    }
    setInput('')
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      addTag(input)
    } else if (e.key === 'Backspace' && input === '' && values.length > 0) {
      onChange(values.slice(0, -1))
    }
  }

  return (
    <div className="field">
      <label>{label}</label>
      <div className="tag-input-container" onClick={() => inputRef.current?.focus()}>
        {values.map(tag => (
          <span key={tag} className="tag-item">
            {tag}
            <button type="button" onClick={() => onChange(values.filter(v => v !== tag))}>×</button>
          </span>
        ))}
        <input
          ref={inputRef}
          className="tag-input-field"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => { if (input.trim()) addTag(input) }}
          placeholder={values.length === 0 ? (placeholder ?? 'Wpisz i naciśnij Enter') : ''}
        />
      </div>
    </div>
  )
}

function photoToMetaForm(photo: Photo): PhotoMetaForm {
  return {
    description: photo.description ?? '',
    date: photo.date ?? '',
    time: photo.time ?? '',
    location: photo.location ?? '',
    tags: photo.tags ?? [],
    camera: photo.camera ?? '',
    lens: photo.lens ?? '',
    focalLength: photo.focalLength ?? '',
    aperture: photo.aperture ?? '',
    shutterSpeed: photo.shutterSpeed ?? '',
    iso: photo.iso != null ? String(photo.iso) : '',
    people: photo.people ?? [],
  }
}

function PhotoMetaEditor({
  photo,
  onSaved,
  onClose,
}: {
  photo: Photo
  onSaved: (updated: Photo) => void
  onClose: () => void
}) {
  const [form, setForm] = useState<PhotoMetaForm>(() => photoToMetaForm(photo))
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const setF = <K extends keyof PhotoMetaForm>(k: K, v: PhotoMetaForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const updated: Photo = {
      ...photo,
      description: form.description || undefined,
      date: form.date || undefined,
      time: form.time || undefined,
      location: form.location || undefined,
      tags: form.tags.length > 0 ? form.tags : undefined,
      camera: form.camera || undefined,
      lens: form.lens || undefined,
      focalLength: form.focalLength || undefined,
      aperture: form.aperture || undefined,
      shutterSpeed: form.shutterSpeed || undefined,
      iso: form.iso ? parseInt(form.iso) : undefined,
      people: form.people.length > 0 ? form.people : undefined,
    }
    try {
      await editorApi.updatePhoto(photo.id, updated as unknown as Record<string, unknown>)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
      onSaved(updated)
    } catch {
      setError('Błąd podczas zapisu metadanych.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="inline-form" style={{ marginTop: '0.5rem' }}>
      <div className="inline-form-header">Metadane zdjęcia</div>
      <form onSubmit={handleSubmit}>
        <div className="field">
          <label>Opis</label>
          <textarea value={form.description} onChange={e => setF('description', e.target.value)} rows={2} placeholder="Opis zdjęcia..." />
        </div>

        <div className="form-row">
          <div className="field">
            <label>Data</label>
            <input type="date" value={form.date} onChange={e => setF('date', e.target.value)} />
          </div>
          <div className="field">
            <label>Godzina</label>
            <input type="time" value={form.time} onChange={e => setF('time', e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label>Lokalizacja</label>
          <input type="text" value={form.location} onChange={e => setF('location', e.target.value)} placeholder="Adres lub nazwa miejsca" />
        </div>

        <TagInput label="Tagi" values={form.tags} onChange={tags => setF('tags', tags)} placeholder="np. zachód słońca..." />
        <TagInput label="Osoby" values={form.people} onChange={people => setF('people', people)} placeholder="np. Adam, Kasia..." />

        <div className="form-row">
          <div className="field">
            <label>Aparat</label>
            <input type="text" value={form.camera} onChange={e => setF('camera', e.target.value)} placeholder="np. Sony A7IV" />
          </div>
          <div className="field">
            <label>Obiektyw</label>
            <input type="text" value={form.lens} onChange={e => setF('lens', e.target.value)} placeholder="np. 35mm f/1.8" />
          </div>
        </div>

        <div className="form-row three">
          <div className="field">
            <label>Ogniskowa</label>
            <input type="text" value={form.focalLength} onChange={e => setF('focalLength', e.target.value)} placeholder="35mm" />
          </div>
          <div className="field">
            <label>Przysłona</label>
            <input type="text" value={form.aperture} onChange={e => setF('aperture', e.target.value)} placeholder="f/2.8" />
          </div>
          <div className="field">
            <label>Czas naświetlania</label>
            <input type="text" value={form.shutterSpeed} onChange={e => setF('shutterSpeed', e.target.value)} placeholder="1/250" />
          </div>
        </div>

        <div className="form-row">
          <div className="field">
            <label>ISO</label>
            <input type="number" min="0" value={form.iso} onChange={e => setF('iso', e.target.value)} placeholder="400" />
          </div>
        </div>

        {error && <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem' }}>{error}</div>}
        {saved && <div style={{ color: 'var(--color-success, #22c55e)', fontSize: '0.875rem' }}>Zapisano!</div>}

        <div className="editor-actions">
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Zapisywanie...' : 'Zapisz'}
          </button>
          <button type="button" className="btn-secondary" onClick={onClose}>Zamknij</button>
        </div>
      </form>
    </div>
  )
}

export default function StepPhotos({ travelId }: StepPhotosProps) {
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
      setPhotos(Array.isArray(data) ? data : data.items ?? [])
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
      status: 'uploading',
    }))

    setUploading(prev => [...prev, ...newUploading])
    setError(null)

    await Promise.all(
      fileArray.map(async (file, i) => {
        const uid = newUploading[i].id
        try {
          await editorApi.uploadPhoto(travelId, file)
          setUploading(prev =>
            prev.map(p => p.id === uid ? { ...p, status: 'done' } : p)
          )
        } catch {
          setUploading(prev =>
            prev.map(p => p.id === uid ? { ...p, status: 'error' } : p)
          )
        }
      })
    )

    // After all uploads, reload the real photo list and clear uploading queue
    await loadPhotos()
    setUploading([])
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files.length > 0) {
      uploadFiles(e.dataTransfer.files)
    }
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
    } catch {
      setError('Błąd podczas usuwania zdjęcia.')
    }
  }

  const handleMetaSaved = (updated: Photo) => {
    setPhotos(prev => prev.map(p => p.id === updated.id ? updated : p))
  }

  const uploadingCount = uploading.filter(u => u.status === 'uploading').length
  const doneCount = uploading.filter(u => u.status === 'done').length

  return (
    <div>
      <div className="editor-step-header">
        <h2>Zdjęcia</h2>
        <p>Dodaj zdjęcia z podróży — przeciągnij lub wybierz pliki</p>
      </div>

      <div
        className={`photo-drop-zone${dragOver ? ' drag-over' : ''}`}
        onDrop={handleDrop}
        onDragOver={e => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onClick={() => fileInputRef.current?.click()}
      >
        <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📷</div>
        Przeciągnij zdjęcia tutaj lub{' '}
        <label onClick={e => e.stopPropagation()} style={{ cursor: 'pointer', color: 'var(--accent-primary)', textDecoration: 'underline' }}>
          kliknij aby wybrać
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*"
            hidden
            onChange={handleFileChange}
          />
        </label>
      </div>

      {uploading.length > 0 && (
        <div className="upload-progress">
          {uploadingCount > 0
            ? `Wgrywanie: ${doneCount}/${uploading.length} załadowanych...`
            : `Załadowano ${doneCount} z ${uploading.length} zdjęć`}
        </div>
      )}

      {error && (
        <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem', marginTop: '0.5rem' }}>{error}</div>
      )}

      {loading ? (
        <div className="empty-state" style={{ marginTop: '1rem' }}>Ładowanie zdjęć...</div>
      ) : (
        <div className="photos-upload-grid">
          {/* Uploading items */}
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

          {/* Uploaded photos */}
          {photos.map(photo => (
            <div key={photo.id} style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <div className="photo-thumb">
                <img
                  src={photo.thumbnailPath || photo.imagePath}
                  alt={photo.filename}
                  loading="lazy"
                />
                <button
                  className="photo-thumb-delete"
                  type="button"
                  onClick={() => handleDelete(photo)}
                  title="Usuń zdjęcie"
                >
                  ×
                </button>
                <button
                  type="button"
                  title="Edytuj metadane"
                  onClick={() => setEditingPhotoId(prev => prev === photo.id ? null : photo.id)}
                  style={{
                    position: 'absolute',
                    bottom: 4,
                    right: 4,
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    background: 'rgba(0,0,0,0.6)',
                    color: '#fff',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 13,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0,
                  }}
                >
                  ✏️
                </button>
              </div>

              {editingPhotoId === photo.id && (
                <PhotoMetaEditor
                  photo={photo}
                  onSaved={handleMetaSaved}
                  onClose={() => setEditingPhotoId(null)}
                />
              )}
            </div>
          ))}
        </div>
      )}

      {!loading && photos.length === 0 && uploading.length === 0 && (
        <div className="empty-state" style={{ marginTop: '1rem' }}>
          Brak zdjęć. Dodaj zdjęcia z podróży!
        </div>
      )}
    </div>
  )
}
