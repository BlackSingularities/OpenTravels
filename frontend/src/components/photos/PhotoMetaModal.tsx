import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BedDouble, ChevronLeft, ChevronRight, X } from '../icons/symbols'
import AppIcon, { type AppIconName } from '../icons/AppIcon'
import { travelsApi } from '../../api/travels'
import { photosApi } from '../../api'
import type { PhotoExif } from '../photo-viewer/PhotoInfoPanel'
import type { NearbyGpsPhoto, NearbyGpsResponse } from '../../types/nearbyGps'
import type { PhotoLinkCandidate, PhotoLinkKind, PhotoLinkPlace, PhotoLinks } from '../../types/photoLinks'
import { queryKeys } from '../../config/queryKeys'
import { effectiveCheckIn, effectiveCheckOut } from '../../utils/accommodation'
import { formatDate } from '../../utils/formatters'
import { editorApi } from '../../api/editor'
import { libraryApi } from '../../api/library'
import { parseCoordInput } from '../../config/constants'
import { imgUrl } from '../../utils/imageUrl'
import { coordsToString } from '../../utils/photoCoords'
import { reverseGeocode } from '../../utils/geocode'
import LocationPicker from '../ui/LocationPicker'
import EditorModal from '../ui/EditorModal'
import MediaImage from '../ui/MediaImage'
import QueuedImage from '../ui/QueuedImage'
import type { Accommodation, Photo, Travel } from '../../types'
import { locale, t } from '../../i18n'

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

/** Photos that already have a place, taken up to half an hour before or after
 *  this one. Every time and difference comes from the server (`photo_moment`:
 *  NAS camera time is Polish time, uploads carry their clock zone) — nothing is
 *  recomputed here, so a frame shot abroad lines up with the right neighbours. */
const NEARBY_MINUTES = 30

function deltaLabel(m: number): string {
  if (m === 0) return t('ta sama minuta')
  const a = Math.abs(m)
  const txt = a < 60 ? `${a} min` : `${Math.floor(a / 60)} h${a % 60 ? ` ${a % 60} min` : ''}`
  return m > 0 ? t('{txt} po', { txt }) : t('{txt} przed', { txt })
}

function NearbyGpsPhotos({ photoId, coordinates, onPick }: {
  photoId: string; coordinates: string
  onPick: (coords: string, label: string) => void
}) {
  const q = useQuery<NearbyGpsResponse>({
    queryKey: ['photos', photoId, 'nearby-gps', NEARBY_MINUTES],
    queryFn: () => photosApi.nearbyGps(photoId, NEARBY_MINUTES),
    staleTime: 60 * 1000,
    retry: false,
  })
  if (q.isLoading || q.isError || !q.data || q.data.dayOnly || !q.data.moment) return null
  const list: NearbyGpsPhoto[] = [...q.data.photos].sort((a, b) => a.deltaMinutes - b.deltaMinutes)
  const current = coordinates.replace(/\s/g, '')
  return (
    <div className="photo-stay-hints">
      <span>{t('Niedawne zdjęcia z GPS')} <small className="pm-muted">· ±{NEARBY_MINUTES} min</small></span>
      {list.length ? (
        <div className="pm-nearby">
          {list.map(p => {
            const coords = coordsToString(p.coordinates)
            const on = coords.replace(/\s/g, '') === current
            const label = p.location || ''
            return (
              <button key={p.id} type="button" className={`pm-nearby-tile${on ? ' is-on' : ''}`}
                onClick={() => onPick(coords, label)}
                title={[p.location, p.filename, p.gpsSource === 'manual' ? t('lokalizacja ustawiona ręcznie') : t('GPS z pliku')].filter(Boolean).join(' · ')}>
                <span className="pm-nearby-img">
                  {p.thumbnailPath ? <QueuedImage src={imgUrl(p.thumbnailPath)} alt="" decoding="async" /> : <AppIcon name="photo" size={20} />}
                  <em>{deltaLabel(p.deltaMinutes)}</em>
                </span>
                <b>{p.at.slice(11, 16)}{p.source === 'library' ? ' · NAS' : ''}</b>
                <small>{p.location || p.filename || coords}</small>
              </button>
            )
          })}
        </div>
      ) : (
        <p className="pm-note">{t('Pół godziny przed i po tym zdjęciu nie ma zdjęć z położeniem.')}</p>
      )}
    </div>
  )
}

