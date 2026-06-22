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

export default function StepPhotos({ travelId }: StepPhotosProps) {
  const [photos, setPhotos] = useState<Photo[]>([])
  const [uploading, setUploading] = useState<UploadingPhoto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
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
    } catch {
      setError('Błąd podczas usuwania zdjęcia.')
    }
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
            <div key={photo.id} className="photo-thumb">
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
