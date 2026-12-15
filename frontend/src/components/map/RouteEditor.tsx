import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, TileLayer, Polyline, Marker, CircleMarker, Tooltip as LTooltip, useMap, useMapEvents } from '../../lib/leaflet-react'
import L from 'leaflet'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeftRight, Camera, Download, FileUp, Link2, Loader2, Maximize2, PanelLeftOpen, Plus, Redo2, RefreshCw, Route,
  Save, Search, Trash2, Undo2, WandSparkles, X,
} from '../icons/symbols'
import { MAP_PROVIDERS, DEFAULT_MAP_PROVIDER } from '../../config/mapProviders'
import { useUIStore } from '../../stores/uiStore'
import { editorApi } from '../../api/editor'
import { mapApi } from '../../api/index'
import client from '../../api/client'
import { withBase } from '../../config/env'
import type { GpxStats } from '../../types'
import ElevationProfile from './gpx-studio/ElevationProfile'
import { useLegRouting } from './gpx-studio/useLegRouting'
import {
  LEG_MODES, append, closeLoop, defaultMode, elevationSeries, insertAt, joinLegs, modeInfo, move, nearestLeg,
  parseCoordStr, parseGpx, remove, reverse, setLegMode, simplifyM, stateFromTrack, toGpx, trackStats, wp,
  type LatLng, type LegMode, type StudioState,
} from './gpx-studio/model'
import { t } from '../../i18n'

/**
 * GPX Studio — draw or edit the track of a transport record.
 *
 * Per-leg modes (walk → train → walk in one track), each leg snapped by the
 * same BRouter as the route finder, elevation profile, import of any GPX file,
 * the trip's own context on the map (other transports, stays, activities,
 * geotagged photos — tap one to route through it, or build the path from the
 * day's photos), undo/redo and keyboard shortcuts. Saving uploads one GPX;
 * the server derives distance and endpoints from it (GPX absolute rule).
 */

interface GeoResult { lat: number; lon: number; display_name: string }

interface RouteEditorProps {
  transportType: 'flight' | 'car_trip' | 'other_transport'
  itemId: string
  initialGpxUrl?: string
  /** "lat,lng" of the transport's start/end — used to auto-connect start→end. */
  initialStartCoord?: string
  initialEndCoord?: string
  /** Trip context layer (other transports, stays, activities, photos). */
  travelId?: string
  /** otherTransport type slug (train, walk, ferry…) — picks the default leg mode. */
  transportSubtype?: string
  /** YYYY-MM-DD of the journey — photos of that day are offered as a path. */
  date?: string
  title?: string
  onClose: () => void
  onSaved: (url: string, stats: GpxStats, startCoord?: string, endCoord?: string) => void
}

const HISTORY = 60

function useHistory(initial: StudioState) {
  const [state, setState] = useState(initial)
  const past = useRef<StudioState[]>([])
  const future = useRef<StudioState[]>([])
  const [, force] = useState(0)
  const commit = useCallback((next: StudioState | ((s: StudioState) => StudioState)) => {
    setState(prev => {
      const n = typeof next === 'function' ? next(prev) : next
      if (n === prev) return prev
      past.current = [...past.current.slice(-HISTORY), prev]
      future.current = []
      return n
    })
    force(x => x + 1)
  }, [])
  const undo = useCallback(() => {
    setState(prev => {
      const p = past.current.pop()
      if (!p) return prev
      future.current = [prev, ...future.current]
      return p
    })
    force(x => x + 1)
  }, [])
  const redo = useCallback(() => {
    setState(prev => {
      const [f, ...rest] = future.current
      if (!f) return prev
      future.current = rest
      past.current = [...past.current, prev]
      return f
    })
    force(x => x + 1)
  }, [])
  return { state, commit, undo, redo, canUndo: past.current.length > 0, canRedo: future.current.length > 0 }
}

function ClickCatcher({ onClick }: { onClick: (p: LatLng) => void }) {
  useMapEvents({ click(e) { onClick([e.latlng.lat, e.latlng.lng]) } })
  return null
}