// --- What the file knows: one list for uploads and NAS frames alike ---
const nf = (v: number, digits = 1) => v.toLocaleString(locale, { maximumFractionDigits: digits })
const DATE_SOURCE: Record<string, string> = {
  folder: t('z folderu'), month: t('z folderu miesiąca'), filename: t('z nazwy pliku'), exif: t('z EXIF'),
  modified: t('z daty zapisu pliku'), mtime: t('z daty pliku'),
}

function fileFacts(photo: Photo, exif?: PhotoExif): Array<[string, string, string?]> {
  const ex = exif?.exposure ?? {}
  const cam = exif?.camera ?? {}
  const file = exif?.file ?? {}
  const gps = exif?.gps ?? {}
  const dayOnly = (photo.dateSource === 'folder' || photo.dateSource === 'month') && (photo.date || '').endsWith('T12:00:00')
  const when = dayOnly ? (photo.date || '').slice(0, 10)
    : (photo.date || '').replace('T', ' ').slice(0, 16) + (photo.time && !(photo.date || '').includes('T') ? ` ${photo.time}` : '')
  const w = file.width ?? photo.width
  const h = file.height ?? photo.height
  const rows: Array<[string, string | undefined | null | false, string?]> = [
    [t('Aparat'), cam.camera || [cam.make, cam.model].filter(Boolean).join(' ') || photo.camera],
    [t('Obiektyw'), cam.lens || photo.lens],
    [t('Ogniskowa'), ex.focalLength ? `${nf(ex.focalLength, 0)} mm${ex.focalLength35 && ex.focalLength35 !== ex.focalLength ? ` (${nf(ex.focalLength35, 0)} mm ${t('pełna klatka')})` : ''}` : photo.focalLength],
    [t('Przysłona'), ex.fNumber ? `f/${nf(ex.fNumber)}` : photo.aperture],
    [t('Czas naświetlania'), ex.shutter || photo.shutterSpeed],
    ['ISO', ex.iso ? String(ex.iso) : photo.iso != null ? String(photo.iso) : null],
    [t('Korekta ekspozycji'), ex.exposureBias ? `${ex.exposureBias > 0 ? '+' : ''}${nf(ex.exposureBias)} EV` : null],
    [t('Lampa'), ex.flash?.label],
    [t('Data'), when.trim() || null, photo.dateSource ? DATE_SOURCE[photo.dateSource] : undefined],
    [t('Czas polski'), photo.datePl && photo.datePl !== photo.date ? photo.datePl.replace('T', ' ').slice(0, 16) : null, photo.timezone ? t('na miejscu {timezone}', { timezone: photo.timezone }) : undefined],
    [t('Rozdzielczość'), w && h ? `${w} × ${h}${file.megapixels ? ` · ${nf(file.megapixels)} Mpx` : ''}` : null],
    [t('Plik'), file.sizeBytes ? `${[file.format, file.sizeBytes >= 1048576 ? `${nf(file.sizeBytes / 1048576)} MB` : `${nf(file.sizeBytes / 1024, 0)} kB`].filter(Boolean).join(' · ')}` : null],
    [t('GPS z pliku'), gps.lat != null && gps.lon != null ? `${gps.lat.toFixed(5)}, ${gps.lon.toFixed(5)}${gps.altitude != null ? ` · ${nf(gps.altitude, 0)} m n.p.m.` : ''}` : null],
    [t('Ścieżka'), photo.source === 'library' ? (photo.relPath || photo.filename) : null],
  ]
  return rows.filter((r): r is [string, string, string?] => !!r[1])
}

// --- Which activity / purchase / leg the photo belongs to ---
const LINK_ICON: Record<PhotoLinkKind, AppIconName> = { flight: 'plane', transport: 'train', carTrip: 'car', activity: 'attraction', purchase: 'store', stay: 'bed' }
const LINK_LABEL: Record<PhotoLinkKind, string> = {
  flight: t('Lot'), transport: t('Przejazd'), carTrip: t('Samochód'), activity: t('Aktywność'), purchase: t('Zakup'), stay: t('Nocleg'),
}

