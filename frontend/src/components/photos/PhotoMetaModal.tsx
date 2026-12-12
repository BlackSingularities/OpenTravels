import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BedDouble, Image as ImageIcon, Video, X } from '../icons/symbols'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { effectiveCheckIn, effectiveCheckOut } from '../../utils/accommodation'
import { formatDate } from '../../utils/formatters'
import { editorApi } from '../../api/editor'
import { libraryApi } from '../../api/library'
import { parseCoordInput } from '../../config/constants'
import { imgUrl } from '../../utils/imageUrl'
import { coordsToString } from '../../utils/photoCoords'
import LocationPicker from '../ui/LocationPicker'
import EditorModal from '../ui/EditorModal'
import MediaImage from '../ui/MediaImage'
import type { Accommodation, Photo, Travel } from '../../types'
import { t } from '../../i18n'

/** Prefer the re-signed paths — the stored `url` may carry an expired signature. */
export const photoSrc = (photo: Photo & { url?: string }) =>
  imgUrl(photo.thumbnailPath || photo.imagePath || photo.url)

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

// --- TagInput ---
function TagInput({
  label, values, onChange, placeholder,
}: {
  label: string; values: string[]; onChange: (v: string[]) => void; placeholder?: string
}) {
  const [input, setInput] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  const add = (v: string) => {
    const entry = v.trim().replace(/,+$/, '').trim()
    if (entry && !values.includes(entry)) onChange([...values, entry])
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
          placeholder={values.length === 0 ? (placeholder ?? t('Wpisz i naciśnij Enter')) : ''}
        />
      </div>
    </div>
  )
}

/** The trip's stays whose dates cover the photo's day (the night before counts on the check-out morning). */
function StayHints({ travelId, date, coordinates, onPick }: {
  travelId?: string; date?: string; coordinates: string
  onPick: (coords: string, label: string) => void
}) {
  const day = (date ?? '').slice(0, 10)
  const { data: travel } = useQuery<Travel>({
    queryKey: queryKeys.travels.detail(travelId ?? ''),
    queryFn: () => travelsApi.get(travelId!),
    enabled: !!travelId && !!day,
    staleTime: 5 * 60 * 1000,
  })
  if (!day) return null
  const stays = ((travel?.accommodation ?? []) as Accommodation[]).filter(a => {
    const from = effectiveCheckIn(a).slice(0, 10)
    const to = effectiveCheckOut(a).slice(0, 10)
    return from && to && from <= day && day <= to
  })
  if (!stays.length) return null
  return (
    <div className="photo-stay-hints">
      <span>{t('Nocleg w dniu zdjęcia')}</span>
      {stays.map((a, i) => {
        const coords = coordsToString(a.coordinates)
        const label = [a.name, a.city].filter(Boolean).join(', ')
        const on = !!coords && coords.replace(/\s/g, '') === coordinates.replace(/\s/g, '')
        const from = effectiveCheckIn(a).slice(0, 10)
        const to = effectiveCheckOut(a).slice(0, 10)
        return (
          <button key={`${a.name}-${i}`} type="button" className={`photo-stay-hint${on ? ' is-on' : ''}`}
            onClick={() => onPick(coords, label)}
            title={coords ? t('Ustaw położenie zdjęcia na ten nocleg') : t('Nocleg bez współrzędnych: ustawi tylko nazwę miejsca')}>
            <BedDouble size={16} />
            <span style={{ minWidth: 0 }}>
              <b>{a.name || a.city}</b>
              <small>{[a.city, a.address].filter(Boolean).join(' · ')}</small>
            </span>
            <em>{day === to ? t('dzień wymeldowania') : day === from ? t('dzień zameldowania') : `${formatDate(from, 'd MMM')} – ${formatDate(to, 'd MMM')}`}</em>
          </button>
        )
      })}
    </div>
  )
}

