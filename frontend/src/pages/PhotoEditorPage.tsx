import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import { AlertTriangle, Check, Copy, Info, Loader2, MapPin, MapPinOff, Play, Trash2, Upload, X } from 'lucide-react'
import { photosApi } from '../api/index'
import { travelsApi } from '../api/travels'
import { editorApi } from '../api/editor'
import { bulkApi } from '../api/bulk'
import { queryKeys } from '../config/queryKeys'
import { useUIStore } from '../stores/uiStore'
import { MAP_PROVIDERS, DEFAULT_MAP_PROVIDER } from '../config/mapProviders'
import { extractExif, type ExifData } from '../utils/exif'
import { hasCoordinates, parseCoordinates } from '../utils/photoCoords'
import MediaImage from '../components/ui/MediaImage'
import PhotoMetaModal from '../components/photos/PhotoMetaModal'
import { imgUrl } from '../utils/imageUrl'
import { isImageFile } from '../utils/fileType'
import type { Photo, PaginatedResponse, TravelSummary } from '../types'
import FilterBar, { FilterToggle } from '../components/ui/FilterBar'
import LocationHints from '../components/photos/LocationHints'
import type { LocationHint } from '../types/locationHints'

const PER_PAGE = 60

interface StagedFile {
  id: string
  file: File
  preview: string
  exif: ExifData
  status: 'unmatched' | 'uploading' | 'error'
  travelId?: string
  errorMessage?: string
}

function uploadErrorMessage(err: unknown): string {
  const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
  if (typeof detail === 'string' && detail) return detail
  return (err as { message?: string })?.message || 'Nieznany błąd wgrywania'
}

/** A photo's EXIF date matches a travel when it falls in [startDate, endDate].
 *  Ambiguous (0 or 2+ matches) dates fall back to manual assignment. */
function matchTravel(date: string | undefined, travels: TravelSummary[]): TravelSummary | undefined {
  if (!date) return undefined
  const matches = travels.filter(t => t.startDate && t.endDate && date >= t.startDate && date <= t.endDate)
  return matches.length === 1 ? matches[0] : undefined
}

function photoMarkerIcon(selected: boolean) {
  return L.divIcon({
    className: 'photo-editor-marker',
    html: `<div style="width:12px;height:12px;border-radius:50%;background:${selected ? '#f97316' : '#6366f1'};border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.35)"></div>`,
    iconSize: [12, 12],
    iconAnchor: [6, 6],
  })
}