function when(c: PhotoLinkCandidate): string {
  if (c.inProgress) return t('w trakcie')
  if (c.deltaMinutes == null) return c.near === false ? '' : t('tego dnia')
  const a = Math.abs(c.deltaMinutes)
  if (a >= 24 * 60) return c.deltaMinutes > 0 ? t('{n} dni po zdjęciu', { n: Math.round(a / 1440) }) : t('{n} dni przed zdjęciem', { n: Math.round(a / 1440) })
  const txt = a < 60 ? `${a} min` : `${Math.floor(a / 60)} h${a % 60 ? ` ${a % 60} min` : ''}`
  return c.deltaMinutes > 0 ? t('{txt} po zdjęciu', { txt }) : t('{txt} przed zdjęciem', { txt })
}

function stretchLabel(c: PhotoLinkCandidate): string | null {
  const st = c.stretch
  if (!st) return null
  if (st.time) return t('początek przesunie się na {time}', { time: st.time })
  if (st.endTime) return t('koniec przesunie się na {time}', { time: st.endTime })
  return null
}

function LinkOption({ c, on, onPick }: { c: PhotoLinkCandidate; on: boolean; onPick: () => void }) {
  const time = c.at.length > 10 ? `${c.at.slice(11, 16)}${c.until ? `–${c.until}` : ''}` : ''
  const day = !c.near ? formatDate(c.at.slice(0, 10), 'd MMM') : ''
  const grow = stretchLabel(c)
  return (
    <button type="button" role="radio" aria-checked={on}
      className={`pm-link${on ? ' is-on' : ''}${c.inProgress ? ' is-now' : ''}`} onClick={onPick}
      title={grow ?? undefined}>
      <span className="pm-link-icon"><AppIcon name={LINK_ICON[c.kind]} size={15} /></span>
      <span className="pm-link-text">
        <b>{c.title || LINK_LABEL[c.kind]}</b>
        <small>{[LINK_LABEL[c.kind], c.detail, day, time].filter(Boolean).join(' · ')}</small>
        {grow && <small className="pm-link-grow">{grow}</small>}
        {c.place && <small className="pm-link-place"><AppIcon name="pin" size={10} />{c.place.location || t('miejsce wpisu')}</small>}
      </span>
      <em className="pm-link-when">{when(c)}</em>
    </button>
  )
}

const norm = (s: string) => s.toLocaleLowerCase(locale).normalize('NFD').replace(/[\u0300-\u036f]/g, '')