// --- Metadata editor modal ---
export default function PhotoMetaModal({
  photo,
  travelName,
  onSaved,
  onClose,
}: {
  photo: Photo
  /** Shown as a read-only line when set — the Photo Editor mixes photos from
   *  every travel, so it's the only place a viewer can tell where one is from. */
  travelName?: string
  onSaved: (updated: Photo) => void
  onClose: () => void
}) {
  const [form, setForm] = useState<PhotoMetaForm>({
    description: photo.description ?? '',
    date: photo.date ?? '',
    time: photo.time ?? '',
    location: photo.location ?? '',
    coordinates: coordsToString(photo.coordinates),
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
  // A frame linked from the NAS: the file itself is read-only, so only the
  // place it was taken (and its name) can be set — everything else comes from
  // the file and is shown for reference.
  const isLibrary = photo.source === 'library'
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
      if (isLibrary) {
        const libPatch = { coordinates: patch.coordinates ?? null, location: form.location || null }
        await libraryApi.patchItem(photo.id, libPatch)
        onSaved({ ...photo, coordinates: libPatch.coordinates ?? undefined, location: libPatch.location ?? undefined } as Photo)
        onClose()
        return
      }
      await editorApi.updatePhoto(photo.id, patch as Record<string, unknown>)
      onSaved({ ...photo, ...patch } as Photo)
      onClose()
    } catch {
      setError(t('Błąd zapisu.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <EditorModal
      title={isVideo ? t('Metadane wideo') : t('Metadane zdjęcia')}
      subtitle={travelName ? `${travelName} · ${photo.filename || photo.id}` : (photo.filename || photo.id)}
      icon={isVideo
        ? <Video size={22} />
        : (imgSrc ? <MediaImage sources={[photo.thumbnailPath, photo.imagePath, (photo as Photo & { url?: string }).url]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} fallback={<ImageIcon size={22} />} /> : <ImageIcon size={22} />)}
      maxWidth={760}
      onClose={onClose}
      onSubmit={handleSave}
      saving={saving}
      saveLabel={isLibrary ? t('Zapisz lokalizację') : t('Zapisz metadane')}
      error={error}
    >
      {isLibrary ? (
        <div className="form-row">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div className="editor-modal-section-label">{t('Lokalizacja')}</div>
            <LocationPicker
              label={isVideo ? t('Miejsce nagrania') : t('Miejsce zdjęcia')}
              coordinates={form.coordinates}
              address={form.location}
              onChange={(coords, addr) => {
                set('coordinates', coords)
                if (addr) set('location', addr)
              }}
            />
            <StayHints travelId={photo.travelId} date={photo.date} coordinates={form.coordinates}
              onPick={(coords, label) => { if (coords) set('coordinates', coords); set('location', label) }} />
            <p className="library-meta-hint">
              {photo.gpsSource === 'exif'
                ? t('Współrzędne odczytane z pliku. Zmiana zostanie zapisana w aplikacji — plik na NAS-ie zostaje nietknięty.')
                : t('Plik nie ma GPS. Wskaż miejsce, a zdjęcie pojawi się na mapie; plik na NAS-ie zostaje nietknięty.')}
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div className="editor-modal-section-label">{t('Plik na NAS-ie')}</div>
            <dl className="library-meta-list">
              <dt>{t('Plik')}</dt><dd title={photo.relPath}>{photo.relPath || photo.filename}</dd>
              <dt>{t('Aparat')}</dt><dd>{photo.camera || '—'}</dd>
              <dt>{t('Data')}</dt>
              <dd>
                {(photo.dateSource === 'folder' || photo.dateSource === 'month') && (photo.date || '').endsWith('T12:00:00') ? (photo.date || '').slice(0, 10) : (photo.date || '').replace('T', ' ').slice(0, 16) || '—'}
                <small>{({ folder: ` ${t('· z folderu')}`, month: ` ${t('· z folderu miesiąca')}`, filename: ` ${t('· z nazwy pliku')}`, exif: ` ${t('· z EXIF')}`, modified: ` ${t('· z daty zapisu pliku')}`, mtime: ` ${t('· z daty pliku')}` } as Record<string, string>)[photo.dateSource ?? ''] ?? ''}</small>
              </dd>
              {photo.datePl && photo.datePl !== photo.date ? (
                <>
                  <dt>{t('Czas polski')}</dt>
                  <dd>
                    {photo.datePl.replace('T', ' ').slice(0, 16)}
                    <small>{photo.timezone ? ` ${t('· na miejscu {timezone}', { timezone: photo.timezone })}` : ''}</small>
                  </dd>
                </>
              ) : null}
              {photo.width && photo.height ? (<><dt>{t('Rozmiar')}</dt><dd>{photo.width} × {photo.height}</dd></>) : null}
            </dl>
          </div>
        </div>
      ) : (
      <div className="form-row">

        {/* Left column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div className="editor-modal-section-label">{t('Opis i lokalizacja')}</div>
          <div className="field">
            <label>{t('Opis')}</label>
            <textarea
              value={form.description}
              onChange={e => set('description', e.target.value)}
              rows={3}
              placeholder={isVideo ? t('Co widać na nagraniu...') : t('Co widać na zdjęciu...')}
            />
          </div>

          <div className="form-row" style={{ gap: '0.75rem' }}>
            <div className="field">
              <label>{t('Data')}</label>
              <input type="date" value={form.date} onChange={e => set('date', e.target.value)} />
            </div>
            <div className="field">
              <label>{t('Godzina')}</label>
              <input type="time" value={form.time} onChange={e => set('time', e.target.value)} />
            </div>
          </div>

          <LocationPicker
            label={isVideo ? t('Lokalizacja nagrania') : t('Lokalizacja zdjęcia')}
            coordinates={form.coordinates}
            address={form.location}
            onChange={(coords, addr) => {
              set('coordinates', coords)
              if (addr) set('location', addr)
            }}
          />

          <StayHints travelId={photo.travelId} date={form.date} coordinates={form.coordinates}
            onPick={(coords, label) => { if (coords) set('coordinates', coords); set('location', label) }} />

          <TagInput label={t('Tagi')} values={form.tags} onChange={v => set('tags', v)} placeholder={t('np. zachód słońca, góry...')} />
          <TagInput label={isVideo ? t('Osoby na nagraniu') : t('Osoby na zdjęciu')} values={form.people} onChange={v => set('people', v)} placeholder={t('np. Adam, Kasia...')} />
        </div>

        {/* Right column — EXIF (photos only; meaningless for video files) */}
        {!isVideo && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div className="editor-modal-section-label">{t('Dane techniczne (EXIF)')}</div>

            <div className="field">
              <label>{t('Aparat')}</label>
              <input type="text" value={form.camera} onChange={e => set('camera', e.target.value)} placeholder={t('np. Sony A7 IV')} />
            </div>

            <div className="field">
              <label>{t('Obiektyw')}</label>
              <input type="text" value={form.lens} onChange={e => set('lens', e.target.value)} placeholder={t('np. FE 35mm f/1.8')} />
            </div>

            <div className="form-row" style={{ gap: '0.75rem' }}>
              <div className="field">
                <label>{t('Ogniskowa')}</label>
                <input type="text" value={form.focalLength} onChange={e => set('focalLength', e.target.value)} placeholder="35mm" />
              </div>
              <div className="field">
                <label>{t('Przysłona')}</label>
                <input type="text" value={form.aperture} onChange={e => set('aperture', e.target.value)} placeholder="f/2.8" />
              </div>
            </div>

            <div className="form-row" style={{ gap: '0.75rem' }}>
              <div className="field">
                <label>{t('Czas naświetlania')}</label>
                <input type="text" value={form.shutterSpeed} onChange={e => set('shutterSpeed', e.target.value)} placeholder="1/250" />
              </div>
              <div className="field">
                <label>{t('ISO')}</label>
                <input type="number" min="0" value={form.iso} onChange={e => set('iso', e.target.value)} placeholder="400" />
              </div>
            </div>
          </div>
        )}
      </div>
      )}
    </EditorModal>
  )
}