function hintMarkerIcon(n: number, active: boolean) {
  return L.divIcon({
    className: 'loc-hint-marker',
    html: `<div class="loc-hint-pin${active ? ' is-active' : ''}">${n}</div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  })
}

/** Flies to the focused hint, or frames all hints when the selection changes. */
function HintCamera({ hints, focus }: { hints: LocationHint[]; focus: number | null }) {
  const map = useMap()
  const key = hints.map(h => h.coordinates.join(',')).join('|')
  useEffect(() => {
    if (focus != null && hints[focus]) {
      map.flyTo(hints[focus].coordinates, Math.max(map.getZoom(), 14), { duration: 0.6 })
    } else if (hints.length) {
      const b = L.latLngBounds(hints.slice(0, 8).map(h => h.coordinates))
      map.flyToBounds(b.pad(0.3), { maxZoom: 14, duration: 0.6 })
    }
  }, [focus, key]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

function ClickCatcher({ onClick }: { onClick: (lat: number, lng: number) => void }) {
  useMapEvents({ click(e) { onClick(e.latlng.lat, e.latlng.lng) } })
  return null
}

export default function PhotoEditorPage() {
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const [staged, setStaged] = useState<StagedFile[]>([])
  const [onlyMissing, setOnlyMissing] = useState(false)
  const [onlyDuplicates, setOnlyDuplicates] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [duplicateWarnings, setDuplicateWarnings] = useState<string[]>([])
  const [tagging, setTagging] = useState(false)
  const [viewingPhoto, setViewingPhoto] = useState<Photo | null>(null)
  const { mapProvider } = useUIStore()
  const provider = MAP_PROVIDERS[mapProvider] ?? MAP_PROVIDERS[DEFAULT_MAP_PROVIDER]
  const sentinelRef = useRef<HTMLDivElement>(null)
  const [hintFocus, setHintFocus] = useState<number | null>(null)

  const { data: travels = [] } = useQuery<TravelSummary[]>({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })
  const travelNameById = useMemo(() => new Map(travels.map(t => [t.id, t.name])), [travels])

  // Server-accurate — client only ever sees the pages it has fetched so far,
  // which undercounts "missing" until every page has loaded.
  const { data: meta } = useQuery({
    queryKey: queryKeys.photos.meta(),
    queryFn: photosApi.meta,
  })

  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useInfiniteQuery<PaginatedResponse<Photo>>({
      queryKey: queryKeys.photos.all({ perPage: PER_PAGE, scope: 'photo-editor', sort: 'missing_location' }),
      queryFn: ({ pageParam }) => photosApi.list({ page: pageParam, per_page: PER_PAGE, sort: 'missing_location' }),
      initialPageParam: 1,
      getNextPageParam: lastPage => (lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined),
    })

  // True infinite scroll — fetch the next page as soon as the sentinel below
  // the grid enters view, instead of waiting for a "load more" click.
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasNextPage) return
    const observer = new IntersectionObserver(
      entries => { if (entries[0].isIntersecting && !isFetchingNextPage) fetchNextPage() },
      { rootMargin: '600px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  const allPhotos = useMemo(() => data?.pages.flatMap(p => p.items) ?? [], [data])
  const missingCount = meta?.missingLocation ?? 0
  const markers = useMemo(() => allPhotos.filter(hasCoordinates), [allPhotos])

  // Same original upload size ⇒ likely the same file uploaded twice. A cheap,
  // no-hash signal (see backend find_duplicate_photo) — false positives are
  // just an unnecessary nudge, not a data problem.
  const duplicateIds = useMemo(() => {
    const bySize = new Map<number, string[]>()
    for (const p of allPhotos) {
      if (p.fileSize == null) continue
      const ids = bySize.get(p.fileSize) ?? []
      ids.push(p.id)
      bySize.set(p.fileSize, ids)
    }
    const ids = new Set<string>()
    for (const group of bySize.values()) if (group.length > 1) group.forEach(id => ids.add(id))
    return ids
  }, [allPhotos])

  // "where was I then?" — recorder, transport in progress, stay, activities, geotagged photos
  const selectedIds = useMemo(() => [...selected].sort(), [selected])
  const { data: hints, isFetching: hintsLoading } = useQuery({
    queryKey: queryKeys.photos.locationHints(selectedIds),
    queryFn: () => photosApi.locationHints(selectedIds),
    enabled: selectedIds.length > 0,
    staleTime: 60_000,
  })
  useEffect(() => { setHintFocus(null) }, [selectedIds])
  const hintList = selectedIds.length > 0 ? hints?.hints ?? [] : []

  const photos = allPhotos.filter(p =>
    (!onlyMissing || !hasCoordinates(p)) && (!onlyDuplicates || duplicateIds.has(p.id))
  )

  // Prefix match — also covers queryKeys.photos.meta() (['photos', 'meta']).
  const invalidatePhotos = () => void queryClient.invalidateQueries({ queryKey: ['photos'] })

  // ── bulk upload with EXIF-date → travel matching ──────────────────────────
  const uploadStaged = async (entry: StagedFile, travelId: string) => {
    setStaged(prev => prev.map(e => (e.id === entry.id ? { ...e, status: 'uploading', travelId } : e)))
    try {
      const result = await editorApi.uploadPhoto(travelId, entry.file, entry.exif as Record<string, unknown>)
      setStaged(prev => prev.filter(e => e.id !== entry.id))
      if (result?.duplicateOfId) setDuplicateWarnings(prev => [...prev, entry.file.name])
      invalidatePhotos()
    } catch (err) {
      setStaged(prev => prev.map(e => (e.id === entry.id
        ? { ...e, status: 'error', errorMessage: uploadErrorMessage(err) }
        : e)))
    }
  }

  const handleFiles = async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter(isImageFile)
    if (fileArray.length === 0) return

    const entries = await Promise.all(fileArray.map(async (file, i) => {
      const exif = await extractExif(file)
      const travel = matchTravel(exif.date, travels)
      const entry: StagedFile = {
        id: `${Date.now()}-${i}`,
        file,
        preview: URL.createObjectURL(file),
        exif,
        status: 'unmatched',
      }
      return { entry, travelId: travel?.id }
    }))

    const toStage = entries.filter(({ travelId }) => !travelId).map(({ entry }) => entry)
    if (toStage.length > 0) setStaged(prev => [...prev, ...toStage])

    for (const { entry, travelId } of entries) {
      if (travelId) void uploadStaged(entry, travelId)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files.length > 0) void handleFiles(e.dataTransfer.files)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) void handleFiles(e.target.files)
    e.target.value = ''
  }

  // ── selection + map tagging ────────────────────────────────────────────────
  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleMapClick = async (lat: number, lng: number) => {
    if (selected.size === 0) return
    setTagging(true)
    try {
      await bulkApi.setPhotoCoordinates([...selected], [lat, lng])
      setSelected(new Set())
      invalidatePhotos()
    } finally {
      setTagging(false)
    }
  }

  const applyHint = (hint: LocationHint) => handleMapClick(hint.coordinates[0], hint.coordinates[1])

  const clearSelectedLocation = async () => {
    if (selected.size === 0) return
    setTagging(true)
    try {
      await bulkApi.setPhotoCoordinates([...selected], null)
      setSelected(new Set())
      invalidatePhotos()
    } finally {
      setTagging(false)
    }
  }

  return (
    <div className="page-container photo-editor-page">
      <div
        className={`photo-drop-zone${dragOver ? ' drag-over' : ''}`}
        onDrop={handleDrop}
        onDragOver={e => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onClick={() => fileInputRef.current?.click()}
        style={{ cursor: 'pointer' }}
      >
        <Upload size={24} style={{ marginBottom: '0.4rem' }} />
        <div>Przeciągnij zdjęcia tutaj lub <span style={{ color: 'var(--accent-primary)', textDecoration: 'underline' }}>kliknij aby wybrać</span></div>
        <input ref={fileInputRef} type="file" multiple accept="image/*" hidden onChange={handleFileChange} />
      </div>

      {staged.length > 0 && (
        <div className="photo-editor-staged">
          <div className="photo-editor-staged-head">Do przypisania — nie udało się rozpoznać podróży po dacie ({staged.length})</div>
          {staged.map(entry => (
            <div key={entry.id} className="photo-editor-staged-row">
              <img src={entry.preview} alt={entry.file.name} />
              <div className="photo-editor-staged-info">
                <span>{entry.file.name}</span>
                {entry.exif.date && <span className="photo-editor-staged-date">{entry.exif.date}</span>}
                {entry.status === 'error' && (
                  <span className="photo-editor-staged-error"><AlertTriangle size={12} /> {entry.errorMessage}</span>
                )}
              </div>
              <select
                disabled={entry.status === 'uploading'}
                defaultValue=""
                onChange={e => { if (e.target.value) void uploadStaged(entry, e.target.value) }}
              >
                <option value="" disabled>Wybierz podróż…</option>
                {travels.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              {entry.status === 'uploading'
                ? <Loader2 className="app-spin" size={16} />
                : <button type="button" onClick={() => setStaged(prev => prev.filter(e => e.id !== entry.id))} title="Odrzuć"><X size={14} /></button>}
            </div>
          ))}
        </div>
      )}

      {duplicateWarnings.length > 0 && (
        <div className="photo-editor-dup-warning">
          <AlertTriangle size={14} />
          <span>Możliwe duplikaty (ten sam rozmiar co już wgrane zdjęcie): {duplicateWarnings.join(', ')}</span>
          <button type="button" onClick={() => setDuplicateWarnings([])}><X size={12} /></button>
        </div>
      )}

      <FilterBar
        className="photo-editor-filters"
        activeCount={(onlyMissing ? 1 : 0) + (onlyDuplicates ? 1 : 0)}
        onReset={() => { setOnlyMissing(false); setOnlyDuplicates(false) }}
        trail={selected.size > 0 ? (
          <>
            <span className="photo-editor-selection-count">Zaznaczono: {selected.size}</span>
            <button type="button" className="fb-pill" onClick={() => setSelected(new Set())}>
              <span className="fb-pill__value">Wyczyść zaznaczenie</span>
            </button>
            <button type="button" className="fb-reset" onClick={clearSelectedLocation} disabled={tagging}>
              <Trash2 size={13} /> <span>Usuń lokalizację</span>
            </button>
          </>
        ) : undefined}
      >
        <FilterToggle label="Bez lokalizacji" icon="pin" count={missingCount}
          active={onlyMissing} onToggle={() => setOnlyMissing(v => !v)} />
        <FilterToggle label="Duplikaty" icon="copy" count={duplicateIds.size}
          active={onlyDuplicates} onToggle={() => setOnlyDuplicates(v => !v)} />
      </FilterBar>

      {isLoading ? (
        <div className="sheet-empty"><Loader2 className="app-spin" /> Ładowanie zdjęć…</div>
      ) : photos.length === 0 ? (
        <div className="sheet-empty">
          {onlyDuplicates ? 'Nie znaleziono duplikatów.' : onlyMissing ? 'Wszystkie zdjęcia mają lokalizację.' : 'Brak zdjęć.'}
        </div>
      ) : (
        <>
          <div className="photos-upload-grid">
            {photos.map(photo => {
              const isSelected = selected.has(photo.id)
              const missing = !hasCoordinates(photo)
              const isDuplicate = duplicateIds.has(photo.id)
              const isVideo = photo.mediaType === 'video'
              return (
                <div
                  key={photo.id}
                  className={`photo-thumb photo-editor-thumb${isSelected ? ' selected' : ''}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleSelect(photo.id)}
                  onKeyDown={e => { if (e.key === 'Enter') toggleSelect(photo.id) }}
                  title={photo.filename}
                >
                  {isVideo ? (
                    <video src={imgUrl(photo.thumbnailPath || photo.imagePath)} muted playsInline preload="metadata" />
                  ) : (
                    <MediaImage
                      sources={[photo.thumbnailPath, photo.imagePath]}
                      alt={photo.filename}
                      loading="lazy"
                    />
                  )}
                  {isVideo && <div className="photo-editor-thumb-play"><Play size={20} fill="white" /></div>}
                  {isSelected && <div className="photo-editor-thumb-check"><Check size={14} /></div>}
                  {missing && (
                    <div className="photo-editor-thumb-nogps" title="Brak współrzędnych GPS"><MapPinOff size={12} /></div>
                  )}
                  {isDuplicate && (
                    <div className="photo-editor-thumb-dup" title="Możliwy duplikat (ten sam rozmiar pliku)"><Copy size={11} /></div>
                  )}
                  <button
                    type="button"
                    className="photo-editor-thumb-info"
                    onClick={e => { e.stopPropagation(); setViewingPhoto(photo) }}
                    title="Szczegóły"
                  >
                    <Info size={13} />
                  </button>
                </div>
              )
            })}
          </div>
          <div ref={sentinelRef} style={{ textAlign: 'center', padding: '1rem' }}>
            {isFetchingNextPage && <Loader2 className="app-spin" />}
          </div>
        </>
      )}

      <div className="photo-editor-map-section">
        <div className={`photo-editor-map-instruction${selected.size > 0 ? ' active' : ''}`}>
          <MapPin size={16} />
          {selected.size > 0
            ? <span>Kliknij punkt na mapie, aby ustawić lokalizację <strong>{selected.size}</strong> zaznaczonym zdjęciom.</span>
            : <span>Zaznacz zdjęcia powyżej, a potem kliknij punkt na mapie, aby ustawić im lokalizację.</span>}
        </div>
        <div className={`photo-editor-map-grid${selected.size > 0 ? ' has-hints' : ''}`}>
        {selected.size > 0 && (
          <LocationHints
            data={hints}
            loading={hintsLoading && !hints}
            active={hintFocus}
            onFocus={setHintFocus}
            onApply={applyHint}
            busy={tagging}
          />
        )}
        <div className="photo-editor-map-pane map-panel">
          <MapContainer center={[52.0, 19.0]} zoom={5} style={{ height: '100%', width: '100%' }} scrollWheelZoom>
            <TileLayer url={provider.url} attribution={provider.attribution} />
            <ClickCatcher onClick={handleMapClick} />
            <HintCamera hints={hintList} focus={hintFocus} />
            {hintList.map((h, i) => (
              <Marker
                key={`hint-${i}-${h.coordinates.join(',')}`}
                position={h.coordinates}
                icon={hintMarkerIcon(i + 1, hintFocus === i)}
                zIndexOffset={1000 - i}
                eventHandlers={{ click: () => setHintFocus(i) }}
              />
            ))}
            {markers.map(photo => {
              const position = parseCoordinates(photo.coordinates)
              if (!position) return null
              return (
                <Marker
                  key={photo.id}
                  position={position}
                  icon={photoMarkerIcon(selected.has(photo.id))}
                  eventHandlers={{ click: () => toggleSelect(photo.id) }}
                />
              )
            })}
          </MapContainer>
        </div>
        </div>
      </div>

      {viewingPhoto && (
        <PhotoMetaModal
          photo={viewingPhoto}
          travelName={travelNameById.get(viewingPhoto.travelId)}
          onSaved={() => invalidatePhotos()}
          onClose={() => setViewingPhoto(null)}
        />
      )}
    </div>
  )
}