function Camera2({ fit, fly }: { fit: { points: LatLng[]; n: number } | null; fly: { at: LatLng; z: number } | null }) {
  const map = useMap()
  useEffect(() => {
    if (fit && fit.points.length > 1) map.fitBounds(L.latLngBounds(fit.points), { padding: [40, 40] })
    else if (fit && fit.points.length === 1) map.setView(fit.points[0], 13)
  }, [map, fit])
  useEffect(() => { if (fly) map.flyTo(fly.at, fly.z, { duration: 0.6 }) }, [map, fly])
  return null
}

const pointIcon = (label: string, kind: 'start' | 'end' | 'mid', selected: boolean) => L.divIcon({
  className: 'gs-pt-wrap',
  html: `<div class="gs-pt gs-pt-${kind}${selected ? ' is-sel' : ''}">${label}</div>`,
  iconSize: kind === 'mid' ? [18, 18] : [24, 24],
  iconAnchor: kind === 'mid' ? [9, 9] : [12, 12],
})

const fmtKm = (km: number) => (km < 10 ? km.toFixed(2) : km < 100 ? km.toFixed(1) : Math.round(km).toString())
const fmtMin = (m: number | null) => (m == null ? '—' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim())

async function fetchGpx(url: string) {
  try {
    const text = await fetch(withBase(url)).then(r => r.text())
    return parseGpx(text)
  } catch {
    return null
  }
}

interface ContextLine { id: string; label: string; points: LatLng[]; tracked: boolean }
interface ContextPin { id: string; kind: 'stay' | 'activity' | 'photo'; label: string; at: LatLng; date?: string }