function LinkPicker({ photoId, data, loading, value, onChange: change }: {
  photoId: string; data?: PhotoLinks; loading: boolean; value: string | null
  onChange: (key: string | null, candidate?: PhotoLinkCandidate) => void
}) {
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  // the whole trip, asked for only once someone starts looking
  const allQ = useQuery<PhotoLinks>({
    queryKey: ['photos', photoId, 'links', 'all'],
    queryFn: () => photosApi.links(photoId, true),
    enabled: searching,
    staleTime: 60 * 1000,
    retry: false,
  })
  const list = data?.candidates ?? []
  const nearKeys = new Set(list.map(c => `${c.kind}:${c.id}`))
  const others = (allQ.data?.candidates ?? []).filter(c => !nearKeys.has(`${c.kind}:${c.id}`))
  const byKey = new Map(others.map(c => [`${c.kind}:${c.id}`, c]))
  // the chosen record from the search stays visible above the list
  const picked = value && !nearKeys.has(value) ? byKey.get(value) : undefined
  const known = new Set([...nearKeys, ...(picked ? [value as string] : [])])
  const stray = (data?.linked ?? []).filter(l => !known.has(`${l.kind}:${l.id}`))
  const q = norm(query.trim())
  // hands the chosen record along, so the form can take its place
  const onChange = (key: string | null) => {
    const all = [...list, ...others]
    change(key, key ? all.find(c => `${c.kind}:${c.id}` === key) : undefined)
  }
  const found = q ? others.filter(c => `${c.kind}:${c.id}` !== value && norm(`${c.title} ${c.detail} ${LINK_LABEL[c.kind]}`).includes(q)).slice(0, 12) : []
  if (loading) return <p className="pm-note">{t('Szukam, co działo się w tym czasie…')}</p>
  const pickedNote = (() => {
    const c = picked ?? list.find(x => `${x.kind}:${x.id}` === value)
    return c ? stretchLabel(c) : null
  })()
  return (
    <>
      <div className="pm-links" role="radiogroup" aria-label={t('Powiązanie zdjęcia')}>
        <button type="button" role="radio" aria-checked={value === null} className={`pm-link${value === null ? ' is-on' : ''}`} onClick={() => onChange(null)}>
          <span className="pm-link-icon"><AppIcon name="minus" size={15} /></span>
          <span className="pm-link-text"><b>{t('Bez powiązania')}</b><small>{t('Zdjęcie zostaje tylko w dniu podróży')}</small></span>
        </button>
        {stray.map(l => (
          <button key={`${l.kind}:${l.id}`} type="button" role="radio" aria-checked={value === `${l.kind}:${l.id}`}
            className={`pm-link${value === `${l.kind}:${l.id}` ? ' is-on' : ''}`} onClick={() => onChange(`${l.kind}:${l.id}`)}>
            <span className="pm-link-icon"><AppIcon name={LINK_ICON[l.kind]} size={15} /></span>
            <span className="pm-link-text"><b>{LINK_LABEL[l.kind]}</b><small>{t('obecne powiązanie')}</small></span>
          </button>
        ))}
        {picked && <LinkOption c={picked} on onPick={() => onChange(value)} />}
        {list.map(c => {
          const key = `${c.kind}:${c.id}`
          return <LinkOption key={key} c={c} on={value === key} onPick={() => onChange(key)} />
        })}
        {!list.length && !stray.length && !picked && <p className="pm-note">{t('W pobliżu tego momentu podróż nie ma aktywności, zakupów ani przejazdów.')}</p>}
      </div>
      {pickedNote && <p className="pm-note pm-link-grow">{t('Zdjęcie jest spoza godzin tej aktywności: po zapisaniu {what}.', { what: pickedNote })}</p>}
      <div className="pm-link-search">
        <input type="search" value={query} placeholder={t('Szukaj innej aktywności, zakupu albo przejazdu w tej podróży…')}
          onFocus={() => setSearching(true)} onChange={e => { setSearching(true); setQuery(e.target.value) }} />
        {q && (
          <div className="pm-links" role="radiogroup" aria-label={t('Wyniki wyszukiwania')}>
            {allQ.isLoading && <p className="pm-note">{t('Wczytywanie…')}</p>}
            {found.map(c => {
              const key = `${c.kind}:${c.id}`
              return <LinkOption key={key} c={c} on={value === key} onPick={() => { onChange(key); setQuery('') }} />
            })}
            {!allQ.isLoading && !found.length && <p className="pm-note">{t('Nic takiego w tej podróży.')}</p>}
          </div>
        )}
      </div>
    </>
  )
}

