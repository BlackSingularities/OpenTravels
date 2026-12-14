import VideoMark, { needsVideoTag } from '../../components/ui/VideoMark'
import { useModule } from '../../hooks/useInstance'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from '../../lib/leaflet-react'
import L from 'leaflet'
import {
  AlertTriangle, Check, CheckSquare, Eye, EyeOff, FolderTree, HardDrive, Info, Loader2, MapPin, MapPinOff, Search, Star,
  Trash2, Upload, X, Luggage, Settings,
} from '../../components/icons/symbols'
import { photosApi } from '../../api/index'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { bulkApi } from '../../api/bulk'
import { libraryApi } from '../../api/library'
import { queryKeys } from '../../config/queryKeys'
import { useMapTiles } from '../../hooks/useMapTiles'
import { useAuthStore } from '../../stores/authStore'
import { extractExif, type ExifData } from '../../utils/exif'
import { hasCoordinates, parseCoordinates } from '../../utils/photoCoords'
import { imgUrl } from '../../utils/imageUrl'
import { isImageFile } from '../../utils/fileType'
import QueuedImage from '../../components/ui/QueuedImage'
import PhotoMetaModal from '../../components/photos/PhotoMetaModal'
import LocationHints from '../../components/photos/LocationHints'
import LinkSuggestions from './LinkSuggestions'
import AppIcon from '../../components/icons/AppIcon'
import { confirm } from '../../components/ui/confirm'
import { EdChips, EdEmpty, EdStep, dayLabel, useEdToast } from '../editor-kit/EditorKit'
import { FilterPill, FilterSearch, FilterToggle } from '../../components/ui/FilterBar'
import type { LocationHint } from '../../types/locationHints'
import type { PaginatedResponse, Photo, TravelSummary } from '../../types'
import { locale, t, tn } from '../../i18n'

const PER_PAGE = 90

type Source = 'all' | 'library' | 'upload'
type Gps = 'all' | 'no' | 'yes'
type View = 'visible' | 'hidden'

interface Staged { id: string; file: File; preview: string; exif: ExifData; status: 'unmatched' | 'uploading' | 'error'; error?: string }

const errText = (err: unknown) => {
  const d = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
  return (typeof d === 'string' && d) || (err as { message?: string })?.message || t('Nieznany błąd')
}
const matchTravel = (date: string | undefined, travels: TravelSummary[]) => {
  if (!date) return undefined
  const m = travels.filter(trip => trip.startDate && trip.endDate && date >= trip.startDate && date <= trip.endDate)
  return m.length === 1 ? m[0] : undefined
}
const fmtDay = (iso?: string) => iso && /^\d{4}-\d{2}-\d{2}/.test(iso)
  ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : ''
/** Time of day when known (the day is the heading above), otherwise the date. */
const fmtTile = (p: Photo) => {
  const iso = p.date || ''
  const dayOnly = p.dateSource === 'folder' || p.dateSource === 'month' || !/T\d{2}:\d{2}/.test(iso)
  return dayOnly ? (p.time ? p.time.slice(0, 5) : fmtDay(iso)) : iso.slice(11, 16)
}
const isLib = (p: Photo) => p.source === 'library' || p.id.startsWith('lib:')

/**
 * Photo workbench shared by the global photo editor and the travel editor's
 * Photos step. Most frames are linked from the NAS (indexed, never copied):
 * they can be placed on the map, starred, hidden or moved to another travel,
 * but not deleted. Uploads are the smaller part and keep upload/delete.
 */