export default function RouteEditor({
  transportType, itemId, initialGpxUrl, initialStartCoord, initialEndCoord,
  travelId, transportSubtype, date, title, onClose, onSaved,
}: RouteEditorProps) {
  const { mapProvider } = useUIStore()
  const provider = MAP_PROVIDERS[mapProvider] ?? MAP_PROVIDERS[DEFAULT_MAP_PROVIDER]
  const startCoord = parseCoordStr(initialStartCoord)
  const endCoord = parseCoordStr(initialEndCoord)
  const baseMode = defaultMode(transportType, transportSubtype)

  const { state, commit, undo, redo, canUndo, canRedo } = useHistory({ waypoints: [], legModes: [] })
  const { legs, pending } = useLegRouting(state)
  const [drawMode, setDrawMode] = useState<LegMode>(baseMode)
  const [selected, setSelected] = useState<number | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [hover, setHover] = useState<LatLng | null>(null)
  const [fit, setFit] = useState<{ points: LatLng[]; n: number } | null>(null)
  const [fly, setFly] = useState<{ at: LatLng; z: number } | null>(null)
  const [showContext, setShowContext] = useState(true)
  const [tolerance, setTolerance] = useState(25)
  const [panel, setPanel] = useState(true)
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<GeoResult[]>([])
  const [searching, setSearching] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const seeded = useRef(false)
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ── initial content: existing GPX → editable, else start → end of the record ──
  useEffect(() => {
    if (seeded.current) return
    seeded.current = true
    if (initialGpxUrl) {
      fetchGpx(initialGpxUrl).then(g => {
        if (!g || g.track.length < 2) return
        const s = stateFromTrack(g.track)
        // keep named waypoints of the file as names on the nearest points
        commit(s)
        setFit({ points: g.track, n: Date.now() })
        setInfo(t('Wczytano zapisany ślad — odcinki są proste, żeby zachować jego kształt. Zmień tryb odcinka, aby przeliczyć go po drogach.'))
      })
    } else if (startCoord && endCoord) {
      commit({ waypoints: [wp(startCoord, t('Start')), wp(endCoord, t('Cel'))], legModes: [baseMode] })
      setFit({ points: [startCoord, endCoord], n: Date.now() })
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── trip context ──
  const { data: ctx } = useQuery({
    queryKey: ['gpx-studio-context', travelId],
    queryFn: () => mapApi.travel(travelId!),
    enabled: !!travelId,
    staleTime: 5 * 60_000,
  })
  const contextLines = useMemo<ContextLine[]>(() => {
    if (!ctx) return []
    const out: ContextLine[] = []
    const add = (id: string, label: string, gps: LatLng[] | undefined, a?: LatLng, b?: LatLng) => {
      if (id === itemId) return
      const tracked = !!gps && gps.length > 1
      const pts = tracked ? gps : a && b ? [a, b] : null
      if (pts) out.push({ id, label, points: pts, tracked })
    }
    for (const f of ctx.flights ?? []) add(f.id, `${f.from?.airport ?? ''} → ${f.to?.airport ?? ''}`, f.gpsCoordinates, f.from?.coordinates, f.to?.coordinates)
    for (const c of ctx.carTrips ?? []) add(c.id, `${c.from ?? ''} → ${c.to ?? ''}`, c.gpsCoordinates, c.fromCoordinates, c.toCoordinates)
    for (const entry of ctx.otherTransports ?? []) add(entry.id, `${entry.from ?? ''} → ${entry.to ?? ''}`, entry.gpsCoordinates, entry.fromCoordinates, entry.toCoordinates)
    return out
  }, [ctx, itemId])
  const contextPins = useMemo<ContextPin[]>(() => {
    if (!ctx) return []
    const out: ContextPin[] = []
    ;(ctx.accommodationPins ?? []).forEach((a: { name?: string; coordinates?: LatLng }, i: number) => a.coordinates && out.push({ id: `s${i}`, kind: 'stay', label: a.name ?? t('Nocleg'), at: a.coordinates }))
    ;[...(ctx.activities ?? []), ...(ctx.restaurants ?? []), ...(ctx.attractions ?? [])].forEach((a: { name?: string; coordinates?: LatLng; date?: string }, i: number) =>
      a.coordinates && out.push({ id: `a${i}`, kind: 'activity', label: a.name ?? t('Aktywność'), at: a.coordinates, date: a.date }))
    ;(ctx.photoPins ?? []).forEach((p: { id: string; coordinates?: LatLng; date?: string; location?: string }) =>
      p.coordinates && out.push({ id: p.id, kind: 'photo', label: p.location || t('Zdjęcie'), at: p.coordinates, date: p.date }))
    return out
  }, [ctx])
  const dayPhotos = useMemo(
    () => (date ? contextPins.filter(p => p.kind === 'photo' && p.date?.startsWith(date)).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '')) : []),
    [contextPins, date],
  )
  const shownPins = useMemo(
    () => contextPins.filter(p => p.kind !== 'photo' || !date || p.date?.startsWith(date)).slice(0, 400),
    [contextPins, date],
  )

  // ── derived ──
  const stats = useMemo(() => trackStats(legs), [legs])
  const series = useMemo(() => elevationSeries(legs), [legs])
  const n = state.waypoints.length

  // ── edits ──
  const addPoint = useCallback((at: LatLng, name?: string) => {
    commit(s => append(s, at, drawMode, name))
    setSelected(null)
  }, [commit, drawMode])
  const insertOnLeg = (legIndex: number, at: LatLng) => { commit(s => insertAt(s, legIndex, at)); setSelected(legIndex + 1) }
  const removePoint = useCallback((i: number) => { commit(s => remove(s, i)); setSelected(null) }, [commit])

  const connectStartEnd = () => {
    if (!startCoord || !endCoord) return
    commit({ waypoints: [wp(startCoord, t('Start')), wp(endCoord, t('Cel'))], legModes: [drawMode] })
    setFit({ points: [startCoord, endCoord], n: Date.now() })
  }
  const pathFromPhotos = () => {
    if (dayPhotos.length < 2) return
    const pts = simplifyM(dayPhotos.map(p => p.at), 20)
    commit({ waypoints: pts.map(p => wp(p)), legModes: pts.slice(1).map(() => drawMode) })
    setFit({ points: pts, n: Date.now() })
    setInfo(t('Ścieżka z {dayPhotos} zdjęć z GPS z dnia {date} (w kolejności wykonania). Dopasuj tryb odcinków.', { dayPhotos: dayPhotos.length, date }))
  }
  const doSimplify = () => {
    const { points } = joinLegs(legs)
    if (points.length < 3) return
    const pts = simplifyM(points, tolerance)
    commit({ waypoints: pts.map(p => wp(p)), legModes: pts.slice(1).map(() => 'straight' as LegMode) })
    setInfo(t('Uproszczono do {pts} punktów (tolerancja {tolerance} m). Odcinki są teraz proste.', { pts: pts.length, tolerance }))
  }
  const fitAll = () => {
    const { points } = joinLegs(legs)
    setFit({ points: points.length ? points : state.waypoints.map(w => w.at), n: Date.now() })
  }

  const importFile = async (file: File) => {
    const g = parseGpx(await file.text())
    if (g.track.length < 2) { setInfo(t('W pliku nie ma śladu (trk/rte) z co najmniej dwoma punktami.')); return }
    const s = stateFromTrack(g.track)
    commit(s)
    setFit({ points: g.track, n: Date.now() })
    setInfo(t('Zaimportowano „{name}”: {track} punktów → {waypoints} punktów do edycji.', { name: file.name, track: g.track.length, waypoints: s.waypoints.length }))
  }

  // ── search ──
  const onSearch = (q: string) => {
    setSearch(q)
    if (debounce.current) clearTimeout(debounce.current)
    if (q.trim().length < 3) { setResults([]); setSearching(false); return }
    setSearching(true)
    debounce.current = setTimeout(async () => {
      try {
        const { data } = await client.get('/geocode/search', { params: { q: q.trim(), limit: 6 } })
        setResults(Array.isArray(data) ? data : [])
      } catch { setResults([]) }
      setSearching(false)
    }, 500)
  }
  const pickResult = (r: GeoResult) => {
    const at: LatLng = [r.lat, r.lon]
    addPoint(at, r.display_name.split(',')[0])
    setFly({ at, z: 14 })
    setSearch(''); setResults([])
  }

  // ── save / export ──
  const buildGpx = () => {
    const { points, elevation } = joinLegs(legs)
    return points.length >= 2 ? toGpx(points, elevation, state.waypoints, title || t('Trasa')) : null
  }
  const handleSave = async () => {
    if (pending > 0) { setInfo(t('Poczekaj, aż wszystkie odcinki zostaną wyznaczone.')); return }
    const gpx = buildGpx()
    if (!gpx) { setInfo(t('Dodaj co najmniej 2 punkty.')); return }
    setSaving(true)
    try {
      const res = await editorApi.uploadGpx(transportType, itemId, new File([gpx], 'trasa.gpx', { type: 'application/gpx+xml' }))
      const st = (res.stats ?? {}) as unknown as GpxStats
      const sc = st.startCoord, ec = st.endCoord
      onSaved(res.url, st, sc ? `${sc[0]},${sc[1]}` : undefined, ec ? `${ec[0]},${ec[1]}` : undefined)
      onClose()
    } catch {
      setInfo(t('Błąd zapisu trasy.'))
    } finally {
      setSaving(false)
    }
  }
  const handleExport = () => {
    const gpx = buildGpx()
    if (!gpx) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }))
    a.download = `${(title || t('trasa')).replace(/[^\p{L}\p{N}_-]+/gu, '_')}.gpx`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  // ── keyboard ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selected != null) { e.preventDefault(); removePoint(selected) }
      else if (e.key === 'Escape') { if (selected != null) setSelected(null); else onClose() }
      else if (e.key === 'f' || e.key === 'F') fitAll()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }) // re-bound every render: handlers read fresh state

  const legLines = legs.map(l => l.geometry)
  const center: LatLng = state.waypoints[0]?.at ?? startCoord ?? [52.0, 19.0]

  return (
    <div className="gs-root" role="dialog" aria-label={t('Edytor trasy GPX')}>
      <header className="gs-bar">
        <strong className="gs-title"><Route size={15} /> {title || t('Edytor trasy')}</strong>
        <div className="gs-modes" role="radiogroup" aria-label={t('Tryb nowych odcinków')}>
          {LEG_MODES.map(m => (
            <button key={m.id} type="button" role="radio" aria-checked={drawMode === m.id}
              className={`gs-mode${drawMode === m.id ? ' is-on' : ''}`} onClick={() => setDrawMode(m.id)} title={m.label}>
              <span className="gs-dot" style={{ background: m.color }} />{m.short}
            </button>
          ))}
        </div>
        <div className="gs-tools">
          <button type="button" className="gs-btn" onClick={undo} disabled={!canUndo} title={t('Cofnij (Ctrl+Z)')}><Undo2 size={14} /></button>
          <button type="button" className="gs-btn" onClick={redo} disabled={!canRedo} title={t('Ponów (Ctrl+Y)')}><Redo2 size={14} /></button>
          <button type="button" className="gs-btn" onClick={() => commit(reverse)} disabled={n < 2} title={t('Odwróć kierunek')}><ArrowLeftRight size={14} /></button>
          <button type="button" className="gs-btn" onClick={() => commit(s => closeLoop(s, drawMode))} disabled={n < 2} title={t('Domknij pętlę do startu')}><RefreshCw size={14} /></button>
          {startCoord && endCoord && <button type="button" className="gs-btn" onClick={connectStartEnd} title={t('Połącz start i cel z formularza')}><Link2 size={14} /> {t('Start→Cel')}</button>}
          {dayPhotos.length >= 2 && <button type="button" className="gs-btn" onClick={pathFromPhotos} title={t('Ścieżka ze zdjęć z GPS z tego dnia')}><Camera size={14} /> {t('Ze zdjęć (')}{dayPhotos.length})</button>}
          <button type="button" className="gs-btn" onClick={() => fileRef.current?.click()} title={t('Wczytaj plik GPX')}><FileUp size={14} /> {t('Import')}</button>
          <input ref={fileRef} type="file" accept=".gpx,application/gpx+xml" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = '' }} />
          <button type="button" className="gs-btn" onClick={fitAll} disabled={n === 0} title={t('Pokaż całą trasę (F)')}><Maximize2 size={14} /></button>
          <button type="button" className="gs-btn" onClick={() => setPanel(p => !p)} aria-pressed={panel} title={t('Panel trasy')}><PanelLeftOpen size={14} /></button>
        </div>
        <span className="gs-sum">
          {pending > 0 ? <><Loader2 className="app-spin" size={13} /> {t('Wyznaczanie')} {pending}…</> : <>{fmtKm(stats.distanceKm)} {t('km ·')} {n} {t('pkt')}</>}
        </span>
        <button type="button" className="gs-btn" onClick={handleExport} disabled={n < 2} title={t('Pobierz GPX')}><Download size={14} /></button>
        <button type="button" className="btn-primary gs-save" onClick={handleSave} disabled={saving || n < 2}>
          {saving ? <Loader2 className="app-spin" size={14} /> : <Save size={14} />} {t('Zapisz trasę')}
        </button>
        <button type="button" className="gs-btn" onClick={onClose} title={t('Zamknij (Esc)')}><X size={15} /></button>
      </header>

      <div className={`gs-body${panel ? ' has-panel' : ''}`}>
        <div className="gs-map">
          <div className="gs-search">
            <Search size={14} />
            <input value={search} onChange={e => onSearch(e.target.value)} placeholder={t('Szukaj miejsca — dodaje punkt')} autoComplete="off" />
            {(searching || results.length > 0) && (
              <div className="gs-results">
                {searching && !results.length && <div className="gs-result is-muted">{t('Szukam…')}</div>}
                {results.map((r, i) => (
                  <button key={`${r.lat},${r.lon},${i}`} type="button" className="gs-result" onClick={() => pickResult(r)}>{r.display_name}</button>
                ))}
              </div>
            )}
          </div>
          {info && <div className="gs-info" role="status">{info}<button type="button" onClick={() => setInfo(null)} aria-label={t('Zamknij')}><X size={12} /></button></div>}
          <div className="gs-hint">{t('Klik na mapie: nowy punkt (')}{modeInfo(drawMode).short.toLowerCase()}{t(') · klik na linii: wstaw punkt · przeciągnij punkt · Del: usuń zaznaczony')}</div>

          <MapContainer center={center} zoom={state.waypoints.length ? 11 : 5} style={{ height: '100%', width: '100%' }} scrollWheelZoom doubleClickZoom={false}>
            <TileLayer url={provider.url} attribution={provider.attribution} />
            <ClickCatcher onClick={at => addPoint(at)} />
            <Camera2 fit={fit} fly={fly} />

            {showContext && contextLines.map(l => (
              <Polyline key={`c-${l.id}`} positions={l.points} pathOptions={{ color: '#6b7c8e', weight: 3, opacity: 0.35, dashArray: l.tracked ? undefined : '4 6', interactive: true, bubblingMouseEvents: false }}>
                <LTooltip sticky>{l.label}</LTooltip>
              </Polyline>
            ))}
            {showContext && shownPins.map(p => (
              <CircleMarker key={`p-${p.kind}-${p.id}`} center={p.at} radius={p.kind === 'stay' ? 7 : 5}
                pathOptions={{ bubblingMouseEvents: false, color: '#fff', weight: 1.5, fillOpacity: 0.9, fillColor: p.kind === 'stay' ? '#2c64a8' : p.kind === 'photo' ? '#138a83' : '#b7791f' }}
                eventHandlers={{ click: e => { L.DomEvent.stopPropagation(e); addPoint(p.at, p.label) } }}>
                <LTooltip>{p.label} {t('— kliknij, aby poprowadzić trasę przez to miejsce')}</LTooltip>
              </CircleMarker>
            ))}

            {legs.map((l, i) => {
              const mode = state.legModes[i] ?? 'straight'
              const mi = modeInfo(mode)
              const failed = mi.routed && !l.snapped
              return (
                <Polyline
                  key={`leg-${i}-${mode}`}
                  positions={l.geometry}
                  pathOptions={{ bubblingMouseEvents: false, color: mi.color, weight: 5, opacity: failed ? 0.55 : 0.9, dashArray: failed || mode === 'straight' || mode === 'ferry' ? '8 8' : undefined }}
                  eventHandlers={{ click: e => { L.DomEvent.stopPropagation(e); insertOnLeg(nearestLeg([e.latlng.lat, e.latlng.lng], legLines), [e.latlng.lat, e.latlng.lng]) } }}
                >
                  <LTooltip sticky>{mi.short} · {fmtKm(l.distanceKm)} km{failed && l.error ? ` · ${l.error}` : ''} {t('— kliknij, aby wstawić punkt')}</LTooltip>
                </Polyline>
              )
            })}

            {state.waypoints.map((w, i) => {
              const kind = i === 0 ? 'start' : i === n - 1 ? 'end' : 'mid'
              return (
                <Marker
                  key={w.id}
                  position={w.at}
                  draggable
                  icon={pointIcon(kind === 'start' ? 'S' : kind === 'end' ? 'C' : '', kind, selected === i)}
                  zIndexOffset={kind === 'mid' ? 0 : 500}
                  eventHandlers={{
                    click: e => { L.DomEvent.stopPropagation(e); setSelected(i) },
                    dragend: e => { const ll = (e.target as L.Marker).getLatLng(); commit(s => move(s, i, [ll.lat, ll.lng])); setSelected(i) },
                  }}
                >
                  {w.name && <LTooltip direction="top" offset={[0, -10]}>{w.name}</LTooltip>}
                </Marker>
              )
            })}
            {hover && <CircleMarker center={hover} radius={7} pathOptions={{ interactive: false, color: '#fff', weight: 2, fillColor: '#111', fillOpacity: 1 }} />}
          </MapContainer>
        </div>

        {panel && (
          <aside className="gs-panel">
            <section className="gs-card">
              <div className="gs-figures">
                <div><span>{t('Dystans')}</span><strong>{fmtKm(stats.distanceKm)} km</strong></div>
                <div><span>{t('Czas (silnik)')}</span><strong>{fmtMin(stats.durationMin)}</strong></div>
                <div><span>{t('Podejścia')}</span><strong>{stats.ascentM != null ? `↑ ${stats.ascentM} m` : '—'}</strong></div>
                <div><span>{t('Zejścia')}</span><strong>{stats.descentM != null ? `↓ ${stats.descentM} m` : '—'}</strong></div>
              </div>
              {stats.minEle != null && <div className="gs-sub">{t('Wysokość')} {stats.minEle}–{stats.maxEle} m n.p.m.</div>}
              <ElevationProfile series={series} onHover={setHover} />
            </section>

            <section className="gs-card">
              <div className="gs-card-head">
                <strong>{t('Punkty i odcinki')}</strong>
                {n > 1 && (
                  <select className="gs-select" value="" onChange={e => { if (e.target.value) commit(s => setLegMode(s, 'all', e.target.value as LegMode)) }} aria-label={t('Ustaw tryb wszystkim odcinkom')}>
                    <option value="">{t('Wszystkie odcinki…')}</option>
                    {LEG_MODES.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                )}
              </div>
              {n === 0 && <div className="gs-empty">{t('Kliknij mapę, wyszukaj miejsce albo zaimportuj plik GPX.')}</div>}
              <ol className="gs-list">
                {state.waypoints.map((w, i) => (
                  <li key={w.id}>
                    <div className={`gs-wp${selected === i ? ' is-sel' : ''}`} onClick={() => { setSelected(i); setFly({ at: w.at, z: 15 }) }}>
                      <span className={`gs-wp-badge${i === 0 ? ' is-start' : i === n - 1 ? ' is-end' : ''}`}>{i === 0 ? 'S' : i === n - 1 ? 'C' : i}</span>
                      <input
                        className="gs-wp-name"
                        value={w.name ?? ''}
                        placeholder={`${w.at[0].toFixed(4)}, ${w.at[1].toFixed(4)}`}
                        onClick={e => e.stopPropagation()}
                        onChange={e => commit(s => ({ ...s, waypoints: s.waypoints.map((x, j) => (j === i ? { ...x, name: e.target.value || undefined } : x)) }))}
                        aria-label={t('Nazwa punktu')}
                      />
                      <button type="button" className="gs-icon" onClick={e => { e.stopPropagation(); removePoint(i) }} title={t('Usuń punkt')}><Trash2 size={13} /></button>
                    </div>
                    {i < n - 1 && legs[i] && (
                      <div className="gs-leg">
                        <span className="gs-dot" style={{ background: modeInfo(state.legModes[i] ?? 'straight').color }} />
                        <select className="gs-select" value={state.legModes[i] ?? 'straight'} onChange={e => commit(s => setLegMode(s, i, e.target.value as LegMode))} aria-label={t('Tryb odcinka {i}', { i: i + 1 })}>
                          {LEG_MODES.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                        </select>
                        <span className="gs-leg-km">{fmtKm(legs[i].distanceKm)} km{legs[i].durationMin != null ? ` · ${fmtMin(legs[i].durationMin)}` : ''}</span>
                        <button type="button" className="gs-icon" title={t('Wstaw punkt w połowie odcinka')} onClick={() => {
                          const g = legs[i].geometry
                          insertOnLeg(i, g[Math.floor(g.length / 2)] ?? w.at)
                        }}><Plus size={12} /></button>
                        {modeInfo(state.legModes[i] ?? 'straight').routed && !legs[i].snapped && legs[i].error && (
                          <div className="gs-leg-err">{legs[i].error}</div>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              {n > 0 && (
                <div className="gs-row">
                  <button type="button" className="gs-btn" onClick={doSimplify} disabled={n < 3}><WandSparkles size={13} /> {t('Uprość')}</button>
                  <select className="gs-select" value={tolerance} onChange={e => setTolerance(Number(e.target.value))} aria-label={t('Tolerancja upraszczania')}>
                    {[5, 10, 25, 50, 100, 250].map(timer => <option key={timer} value={timer}>{timer} m</option>)}
                  </select>
                  <button type="button" className="gs-btn is-danger" onClick={() => { commit({ waypoints: [], legModes: [] }); setSelected(null) }}><Trash2 size={13} /> {t('Wyczyść')}</button>
                </div>
              )}
            </section>

            {travelId && (
              <section className="gs-card">
                <label className="gs-check">
                  <input type="checkbox" checked={showContext} onChange={e => setShowContext(e.target.checked)} />
                  <span>{t('Kontekst podróży na mapie')}</span>
                </label>
                <div className="gs-sub">
                  {contextLines.length} {t('innych tras ·')} {shownPins.filter(p => p.kind === 'stay').length} {t('noclegów ·')} {shownPins.filter(p => p.kind === 'activity').length} {t('aktywności ·')} {shownPins.filter(p => p.kind === 'photo').length} {t('zdjęć')}{date ? ` z ${date}` : ''}. {t('Kliknij punkt kontekstu, aby poprowadzić przez niego trasę.')}
                </div>
              </section>
            )}
          </aside>
        )}
      </div>
    </div>
  )
}