// --- Metadata editor modal ---
export default function PhotoMetaModal({
  photo,
  travelName,
  onSaved,
  onClose,
  onStep,
  canStep,
}: {
  photo: Photo
  /** Shown as a read-only line when set — the Photo Editor mixes photos from
   *  every travel, so it's the only place a viewer can tell where one is from. */
  travelName?: string
  onSaved: (updated: Photo) => void
  onClose: () => void
  /** Save and move to the previous (-1) or next (1) photo instead of closing;
   *  the caller swaps `photo` (and remounts the modal with `key`). */
  onStep?: (dir: -1 | 1) => void
  canStep?: { prev: boolean; next: boolean }
}) {
  const qc = useQueryClient()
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

  // A place set by coordinates alone gets its name from reverse geocoding —
  // unless the person typed a name themselves (then only on request).
  const nameTouched = useRef(false)
  const [naming, setNaming] = useState(false)
  const fillName = async (coords: string, force = false) => {
    if (!force && nameTouched.current) return
    const c = parseCoordInput(coords)
    if (!c) return
    setNaming(true)
    const name = await reverseGeocode(c[0], c[1])
    setNaming(false)
    if (name) { set('location', name); if (force) nameTouched.current = false }
  }

  const isVideo = photo.mediaType === 'video'
  // A frame linked from the NAS: the file itself is read-only, so only the
  // place it was taken (and its name) can be set — everything else comes from
  // the file and is shown for reference.
  const isLibrary = photo.source === 'library'

  const exifQ = useQuery<PhotoExif>({
    queryKey: queryKeys.photos.exif(photo.id),
    queryFn: () => photosApi.exif(photo.id),
    staleTime: 10 * 60 * 1000,
    retry: false,
  })
  const linksQ = useQuery<PhotoLinks>({
    queryKey: ['photos', photo.id, 'links'],
    queryFn: () => photosApi.links(photo.id),
    retry: false,
  })
  const linkedKey = linksQ.data?.linked[0] ? `${linksQ.data.linked[0].kind}:${linksQ.data.linked[0].id}` : null
  const [link, setLink] = useState<string | null | undefined>(undefined)
  const chosenLink = link === undefined ? linkedKey : link

  // the record's place: filled in when the photo has none (or only the one a
  // record gave it a moment ago), otherwise offered; the fields stay editable
  const [picked, setPicked] = useState<PhotoLinkCandidate | undefined>(undefined)
  const chosen = picked ?? (chosenLink ? linksQ.data?.candidates.find(c => `${c.kind}:${c.id}` === chosenLink) : undefined)
  const recordPlace = chosenLink ? chosen?.place ?? null : null
  const autoPlaced = useRef<string | null>(null)
  const original = useRef({ coordinates: coordsToString(photo.coordinates), location: photo.location ?? '' })
  const usePlace = (p: PhotoLinkPlace, key: string) => {
    set('coordinates', coordsToString(p.coordinates))
    if (p.location && !nameTouched.current) set('location', p.location)
    autoPlaced.current = key
  }
  const chooseLink = (key: string | null, c?: PhotoLinkCandidate) => {
    setLink(key)
    setPicked(c)
    const auto = autoPlaced.current !== null
    if (key && c?.place && (!parseCoordInput(form.coordinates) || auto)) usePlace(c.place, key)
    else if (auto) {
      // the place came from the previous choice: back to what the photo had
      set('coordinates', original.current.coordinates)
      if (!nameTouched.current) set('location', original.current.location)
      autoPlaced.current = null
    }
  }
  const facts = fileFacts(photo, exifQ.data)

  const saveLink = async () => {
    if (link === undefined || link === linkedKey) return
    const [kind, id] = link ? link.split(':') as [PhotoLinkKind, string] : [null, undefined]
    await editorApi.linkPhoto(photo.id, kind, id)
    qc.invalidateQueries({ queryKey: ['photos', photo.id, 'links'] })
    qc.invalidateQueries({ queryKey: ['photos', photo.id, 'links', 'all'] })
    if (photo.travelId) {
      qc.invalidateQueries({ queryKey: queryKeys.travels.expenseItems(photo.travelId) })
      qc.invalidateQueries({ queryKey: queryKeys.travels.transport(photo.travelId) })
      qc.invalidateQueries({ queryKey: queryKeys.travels.expenses(photo.travelId) })
    }
    qc.invalidateQueries({ queryKey: ['expense-items'] })
    qc.invalidateQueries({ queryKey: ['transport'] })
  }

  const handleSave = async (e: React.FormEvent | null, step?: -1 | 1) => {
    e?.preventDefault()
    const leave = () => (step && onStep ? onStep(step) : onClose())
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
        // the link (a record's photo list) and the place (the NAS row) are
        // separate writes: send them together
        const libPatch = { coordinates: patch.coordinates ?? null, location: form.location || null }
        await Promise.all([saveLink(), libraryApi.patchItem(photo.id, libPatch)])
        onSaved({ ...photo, coordinates: libPatch.coordinates ?? undefined, location: libPatch.location ?? undefined } as Photo)
        leave()
        return
      }
      await saveLink()
      await editorApi.updatePhoto(photo.id, patch as Record<string, unknown>)
      onSaved({ ...photo, ...patch } as Photo)
      leave()
    } catch {
      setError(t('Błąd zapisu.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <EditorModal
      title={isVideo ? t('Metadane wideo') : t('Metadane zdjęcia')}
      subtitle={[travelName, photo.filename || photo.id].filter(Boolean).join(' · ')}
      icon={<AppIcon name={isVideo ? 'video' : 'camera'} size={22} />}
      maxWidth={820}
      onClose={onClose}
      onSubmit={e => void handleSave(e)}
      extraActions={onStep && (
        <>
          <button type="button" className="btn-secondary" disabled={saving || !canStep?.prev}
            onClick={() => void handleSave(null, -1)} title={t('Zapisz i przejdź do poprzedniego zdjęcia')}>
            <ChevronLeft size={14} /> {t('Zapisz i poprzednie')}
          </button>
          <button type="button" className="btn-secondary" disabled={saving || !canStep?.next}
            onClick={() => void handleSave(null, 1)} title={t('Zapisz i przejdź do następnego zdjęcia')}>
            {t('Zapisz i następne')} <ChevronRight size={14} />
          </button>
        </>
      )}
      saving={saving}
      saveLabel={t('Zapisz')}
      error={error}
    >
      <div className="pm">
        <section className="pm-top">
          <div className="pm-preview">
            <MediaImage sources={[photo.thumbnailPath, photo.imagePath, (photo as Photo & { url?: string }).url]} alt=""
              fallback={<AppIcon name={isVideo ? 'video' : 'photo'} size={28} />} />
            {isLibrary && <span className="pm-badge">NAS</span>}
          </div>
          <dl className="pm-facts">
            {facts.map(([label, value, note]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd title={value}>{value}{note && <small> · {note}</small>}</dd>
              </div>
            ))}
            {exifQ.isLoading && <div><dt>{t('Plik')}</dt><dd className="pm-muted">{t('Wczytywanie…')}</dd></div>}
            {exifQ.isError && isLibrary && <div><dt>{t('Plik')}</dt><dd className="pm-muted">{t('NAS nie odpowiada')}</dd></div>}
          </dl>
        </section>

        <section className="pm-section">
          <div className="editor-modal-section-label">{t('Powiązanie')}</div>
          <p className="pm-note">{t('Zdjęcie przypięte do aktywności, zakupu albo przejazdu pokazuje się też przy tym wpisie.')}</p>
          <LinkPicker photoId={photo.id} data={linksQ.data} loading={linksQ.isLoading} value={chosenLink} onChange={chooseLink} />
        </section>

        <section className="pm-section">
          <div className="editor-modal-section-label">{t('Lokalizacja')}</div>
          <LocationPicker
            label={isVideo ? t('Miejsce nagrania') : t('Miejsce zdjęcia')}
            coordinates={form.coordinates}
            placeholder={t('Nazwa miejsca, adres albo współrzędne (np. 52.2297,21.0122)')}
            onChange={(coords, addr) => {
              autoPlaced.current = null  // set by hand now: a later link choice leaves it alone
              set('coordinates', coords)
              if (addr) set('location', addr)
              else if (coords) fillName(coords)
            }}
          />
          {recordPlace && chosenLink && (autoPlaced.current === chosenLink ? (
            <p className="pm-note pm-place-from"><AppIcon name="pin" size={12} />
              {t('Miejsce wzięte z wpisu „{title}”. Możesz je zmienić.', { title: chosen?.title || LINK_LABEL[chosen?.kind ?? 'activity'] })}
              {recordPlace.detail && <small> · {recordPlace.detail}</small>}</p>
          ) : coordsToString(recordPlace.coordinates) !== form.coordinates && (
            <div className="pm-place-offer">
              <span><AppIcon name="pin" size={12} />{t('Miejsce z wpisu „{title}”: {place}', { title: chosen?.title || LINK_LABEL[chosen?.kind ?? 'activity'], place: recordPlace.location || coordsToString(recordPlace.coordinates) })}</span>
              <button type="button" className="btn-secondary" onClick={() => usePlace(recordPlace, chosenLink)}>{t('Użyj')}</button>
            </div>
          ))}
          <div className="field pm-place-name">
            <label>{t('Nazwa miejsca')}</label>
            <div className="pm-place-row">
              <input type="text" value={form.location} onChange={e => { nameTouched.current = true; set('location', e.target.value) }}
                placeholder={t('np. Museo Egizio, Turyn')} />
              <button type="button" className="btn-secondary" disabled={!parseCoordInput(form.coordinates) || naming}
                onClick={() => fillName(form.coordinates, true)} title={t('Odczytaj nazwę miejsca ze współrzędnych')}>
                {naming ? t('Szukam…') : t('Nazwa z mapy')}
              </button>
            </div>
          </div>
          <StayHints travelId={photo.travelId} date={isLibrary ? photo.date : form.date} coordinates={form.coordinates}
            onPick={(coords, label) => { autoPlaced.current = null; if (coords) set('coordinates', coords); set('location', label) }} />
          <NearbyGpsPhotos photoId={photo.id} coordinates={form.coordinates}
            onPick={(coords, label) => { autoPlaced.current = null; set('coordinates', coords); if (label) set('location', label); else fillName(coords) }} />
          {isLibrary && (
            <p className="pm-note">
              {photo.gpsSource === 'exif'
                ? t('Współrzędne odczytane z pliku. Zmiana zostanie zapisana w aplikacji — plik na NAS-ie zostaje nietknięty.')
                : t('Plik nie ma GPS. Wskaż miejsce, a zdjęcie pojawi się na mapie; plik na NAS-ie zostaje nietknięty.')}
            </p>
          )}
        </section>

        {!isLibrary && (
          <section className="pm-section">
            <div className="editor-modal-section-label">{t('Opis')}</div>
            <div className="field">
              <label>{t('Opis')}</label>
              <textarea value={form.description} onChange={e => set('description', e.target.value)} rows={3}
                placeholder={isVideo ? t('Co widać na nagraniu...') : t('Co widać na zdjęciu...')} />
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
            <div className="form-row" style={{ gap: '0.75rem' }}>
              <TagInput label={t('Tagi')} values={form.tags} onChange={v => set('tags', v)} placeholder={t('np. zachód słońca, góry...')} />
              <TagInput label={isVideo ? t('Osoby na nagraniu') : t('Osoby na zdjęciu')} values={form.people} onChange={v => set('people', v)} placeholder={t('np. Adam, Kasia...')} />
            </div>
          </section>
        )}

        {!isLibrary && !isVideo && (
          <details className="pm-section pm-exif-edit">
            <summary className="editor-modal-section-label">{t('Popraw dane techniczne (EXIF)')}</summary>
            <div className="form-row" style={{ gap: '0.75rem' }}>
              <div className="field">
                <label>{t('Aparat')}</label>
                <input type="text" value={form.camera} onChange={e => set('camera', e.target.value)} placeholder={t('np. Sony A7 IV')} />
              </div>
              <div className="field">
                <label>{t('Obiektyw')}</label>
                <input type="text" value={form.lens} onChange={e => set('lens', e.target.value)} placeholder={t('np. FE 35mm f/1.8')} />
              </div>
            </div>
            <div className="form-row pm-exif-row">
              <div className="field">
                <label>{t('Ogniskowa')}</label>
                <input type="text" value={form.focalLength} onChange={e => set('focalLength', e.target.value)} placeholder="35mm" />
              </div>
              <div className="field">
                <label>{t('Przysłona')}</label>
                <input type="text" value={form.aperture} onChange={e => set('aperture', e.target.value)} placeholder="f/2.8" />
              </div>
              <div className="field">
                <label>{t('Czas naświetlania')}</label>
                <input type="text" value={form.shutterSpeed} onChange={e => set('shutterSpeed', e.target.value)} placeholder="1/250" />
              </div>
              <div className="field">
                <label>ISO</label>
                <input type="number" min="0" value={form.iso} onChange={e => set('iso', e.target.value)} placeholder="400" />
              </div>
            </div>
          </details>
        )}
      </div>
    </EditorModal>
  )
}