export default function PhotoWorkbench({ travelId }: { travelId?: string }) {
  const qc = useQueryClient()
  const { isAdmin } = useAuthStore()
  const canUpload = useModule('photo_upload')
  const hasLibrary = useModule('library')
  const scoped = !!travelId
  const [source, setSource] = useState<Source>('all')
  const [gps, setGps] = useState<Gps>('all')
  const [view, setView] = useState<View>('visible')
  const [travelFilter, setTravelFilter] = useState<string>('all')
  const [year, setYear] = useState('')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [missingFirst, setMissingFirst] = useState(true)
  // the grid, or the list of proposed links to the trip's records
  const [mode, setMode] = useState<'grid' | 'links'>('grid')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const lastClicked = useRef<number | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useEdToast()
  const setToast = (m: { tone: 'ok' | 'bad'; text: string }) => toast.show(m.text, m.tone)
  const [details, setDetails] = useState<Photo | null>(null)
  const [staged, setStaged] = useState<Staged[]>([])
  const [uploadingCount, setUploadingCount] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [hintFocus, setHintFocus] = useState<number | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const sentinel = useRef<HTMLDivElement>(null)

  useEffect(() => { const timer = window.setTimeout(() => setSearch(q.trim()), 350); return () => window.clearTimeout(timer) }, [q])

  const { data: travels = [] } = useQuery<TravelSummary[]>({ queryKey: queryKeys.travels.all(), queryFn: () => travelsApi.list() })
  const travelName = useMemo(() => new Map(travels.map(trip => [trip.id, trip.name])), [travels])
  const { data: meta } = useQuery({ queryKey: queryKeys.photos.meta(), queryFn: photosApi.meta })

  const scopeTravel = travelId ?? (travelFilter === 'all' ? undefined : travelFilter)
  const params = {
    travel_id: scopeTravel, source: source === 'all' ? undefined : source, gps: gps === 'all' ? undefined : gps,
    year: year || undefined, search: search || undefined, sort: missingFirst ? 'missing_location' : undefined,
  }
  const listKey = ['photos', 'workbench', view, params] as const
  const { data, isLoading, isError, fetchNextPage, hasNextPage, isFetchingNextPage, refetch } = useInfiniteQuery<PaginatedResponse<Photo>>({
    queryKey: listKey,
    queryFn: ({ pageParam }) => view === 'hidden'
      ? libraryApi.list({ hidden: 'only', travel_id: scopeTravel, gps: params.gps, year: params.year, search: params.search, page: pageParam, per_page: PER_PAGE })
      : photosApi.list({ ...params, page: pageParam, per_page: PER_PAGE }),
    initialPageParam: 1,
    getNextPageParam: last => (last.page < last.totalPages ? last.page + 1 : undefined),
  })
  // Composition of what is in scope: NAS vs uploads vs no location (cheap count-only requests).
  const countOf = (extra: object) => photosApi.list({ travel_id: scopeTravel, per_page: 1, page: 1, ...extra }).then((r: PaginatedResponse<Photo>) => r.total)
  const { data: counts } = useQuery({
    queryKey: ['photos', 'workbench-counts', scopeTravel ?? 'all'],
    queryFn: async () => {
      const [nas, up, noGps] = await Promise.all([countOf({ source: 'library' }), countOf({ source: 'upload' }), countOf({ gps: 'no' })])
      return { nas, up, noGps, all: nas + up }
    },
  })

  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasNextPage) return
    const io = new IntersectionObserver(e => { if (e[0].isIntersecting && !isFetchingNextPage) fetchNextPage() }, { rootMargin: '800px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  const photos = useMemo(() => data?.pages.flatMap(p => p.items) ?? [], [data])
  const total = data?.pages[0]?.total ?? 0
  useEffect(() => { setSelected(new Set()); lastClicked.current = null }, [view, source, gps, travelFilter, year, search, travelId])

  const byId = useMemo(() => new Map(photos.map(p => [p.id, p])), [photos])
  const sel = [...selected].map(id => byId.get(id)).filter((p): p is Photo => !!p)
  const selLib = sel.filter(isLib), selUp = sel.filter(p => !isLib(p))

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['photos'] })
    qc.invalidateQueries({ queryKey: ['library'] })
    if (travelId) qc.invalidateQueries({ queryKey: queryKeys.travels.photos(travelId) })
  }
  const run = async (label: string, fn: () => Promise<unknown>, clear = true) => {
    setBusy(true)
    try { await fn(); setToast({ tone: 'ok', text: label }); if (clear) setSelected(new Set()); refresh() }
    catch (err) { setToast({ tone: 'bad', text: t('Nie udało się: {err}', { err: errText(err) }) }) }
    finally { setBusy(false) }
  }

  /* ── selection ── */
  const click = (i: number, e: React.MouseEvent | React.KeyboardEvent) => {
    const id = photos[i].id
    setSelected(prev => {
      const next = new Set(prev)
      if (e.shiftKey && lastClicked.current != null) {
        const [a, b] = [Math.min(lastClicked.current, i), Math.max(lastClicked.current, i)]
        for (let k = a; k <= b; k++) next.add(photos[k].id)
      } else if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    lastClicked.current = i
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      if (e.key === 'Escape') setSelected(new Set())
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && photos.length) { e.preventDefault(); setSelected(new Set(photos.map(p => p.id))) }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [photos])

  /* ── location ── */
  const selectedIds = useMemo(() => [...selected].sort(), [selected])
  const { data: hints, isFetching: hintsLoading } = useQuery({
    queryKey: queryKeys.photos.locationHints(selectedIds),
    queryFn: () => photosApi.locationHints(selectedIds),
    enabled: view === 'visible' && selectedIds.length > 0 && selectedIds.length <= 400,
    staleTime: 60_000,
  })
  useEffect(() => setHintFocus(null), [selectedIds])
  const hintList = selectedIds.length ? hints?.hints ?? [] : []
  const place = (lat: number, lon: number) => {
    if (!selected.size) return
    void run(t('Ustawiono lokalizację {size} {size2}.', { size: selected.size, size2: tn(selected.size, 'zdjęcia', 'zdjęć', 'zdjęć') }), () => bulkApi.setPhotoCoordinates([...selected], [+lat.toFixed(6), +lon.toFixed(6)]))
  }

  /* ── NAS actions ── */
  const assignTravel = (tid: string) => {
    if (!selLib.length) return
    const name = tid ? travelName.get(tid) ?? t('podróży') : ''
    void run(tid ? t('Przypisano {selLib} {selLib2} z NAS do „{name}”.', { selLib: selLib.length, selLib2: tn(selLib.length, 'zdjęcia', 'zdjęć', 'zdjęć'), name }) : t('Odłączono {selLib} {selLib2} — wrócą do podróży z pasującą datą.', { selLib: selLib.length, selLib2: tn(selLib.length, 'zdjęcia', 'zdjęć', 'zdjęć') }),
      () => libraryApi.patchItems(selLib.map(p => p.id), { travelId: tid || null }))
  }
  const star = () => {
    const on = !selLib.every(p => p.favorite)
    void run(on ? t('Dodano do ulubionych.') : t('Usunięto z ulubionych.'), () => libraryApi.patchItems(selLib.map(p => p.id), { favorite: on }), false)
  }
  const hide = (hidden: boolean) => void run(hidden ? t('Ukryto {selLib} {selLib2}. Pliki zostają na NAS — przywrócisz je w widoku „Ukryte”.', { selLib: selLib.length, selLib2: tn(selLib.length, 'zdjęcia', 'zdjęć', 'zdjęć') }) : t('Przywrócono {selLib} {selLib2}.', { selLib: selLib.length, selLib2: tn(selLib.length, 'zdjęcia', 'zdjęć', 'zdjęć') }),
    () => libraryApi.patchItems(selLib.map(p => p.id), { hidden }))
  const removeUploads = async () => {
    if (!selUp.length) return
    if (!await confirm(t('{selUp} {selUp2} zostanie usuniętych z aplikacji razem z plikami. Kadry z NAS w zaznaczeniu nie zostaną ruszone.', { selUp: selUp.length, selUp2: tn(selUp.length, 'zdjęcia', 'zdjęć', 'zdjęć') }), { title: t('Usunąć wgrane zdjęcia?'), confirmLabel: t('Usuń'), danger: true })) return
    void run(t('Usunięto {selUp} {selUp2}.', { selUp: selUp.length, selUp2: tn(selUp.length, 'zdjęcia', 'zdjęć', 'zdjęć') }), () => Promise.all(selUp.map(p => editorApi.deletePhoto(p.id))))
  }

  /* ── upload (secondary) ── */
  const uploadOne = async (file: File, exif: ExifData, tid: string) => {
    setUploadingCount(c => c + 1)
    try {
      if (file.type.startsWith('video/')) await editorApi.uploadVideo(tid, file)
      else await editorApi.uploadPhoto(tid, file, exif as Record<string, unknown>)
      return true
    } finally { setUploadingCount(c => c - 1) }
  }
  const handleFiles = async (list: FileList | File[]) => {
    const files = Array.from(list).filter(f => isImageFile(f) || (isAdmin && f.type.startsWith('video/')))
    if (!files.length) return
    let ok = 0, failed = 0
    const unmatched: Staged[] = []
    await Promise.all(files.map(async (file, i) => {
      const exif = file.type.startsWith('video/') ? {} as ExifData : await extractExif(file)
      const tid = travelId ?? matchTravel(exif.date, travels)?.id
      if (!tid) { unmatched.push({ id: `${Date.now()}-${i}`, file, preview: URL.createObjectURL(file), exif, status: 'unmatched' }); return }
      try { await uploadOne(file, exif, tid); ok++ } catch { failed++ }
    }))
    if (unmatched.length) setStaged(prev => [...prev, ...unmatched])
    if (ok || failed) setToast({ tone: failed ? 'bad' : 'ok', text: t('Wgrano {ok} z {ok2}.{x}', { ok, ok2: ok + failed, x: failed ? ` ${t('Część plików nie przeszła — spróbuj ponownie.')}` : '' }) })
    refresh()
  }
  const uploadStaged = async (s: Staged, tid: string) => {
    setStaged(prev => prev.map(x => x.id === s.id ? { ...x, status: 'uploading' } : x))
    try { await uploadOne(s.file, s.exif, tid); setStaged(prev => prev.filter(x => x.id !== s.id)); refresh() }
    catch (err) { setStaged(prev => prev.map(x => x.id === s.id ? { ...x, status: 'error', error: errText(err) } : x)) }
  }
  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')
    const enter = (e: DragEvent) => { if (hasFiles(e)) { depth++; setDragging(true) } }
    const leave = () => { depth = Math.max(0, depth - 1); if (!depth) setDragging(false) }
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault() }
    const drop = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; setDragging(false); if (e.dataTransfer?.files.length) void handleFiles(e.dataTransfer.files) }
    window.addEventListener('dragenter', enter); window.addEventListener('dragleave', leave); window.addEventListener('dragover', over); window.addEventListener('drop', drop)
    return () => { window.removeEventListener('dragenter', enter); window.removeEventListener('dragleave', leave); window.removeEventListener('dragover', over); window.removeEventListener('drop', drop) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [travels, travelId, isAdmin])

  const markers = useMemo(() => photos.filter(hasCoordinates).slice(0, 1500), [photos])
  const years = (meta?.years ?? []) as string[]
  const hasNas = (counts?.nas ?? 0) > 0

  const tripStart = travelId ? travels.find(trip => trip.id === travelId)?.startDate : undefined
  // consecutive photos of one day under one heading, like the other editor steps
  const runs = useMemo(() => {
    const out: Array<{ day: string; from: number; to: number }> = []
    photos.forEach((p, i) => {
      const day = (p.date || '').slice(0, 10)
      const last = out[out.length - 1]
      if (last && last.day === day) last.to = i + 1; else out.push({ day, from: i, to: i + 1 })
    })
    return out
  }, [photos])
  const located = counts ? counts.all - counts.noGps : undefined
  const linkTrip = travelId ?? (travelFilter !== 'all' && travelFilter !== 'none' ? travelFilter : undefined)
  const pct = (n?: number) => (counts && counts.all && n != null ? Math.round((n / counts.all) * 100) : null)
  const filtered = source !== 'all' || gps !== 'all' || !!search || !!year || travelFilter !== 'all'
  const fmtN = (n?: number) => (n == null ? '…' : n.toLocaleString(locale))

  return <EdStep className={`pw${scoped ? ' is-scoped' : ''}`}
    actions={<>
      {isAdmin && hasLibrary && <Link className="btn-secondary" to="/admin?tab=library"><Settings size={15} />{t('Biblioteka NAS')}</Link>}
      {canUpload && <button type="button" className="btn-primary ed-add" onClick={() => fileRef.current?.click()}><Upload size={15} />{t('Wgraj z dysku')}</button>}
      <input ref={fileRef} type="file" multiple accept={isAdmin ? 'image/*,video/*' : 'image/*'} hidden onChange={e => { if (e.target.files?.length) void handleFiles(e.target.files); e.target.value = '' }} />
    </>}
    title={t('Zdjęcia')}
    figures={[
      { icon: 'photo', label: t('Zdjęcia'), value: fmtN(counts?.all) },
      ...(hasLibrary ? [{ icon: 'folder' as const, label: t('Z biblioteki NAS'), value: fmtN(counts?.nas) }] : []),
      { icon: 'upload', label: t('Wgrane'), value: fmtN(counts?.up) },
      { icon: 'pin', label: t('Z lokalizacją'), value: <>{fmtN(located)}{pct(located) != null && <small>{pct(located)}%</small>}</> },
      { icon: 'alert', label: t('Bez lokalizacji'), value: fmtN(counts?.noGps) },
      ...(uploadingCount > 0 ? [{ icon: 'refresh' as const, label: t('Wgrywanie'), value: uploadingCount }] : []),
    ]}
    toolbar={<>
      <FilterSearch value={q} onChange={setQ} placeholder={t('Plik, folder, miejsce…')} />
      {hasLibrary && <EdChips value={source} onChange={setSource} label={t('Źródło')} icon="folder" chips={[
        { key: 'all', label: t('Wgrane i z NAS-a'), count: counts?.all },
        { key: 'library', label: t('Biblioteka NAS'), count: counts?.nas },
        { key: 'upload', label: t('Wgrane do aplikacji'), count: counts?.up },
      ]} />}
      <EdChips value={gps} onChange={setGps} label={t('Lokalizacja')} icon="pin" chips={[
        { key: 'all', label: t('Wszystkie') },
        { key: 'no', label: t('Bez lokalizacji'), count: counts?.noGps },
        { key: 'yes', label: t('Z lokalizacją'), count: located },
      ]} />
      {!scoped && <FilterPill label={t('Podróż')} icon="trips" value={travelFilter === 'all' ? undefined : travelFilter} allLabel={t('Wszystkie podróże')}
        options={[{ value: 'none', label: t('Kadry NAS bez podróży') }, ...travels.map(trip => ({ value: trip.id, label: trip.name }))]}
        onChange={v => setTravelFilter(v || 'all')} />}
      {!scoped && years.length > 0 && <FilterPill label={t('Rok')} icon="calendar" value={year || undefined} allLabel={t('Wszystkie lata')}
        options={years.map(y => ({ value: y, label: y }))} onChange={v => setYear(v)} />}
      <FilterToggle label={t('Najpierw bez lokalizacji')} icon="pin" active={missingFirst} onToggle={() => setMissingFirst(v => !v)} />
      <FilterToggle label={t('Propozycje przypięcia')} icon="link" active={mode === 'links'} onToggle={() => setMode(m => m === 'links' ? 'grid' : 'links')} />
      {hasNas && <FilterToggle label={t('Ukryte')} icon="eye" active={view === 'hidden'} onToggle={() => setView(v => v === 'hidden' ? 'visible' : 'hidden')} />}
    </>}>

    {staged.length > 0 && <div className="pw-staged">
      <h3>{t('Do przypisania: data zdjęcia nie pasuje do żadnej podróży (')}{staged.length})</h3>
      {staged.map(s => <div key={s.id} className="pw-staged-row">
        <img src={s.preview} alt="" />
        <span className="pw-staged-name">{s.file.name}{s.exif.date && <small>{fmtDay(s.exif.date)}</small>}{s.error && <em><AlertTriangle size={12} />{s.error}</em>}</span>
        <select disabled={s.status === 'uploading'} defaultValue="" onChange={e => e.target.value && void uploadStaged(s, e.target.value)} aria-label={t('Podróż dla {name}', { name: s.file.name })}>
          <option value="" disabled>{t('Wybierz podróż…')}</option>{travels.map(trip => <option key={trip.id} value={trip.id}>{trip.name}</option>)}
        </select>
        {s.status === 'uploading' ? <Loader2 size={16} className="app-spin" /> : <button type="button" className="icon-btn" aria-label={t('Odrzuć')} onClick={() => setStaged(prev => prev.filter(x => x.id !== s.id))}><X size={14} /></button>}
      </div>)}
    </div>}

    <div className="pw-body">
      {mode === 'links' ? <div className="pw-gridwrap">
        {linkTrip
          ? <LinkSuggestions travelId={linkTrip} tripStart={travels.find(trip => trip.id === linkTrip)?.startDate} onChanged={refresh}
              onDetails={id => { void photosApi.get(id).then(p => setDetails(p as Photo)) }} />
          : <EdEmpty icon={<AppIcon name="trips" size={22} />} title={t('Wybierz podróż')}
              text={t('Propozycje przypięcia liczą się dla jednej podróży: wybierz ją w filtrze „Podróż”.')} />}
      </div> : <div className="pw-gridwrap">
        <div className="pw-gridhead">
          <span>{view === 'hidden' ? t('Ukryte kadry z NAS') : filtered ? t('Pasuje do filtrów') : t('Wszystkie')}: <b>{total.toLocaleString(locale)}</b></span>
          {photos.length > 0 && <button type="button" className="pw-link" onClick={() => setSelected(selected.size === photos.length ? new Set() : new Set(photos.map(p => p.id)))}>
            <CheckSquare size={14} />{selected.size === photos.length ? t('Odznacz wszystkie') : t('Zaznacz widoczne ({photos})', { photos: photos.length })}</button>}
        </div>
        {isLoading ? <EdEmpty icon={<Loader2 size={22} className="app-spin" />} title={t('Wczytywanie zdjęć…')} />
          : isError ? <EdEmpty icon={<AlertTriangle size={22} />} title={t('Nie udało się wczytać zdjęć.')}
            action={<button type="button" className="btn-secondary" onClick={() => refetch()}>{t('Spróbuj ponownie')}</button>} />
          : photos.length === 0 ? <EmptyState view={view} scoped={scoped} filtered={filtered} canUpload={canUpload} onUpload={() => fileRef.current?.click()} />
          : <div className="ed-days pw-days">
            {runs.map(r => {
              const l = dayLabel(r.day, tripStart)
              const ids = photos.slice(r.from, r.to).map(p => p.id)
              const all = ids.every(id => selected.has(id))
              return <section key={`${r.day}-${r.from}`} className="ed-day">
                <h3 className="ed-day-head"><span>{l.main}</span>{l.sub && <small>{l.sub}</small>}
                  <em className="pw-day-count">{ids.length} {tn(ids.length, 'zdjęcie', 'zdjęcia', 'zdjęć')}</em>
                  <button type="button" className="pw-link pw-day-pick" onClick={() => setSelected(prev => { const n = new Set(prev); ids.forEach(id => all ? n.delete(id) : n.add(id)); return n })}>
                    {all ? t('Odznacz dzień') : t('Zaznacz dzień')}</button>
                </h3>
                <ul className="pw-grid">
                  {photos.slice(r.from, r.to).map((p, k) => <Tile key={p.id} photo={p} selected={selected.has(p.id)} travel={!scoped ? travelName.get(p.travelId) : undefined}
                    onClick={e => click(r.from + k, e)} onDetails={() => setDetails(p)} />)}
                </ul>
              </section>
            })}
          </div>}
        <div ref={sentinel} className="pw-sentinel">{isFetchingNextPage && <Loader2 className="app-spin" />}</div>
      </div>}

      <aside className="pw-side" aria-label={t('Lokalizacja')}>
        <div className={`pw-maphint${selected.size ? ' is-armed' : ''}`}>
          <MapPin size={15} />
          {view === 'hidden' ? <span>{t('Ukryte kadry nie trafiają na mapy ani do galerii.')}</span>
            : selected.size ? <span>{t('Kliknij mapę, aby ustawić miejsce')} <b>{selected.size}</b> {tn(selected.size, 'zdjęcia', 'zdjęć', 'zdjęć')}{selected.size > 1 ? ` ${t('naraz')}` : ''}.</span>
            : <span>{t('Zaznacz zdjęcia, a potem kliknij miejsce na mapie albo wybierz podpowiedź.')}</span>}
        </div>
        <div className="pw-map">
          <MapContainer center={[50, 15]} zoom={4} scrollWheelZoom className="pw-map-canvas">
            <Tiles />
            {view === 'visible' && <ClickCatcher onClick={place} />}
            <HintCamera hints={hintList} focus={hintFocus} />
            {hintList.map((h, i) => <Marker key={`h-${i}-${h.coordinates.join(',')}`} position={h.coordinates} icon={hintIcon(i + 1, hintFocus === i)} zIndexOffset={1000 - i} eventHandlers={{ click: () => setHintFocus(i) }} />)}
            {markers.map(p => { const pos = parseCoordinates(p.coordinates); return pos && <Marker key={p.id} position={pos} icon={dotIcon(selected.has(p.id), isLib(p))} eventHandlers={{ click: () => setSelected(prev => { const n = new Set(prev); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n }) }} /> })}
          </MapContainer>
        </div>
        {view === 'visible' && selected.size > 0 && <LocationHints data={hints} loading={hintsLoading && !hints} active={hintFocus} onFocus={setHintFocus}
          onApply={(h: LocationHint) => place(h.coordinates[0], h.coordinates[1])} busy={busy} />}
      </aside>
    </div>

    {selected.size > 0 && <div className="pw-actionbar" role="toolbar" aria-label={t('Działania na zaznaczonych')}>
      <span className="pw-actionbar-count"><b>{selected.size}</b> {t('zaznaczonych')}{selLib.length && selUp.length ? <small>{selLib.length} {t('z NAS,')} {selUp.length} {t('wgranych')}</small> : null}</span>
      {view === 'visible' ? <>
        <Act icon={<MapPinOff size={15} />} label={t('Usuń lokalizację')} disabled={busy} onClick={() => run(t('Usunięto lokalizację.'), () => bulkApi.setPhotoCoordinates([...selected], null))} />
        {selLib.length > 0 && <label className="pw-act pw-act-select" title={selUp.length ? t('Zmienia podróż tylko kadrom z NAS — wgrane zdjęcia należą do podróży, do której je wgrano') : undefined}>
          <Luggage size={15} />
          <select value="" disabled={busy} onChange={e => { if (e.target.value) assignTravel(e.target.value === '__none' ? '' : e.target.value) }} aria-label={t('Przypisz kadry z NAS do podróży')}>
            <option value="">{t('Do podróży…')}</option>
            {travels.map(trip => <option key={trip.id} value={trip.id}>{trip.name}</option>)}
            <option value="__none">{t('Odłącz (dopasuj po dacie)')}</option>
          </select>
        </label>}
        {selLib.length > 0 && <Act icon={<Star size={15} />} label={selLib.every(p => p.favorite) ? t('Usuń z ulubionych') : t('Ulubione')} disabled={busy} onClick={star} />}
        {selLib.length > 0 && <Act icon={<EyeOff size={15} />} label={t('Ukryj')} disabled={busy} onClick={() => hide(true)} />}
        {selUp.length > 0 && <Act icon={<Trash2 size={15} />} label={t('Usuń wgrane ({selUp})', { selUp: selUp.length })} danger disabled={busy} onClick={removeUploads} />}
        {selected.size === 1 && <Act icon={<Info size={15} />} label={t('Szczegóły')} onClick={() => setDetails(sel[0] ?? null)} />}
      </> : <Act icon={<Eye size={15} />} label={t('Przywróć')} disabled={busy} onClick={() => hide(false)} />}
      <button type="button" className="icon-btn pw-actionbar-close" aria-label={t('Wyczyść zaznaczenie (Esc)')} onClick={() => setSelected(new Set())}><X size={16} /></button>
    </div>}

    {toast.node}
    {dragging && <div className="pw-drop" aria-hidden><Upload size={30} /><b>{t('Upuść, aby wgrać')}</b><span>{scoped ? t('Zdjęcia trafią do tej podróży.') : t('Podróż zostanie dobrana po dacie zdjęcia.')}</span></div>}
    {details && (() => {
      // step through the photos in the order listed here
      const at = photos.findIndex(p => p.id === details.id)
      const step = (dir: -1 | 1) => setDetails(photos[at + dir] ?? null)
      return (
        <PhotoMetaModal key={details.id} photo={details} travelName={travelName.get(details.travelId)}
          onSaved={() => refresh()} onClose={() => setDetails(null)}
          onStep={at >= 0 ? step : undefined}
          canStep={{ prev: at > 0, next: at >= 0 && at < photos.length - 1 }} />
      )
    })()}
  </EdStep>
}


function Act({ icon, label, onClick, disabled, danger }: { icon: ReactNode; label: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return <button type="button" className={`pw-act${danger ? ' is-danger' : ''}`} disabled={disabled} onClick={onClick}>{icon}<span>{label}</span></button>
}

function Tile({ photo, selected, travel, onClick, onDetails }: { photo: Photo; selected: boolean; travel?: string; onClick: (e: React.MouseEvent | React.KeyboardEvent) => void; onDetails: () => void }) {
  const lib = isLib(photo)
  const src = imgUrl(lib ? photo.thumbnailPath || photo.previewPath || photo.imagePath : photo.thumbnailPath || photo.imagePath)
  const [failed, setFailed] = useState(false)
  const where = hasCoordinates(photo)
  return <li className={`pw-tile${selected ? ' is-sel' : ''}${lib ? ' is-nas' : ' is-up'}`}>
    <button type="button" className="pw-tile-hit" aria-pressed={selected} aria-label={`${photo.filename}${selected ? t(', zaznaczone') : ''}`}
      onClick={onClick} onKeyDown={e => { if (e.key === ' ' && e.shiftKey) { e.preventDefault(); onClick(e) } }}>
      {needsVideoTag(photo) ? <video src={imgUrl(photo.imagePath)} muted playsInline preload="metadata" />
        : failed || !src ? <span className="pw-tile-missing">{lib ? t('NAS nie odpowiada') : t('Brak podglądu')}</span>
        : <QueuedImage src={src} alt="" decoding="async" onError={() => setFailed(true)} />}
      <VideoMark photo={photo} />
    </button>
    <span className="pw-tile-check" aria-hidden>{selected && <Check size={13} strokeWidth={3} />}</span>
    <span className={`pw-tile-src${lib ? ' is-nas' : ''}`} title={lib ? `NAS: ${photo.relPath ?? photo.filename}` : t('Wgrane do aplikacji')}>{lib ? <HardDrive size={11} /> : <Upload size={11} />}{lib ? 'NAS' : 'wgrane'}</span>
    {photo.favorite && <span className="pw-tile-star" title={t('Ulubione')}><Star size={12} /></span>}
    <span className="pw-tile-foot">
      <span className="pw-tile-date">{fmtTile(photo)}{lib && photo.dateSource === 'month' ? ` ${t('(miesiąc)')}` : ''}</span>
      {travel && <span className="pw-tile-travel">{travel}</span>}
      {!where ? <span className="pw-tile-flag is-nogps" title={t('Brak lokalizacji')}><MapPinOff size={12} /></span>
        : photo.gpsSource === 'manual' ? <span className="pw-tile-flag" title={t('Lokalizacja ustawiona ręcznie')}><MapPin size={12} /></span> : null}
    </span>
    <button type="button" className="pw-tile-info" aria-label={t('Szczegóły: {filename}', { filename: photo.filename })} onClick={onDetails}><Info size={13} /></button>
  </li>
}

function EmptyState({ view, scoped, filtered, canUpload, onUpload }: { view: View; scoped: boolean; filtered: boolean; canUpload: boolean; onUpload: () => void }) {
  if (view === 'hidden') return <EdEmpty icon={<EyeOff size={22} />} title={t('Nie ma ukrytych kadrów.')} />
  if (filtered) return <EdEmpty icon={<Search size={22} />} title={t('Nic nie pasuje do filtrów.')} />
  return <EdEmpty icon={<FolderTree size={22} />} title={scoped ? t('Ta podróż nie ma jeszcze zdjęć') : t('Brak zdjęć')}
    text={scoped ? t('Kadry z biblioteki NAS pojawią się tu same, jeśli ich data mieści się w terminie podróży. Możesz też wgrać pliki z dysku.') : t('Podłącz folder z NAS w ustawieniach biblioteki albo wgraj pliki z dysku.')}
    action={canUpload ? <button type="button" className="btn-primary ed-add" onClick={onUpload}><Upload size={15} />{t('Wgraj z dysku')}</button> : undefined} />
}

function Tiles() {
  const entry = useMapTiles()
  return <TileLayer url={entry.url} attribution={entry.attribution} />
}
function ClickCatcher({ onClick }: { onClick: (lat: number, lon: number) => void }) {
  useMapEvents({ click: e => onClick(e.latlng.lat, e.latlng.lng) })
  return null
}
function HintCamera({ hints, focus }: { hints: LocationHint[]; focus: number | null }) {
  const map = useMap()
  const key = hints.map(h => h.coordinates.join(',')).join('|')
  useEffect(() => {
    if (focus != null && hints[focus]) map.flyTo(hints[focus].coordinates, Math.max(map.getZoom(), 14), { duration: 0.6 })
    else if (hints.length) map.flyToBounds(L.latLngBounds(hints.slice(0, 8).map(h => h.coordinates)).pad(0.3), { maxZoom: 14, duration: 0.6 })
  }, [focus, key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize({ animate: false }))
    ro.observe(map.getContainer())
    return () => ro.disconnect()
  }, [map])
  return null
}
const dotIcon = (sel: boolean, nas: boolean) => L.divIcon({ className: '', iconSize: [12, 12], iconAnchor: [6, 6], html: `<span class="pw-dotpin${sel ? ' is-sel' : ''}${nas ? ' is-nas' : ''}"></span>` })
const hintIcon = (n: number, active: boolean) => L.divIcon({ className: 'loc-hint-marker', iconSize: [24, 24], iconAnchor: [12, 12], html: `<div class="loc-hint-pin${active ? ' is-active' : ''}">${n}</div>` })
