import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  X, ChevronLeft, ChevronRight, Info, Pencil, Download, ExternalLink, Maximize, Minimize,
  Plus, Minus, RotateCcw, Loader2, Video, Image as ImageIcon,
} from '../icons/symbols'
import { useUIStore } from '../../stores/uiStore'
import { photosApi } from '../../api/index'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { imgUrl } from '../../utils/imageUrl'
import type { Photo } from '../../types'
import { useZoomPan } from '../photo-viewer/useZoomPan'
import PhotoInfoPanel, { type PhotoExif } from '../photo-viewer/PhotoInfoPanel'
import PhotoMetaModal from '../photos/PhotoMetaModal'
import { t } from '../../i18n'

/** Long edge of the NAS screen rendition (`previewPath`) — must match the backend. */
const PREVIEW_EDGE = 2560

const PANEL_KEY = 'photo-viewer-panel'
const readPanel = () => {
  try {
    const v = localStorage.getItem(PANEL_KEY)
    if (v != null) return v === '1'
  } catch { /* storage blocked */ }
  return window.innerWidth >= 900
}

export default function Lightbox() {
  const photoId = useUIStore(s => s.lightboxPhotoId)
  if (!photoId) return null
  return <PhotoViewer photoId={photoId} />
}

function PhotoViewer({ photoId }: { photoId: string }) {
  const { lightboxPhotoIds: ids, closeLightbox, showNextPhoto, showPreviousPhoto } = useUIStore()
  const queryClient = useQueryClient()

  const { data: photo, isError } = useQuery<Photo>({
    queryKey: queryKeys.photos.detail(photoId),
    queryFn: () => photosApi.get(photoId),
  })
  const isVideo = photo?.mediaType === 'video'
  const isLibrary = photo?.source === 'library'

  const [panelOpen, setPanelOpen] = useState(readPanel)
  const editing = useUIStore(s => s.lightboxEditing)
  const setEditing = useUIStore(s => s.setLightboxEditing)
  const [fullscreen, setFullscreen] = useState(() => !!document.fullscreenElement)

  // ── which bitmap is on screen ──
  // thumb (instant placeholder) → screen rendition / stored file → original (NAS, on demand)
  const thumbSrc = imgUrl(photo?.thumbnailPath)
  const previewSrc = imgUrl(photo?.previewPath ?? undefined)
  const originalSrc = imgUrl(photo?.imagePath)
  const [wantOriginal, setWantOriginal] = useState(false)
  const [loaded, setLoaded] = useState<Record<string, boolean>>({})
  const [failed, setFailed] = useState<Record<string, boolean>>({})
  const mainSrc = (() => {
    if (!previewSrc) return failed[originalSrc ?? ''] ? thumbSrc : originalSrc
    if (wantOriginal && originalSrc && !failed[originalSrc]) return originalSrc
    return failed[previewSrc] ? originalSrc : previewSrc
  })()
  // keep showing the last good bitmap while the next one downloads
  const [shownSrc, setShownSrc] = useState<string | undefined>()
  useEffect(() => { if (mainSrc && loaded[mainSrc]) setShownSrc(mainSrc) }, [mainSrc, loaded])
  const upgrading = !!mainSrc && mainSrc !== shownSrc && !failed[mainSrc]
  const anyLoaded = !!shownSrc

  const [displayed, setDisplayed] = useState<{ w: number; h: number } | null>(null)
  const knownDims = photo?.width && photo?.height ? { w: photo.width, h: photo.height } : null

  const zoom = useZoomPan({
    onSwipe: dir => (dir > 0 ? showNextPhoto() : showPreviousPhoto()),
  })
  const { setNatural } = zoom
  useEffect(() => { if (knownDims && !isVideo) setNatural(knownDims) }, [knownDims?.w, knownDims?.h, isVideo]) // eslint-disable-line react-hooks/exhaustive-deps

  const onBitmapLoad = (src: string) => (e: React.SyntheticEvent<HTMLImageElement>) => {
    const el = e.currentTarget
    setLoaded(l => ({ ...l, [src]: true }))
    // geometry follows the original's pixel size when the record knows it, so
    // 100 % means the original's pixels even while a rendition is on screen
    if (!knownDims) setNatural({ w: el.naturalWidth, h: el.naturalHeight })
    setDisplayed(src === thumbSrc && src !== originalSrc ? { w: el.naturalWidth, h: el.naturalHeight } : null)
  }

  // zoomed past what the screen rendition holds → fetch the original
  const dpr = window.devicePixelRatio || 1
  useEffect(() => {
    if (!previewSrc || wantOriginal || !zoom.natural) return
    const longEdge = Math.max(zoom.natural.w, zoom.natural.h)
    if (longEdge <= PREVIEW_EDGE) return
    const drawn = longEdge * zoom.scale * dpr
    if (drawn > PREVIEW_EDGE * 1.05) setWantOriginal(true)
  }, [zoom.scale, zoom.natural, previewSrc, wantOriginal, dpr])

  // file metadata — after the picture is up, so the NAS serves the picture first
  const { data: exif, isLoading: exifLoading } = useQuery<PhotoExif>({
    queryKey: queryKeys.photos.exif(photoId),
    queryFn: () => photosApi.exif(photoId),
    enabled: !!photo && (anyLoaded || isVideo || !!failed[mainSrc ?? '']),
    staleTime: 10 * 60_000,
    retry: false,
  })
  const { data: travel } = useQuery<{ name?: string; title?: string }>({
    queryKey: queryKeys.travels.detail(photo?.travelId ?? ''),
    queryFn: () => travelsApi.get(photo!.travelId),
    enabled: !!photo?.travelId && panelOpen,
    staleTime: 5 * 60_000,
  })
  // uploads: the file's own size is the truth once read
  useEffect(() => {
    if (!knownDims && exif?.file?.width && exif.file.height && !isVideo && shownSrc === originalSrc) {
      setNatural({ w: exif.file.width, h: exif.file.height })
    }
  }, [exif, knownDims, isVideo, shownSrc, originalSrc, setNatural])

  // ── neighbours: warm the cache so arrows feel instant (light files only) ──
  const index = ids.indexOf(photoId)
  useEffect(() => {
    if (index < 0 || ids.length < 2) return
    const near = [ids[(index + 1) % ids.length], ids[(index - 1 + ids.length) % ids.length]]
    near.forEach(id => {
      queryClient.prefetchQuery({ queryKey: queryKeys.photos.detail(id), queryFn: () => photosApi.get(id), staleTime: 60_000 })
        .then(() => {
          const p = queryClient.getQueryData<Photo>(queryKeys.photos.detail(id))
          if (!p || p.mediaType === 'video') return
          // never pull a NAS original ahead of time — only its screen rendition
          const src = imgUrl(p.source === 'library' ? (p.previewPath ?? p.thumbnailPath) : p.imagePath)
          if (src) { const im = new Image(); im.decoding = 'async'; im.src = src }
        })
        .catch(() => {})
    })
  }, [index, ids, queryClient])

  // ── panel / fullscreen ──
  const togglePanel = useCallback(() => {
    setPanelOpen(v => {
      try { localStorage.setItem(PANEL_KEY, v ? '0' : '1') } catch { /* ignore */ }
      return !v
    })
  }, [])
  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])
  const toggleFullscreen = useCallback(() => {
    // the whole document, so moving to the next photo keeps full screen
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
    else document.documentElement.requestFullscreen?.().catch(() => {})
  }, [])

  const close = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
    closeLightbox()
  }, [closeLightbox])

  // ── keyboard ──
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing) return
      const tItem = e.target as HTMLElement | null
      if (tItem && (tItem.tagName === 'INPUT' || tItem.tagName === 'TEXTAREA' || tItem.isContentEditable)) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const z = zoomRef.current
      const dprNow = window.devicePixelRatio || 1
      switch (e.key) {
        case 'Escape': if (!document.fullscreenElement) close(); break
        case 'ArrowRight': showNextPhoto(); break
        case 'ArrowLeft': showPreviousPhoto(); break
        case '+': case '=': z.zoomBy(1.25); break
        case '-': case '_': z.zoomBy(0.8); break
        case '0': z.fit(); break
        case '1': z.zoomTo(1); break
        case '2': z.zoomTo(2); break
        case 'p': case 'P': z.zoomTo(1 / dprNow); break
        case 'w': case 'W': z.fill(); break
        case 'r': z.rotate(90); break
        case 'R': z.rotate(-90); break
        case 'i': case 'I': togglePanel(); break
        case 'f': case 'F': toggleFullscreen(); break
        default: return
      }
      e.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [editing, close, showNextPhoto, showPreviousPhoto, togglePanel, toggleFullscreen])

  const hasNavigation = ids.length > 1
  const percent = Math.round(zoom.scale * 100)
  const at = (target: number) => Math.abs(zoom.scale - target) < 0.004 && zoom.mode === 'custom'
  const nat = zoom.natural
  const pixelPeep = zoom.scale * dpr >= 3

  const imgStyle: React.CSSProperties | undefined = nat
    ? {
        width: nat.w * zoom.scale,
        height: nat.h * zoom.scale,
        transform: `translate(-50%, -50%) translate(${zoom.x}px, ${zoom.y}px) rotate(${zoom.rotation}deg)`,
      }
    : undefined

  const downloadName = photo?.filename || 'zdjecie'
  const editable = !!photo

  return (
    <div className={`pv${panelOpen ? ' pv-with-panel' : ''}`} role="dialog" aria-modal="true" aria-label={t('Podgląd zdjęcia')}>
      <div className="pv-main">
        {/* ── top bar ── */}
        <div className="pv-topbar">
          <div className="pv-topbar-title">
            <span className="pv-type-icon">{isVideo ? <Video size={14} /> : <ImageIcon size={14} />}</span>
            {index >= 0 && ids.length > 0 && <span className="pv-counter">{index + 1} / {ids.length}</span>}
            <span className="pv-filename" title={photo?.filename}>{photo?.filename}</span>
          </div>
          <div className="pv-topbar-actions">
            {editable && (
              <button type="button" className="pv-tool" onClick={() => setEditing(true)} title={t('Edytuj metadane')} aria-label={t('Edytuj metadane')}>
                <Pencil size={16} />
              </button>
            )}
            {originalSrc && (
              <a className="pv-tool" href={originalSrc} download={downloadName} title={t('Pobierz oryginał')} aria-label={t('Pobierz oryginał')}>
                <Download size={16} />
              </a>
            )}
            {originalSrc && (
              <a className="pv-tool" href={originalSrc} target="_blank" rel="noreferrer" title={t('Otwórz oryginał w nowej karcie')} aria-label={t('Otwórz oryginał w nowej karcie')}>
                <ExternalLink size={16} />
              </a>
            )}
            <button type="button" className="pv-tool" onClick={toggleFullscreen} title={fullscreen ? t('Wyjdź z pełnego ekranu (F)') : t('Pełny ekran (F)')} aria-label={t('Pełny ekran')}>
              {fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
            </button>
            <button type="button" className={`pv-tool${panelOpen ? ' is-active' : ''}`} onClick={togglePanel} title={t('Informacje (I)')} aria-label={t('Informacje')} aria-pressed={panelOpen}>
              <Info size={16} />
            </button>
            <span className="pv-sep" />
            <button type="button" className="pv-tool pv-close" onClick={close} title={t('Zamknij (Esc)')} aria-label={t('Zamknij')}>
              <X size={18} />
            </button>
          </div>
        </div>

        {/* ── stage ── */}
        <div
          ref={zoom.stageRef}
          className={`pv-stage${zoom.canPan ? ' can-pan' : ''}${zoom.dragging ? ' is-dragging' : ''}${zoom.animate ? ' is-animating' : ''}`}
          {...(isVideo ? {} : zoom.handlers)}
          onClick={e => {
            // a plain click on the empty backdrop closes; a drag, or a click on the photo
            // itself (it has pointer-events: none, so its clicks land on the stage), never does
            if (e.target === e.currentTarget && !zoom.wasDrag() && !zoom.canPan && !zoom.isOverImage(e)) close()
          }}
        >
          {isError && (
            <div className="pv-message">
              <strong>{t('Nie udało się wczytać zdjęcia')}</strong>
              <span>{t('Mogło zostać usunięte albo nie masz do niego dostępu.')}</span>
            </div>
          )}

          {photo && isVideo && (
            <video src={originalSrc} className="pv-video" controls autoPlay playsInline poster={thumbSrc} />
          )}

          {photo && !isVideo && (
            <>
              {/* placeholder: the gallery thumbnail, already in the browser cache */}
              {thumbSrc && !anyLoaded && (
                nat
                  ? <img src={thumbSrc} alt="" aria-hidden="true" className="pv-img pv-img-placeholder" style={imgStyle} draggable={false} />
                  : <img src={thumbSrc} alt="" aria-hidden="true" className="pv-img-contain" draggable={false} />
              )}
              {shownSrc && shownSrc !== mainSrc && (
                <img src={shownSrc} alt="" aria-hidden="true" className="pv-img" style={imgStyle} draggable={false} />
              )}
              {mainSrc && (
                <img
                  key={mainSrc}
                  src={mainSrc}
                  alt={photo.description || photo.filename}
                  className={`pv-img${pixelPeep ? ' is-pixelated' : ''}${loaded[mainSrc] ? ' is-ready' : ' is-loading'}`}
                  style={imgStyle ?? { opacity: 0 }}
                  draggable={false}
                  decoding="async"
                  onLoad={onBitmapLoad(mainSrc)}
                  onError={() => setFailed(f => ({ ...f, [mainSrc]: true }))}
                />
              )}
              {(upgrading || !anyLoaded) && !isError && (
                <div className="pv-spinner" role="status">
                  <Loader2 size={14} className="app-spin" />
                  {anyLoaded && mainSrc === originalSrc ? t('Wczytuję oryginał…') : isLibrary ? t('Wczytuję z NAS…') : t('Wczytuję…')}
                </div>
              )}
              {failed[mainSrc ?? ''] && !shownSrc && (
                <div className="pv-message">
                  <strong>{t('Przeglądarka nie może wyświetlić tego pliku')}</strong>
                  <span>{isLibrary ? t('Plik na NAS-ie jest niedostępny albo w nieobsługiwanym formacie.') : t('Plik jest uszkodzony albo w nieobsługiwanym formacie.')}</span>
                </div>
              )}
            </>
          )}

          {hasNavigation && (
            <>
              <button className="pv-nav pv-nav-prev" type="button" onClick={showPreviousPhoto} title={t('Poprzednie (←)')} aria-label={t('Poprzednie zdjęcie')}>
                <ChevronLeft size={26} />
              </button>
              <button className="pv-nav pv-nav-next" type="button" onClick={showNextPhoto} title={t('Następne (→)')} aria-label={t('Następne zdjęcie')}>
                <ChevronRight size={26} />
              </button>
            </>
          )}

          {!isVideo && nat && zoom.canPan && (
            <Navigator zoom={zoom} src={thumbSrc ?? shownSrc} />
          )}
        </div>

        {/* ── zoom toolbar ── */}
        {photo && !isVideo && (
          <div className="pv-toolbar" role="toolbar" aria-label={t('Powiększenie')}>
            <div className="pv-toolgroup">
              <button type="button" className="pv-tool" onClick={() => zoom.zoomBy(0.8)} disabled={zoom.scale <= zoom.minScale + 1e-3} title={t('Pomniejsz (−)')} aria-label={t('Pomniejsz')}><Minus /></button>
              <button type="button" className="pv-zoom-readout" onClick={zoom.fit} title={t('Dopasuj (0)')}>{percent}%</button>
              <button type="button" className="pv-tool" onClick={() => zoom.zoomBy(1.25)} disabled={zoom.scale >= zoom.maxScale - 1e-3} title={t('Powiększ (+)')} aria-label={t('Powiększ')}><Plus size={16} /></button>
            </div>
            <div className="pv-toolgroup pv-segmented">
              <button type="button" className={zoom.mode === 'fit' ? 'is-active' : ''} onClick={zoom.fit} title={t('Cały kadr na ekranie (0)')}>{t('Dopasuj')}</button>
              <button type="button" className={zoom.mode === 'fill' ? 'is-active' : ''} onClick={zoom.fill} title={t('Wypełnij ekran, przycinając brzegi (W)')}>{t('Wypełnij')}</button>
              <button type="button" className={at(1) ? 'is-active' : ''} onClick={() => zoom.zoomTo(1)} title={t('100 % — piksel obrazu = piksel CSS (1)')}>100%</button>
              {Math.abs(dpr - 1) > 0.01 && (
                <button type="button" className={at(1 / dpr) ? 'is-active' : ''} onClick={() => zoom.zoomTo(1 / dpr)} title={t('1:1 — piksel obrazu = piksel ekranu (skalowanie systemu {dpr} %) (P)', { dpr: Math.round(dpr * 100) })}>1:1</button>
              )}
              <button type="button" className={at(2) ? 'is-active' : ''} onClick={() => zoom.zoomTo(2)} title="200 % (2)">200%</button>
            </div>
            <div className="pv-toolgroup">
              <button type="button" className="pv-tool" onClick={() => zoom.rotate(-90)} title={t('Obróć w lewo (Shift+R)')} aria-label={t('Obróć w lewo')}><RotateCcw size={15} /></button>
              <button type="button" className="pv-tool pv-flip" onClick={() => zoom.rotate(90)} title={t('Obróć w prawo (R)')} aria-label={t('Obróć w prawo')}><RotateCcw size={15} /></button>
            </div>
            {previewSrc && (
              <div className="pv-toolgroup">
                <button
                  type="button"
                  className={`pv-quality${shownSrc === originalSrc ? ' is-active' : ''}`}
                  onClick={() => setWantOriginal(true)}
                  disabled={wantOriginal}
                  title={shownSrc === originalSrc ? t('Wyświetlany jest oryginalny plik') : t('Wyświetlany jest podgląd ekranowy — kliknij, aby wczytać oryginał z NAS')}
                >
                  {shownSrc === originalSrc ? t('Oryginał') : wantOriginal ? t('Wczytuję…') : t('Podgląd · wczytaj oryginał')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {panelOpen && photo && (
        <PhotoInfoPanel
          photo={photo}
          exif={exif}
          exifLoading={exifLoading && !!photo}
          travelName={travel?.name || travel?.title}
          histogramSrc={thumbSrc}
          displayed={displayed}
        />
      )}

      {editing && photo && (
        <div className="pv-editor-layer" onClick={e => e.stopPropagation()}>
          <PhotoMetaModal
            key={photo.id}
            photo={photo}
            travelName={travel?.name || travel?.title}
            onClose={() => setEditing(false)}
            // saved: the photo behind moves to its neighbour and the form stays
            // open for it (remounted by `key`)
            onStep={hasNavigation ? dir => (dir > 0 ? showNextPhoto() : showPreviousPhoto()) : undefined}
            canStep={{ prev: hasNavigation, next: hasNavigation }}
            onSaved={() => {
              queryClient.invalidateQueries({ queryKey: ['photos'] })
              if (photo.travelId) queryClient.invalidateQueries({ queryKey: queryKeys.travels.photos(photo.travelId) })
            }}
          />
        </div>
      )}
    </div>
  )
}

/** Overview of the whole frame with the visible part outlined; click or drag to move. */
function Navigator({ zoom, src }: { zoom: ReturnType<typeof useZoomPan>; src?: string }) {
  const nat = zoom.natural!
  const turned = zoom.rotation % 180 !== 0
  const vis = turned ? { w: nat.h, h: nat.w } : nat
  const maxW = 168, maxH = 120
  const k = Math.min(maxW / vis.w, maxH / vis.h)
  const bw = vis.w * k, bh = vis.h * k
  const W = vis.w * zoom.scale, H = vis.h * zoom.scale
  const rx = (W / 2 - zoom.x - zoom.stage.w / 2) / W
  const ry = (H / 2 - zoom.y - zoom.stage.h / 2) / H
  const rw = Math.min(1, zoom.stage.w / W)
  const rh = Math.min(1, zoom.stage.h / H)
  const dragging = useRef(false)

  const moveTo = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const fx = (e.clientX - rect.left) / rect.width
    const fy = (e.clientY - rect.top) / rect.height
    zoom.panTo(W / 2 - fx * W, H / 2 - fy * H)
  }

  return (
    <div
      className="pv-navigator"
      style={{ width: bw, height: bh }}
      onPointerDown={e => { e.stopPropagation(); dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); moveTo(e) }}
      onPointerMove={e => { if (dragging.current) moveTo(e) }}
      onPointerUp={() => { dragging.current = false }}
      onPointerCancel={() => { dragging.current = false }}
      onDoubleClick={e => e.stopPropagation()}
      title={t('Przeciągnij, aby przesunąć widok')}
    >
      {src && (
        <img
          src={src}
          alt=""
          draggable={false}
          style={{
            width: turned ? bh : bw,
            height: turned ? bw : bh,
            transform: `translate(-50%, -50%) rotate(${zoom.rotation}deg)`,
          }}
        />
      )}
      <span
        className="pv-navigator-view"
        style={{
          left: `${Math.max(0, rx) * 100}%`,
          top: `${Math.max(0, ry) * 100}%`,
          width: `${rw * 100}%`,
          height: `${rh * 100}%`,
        }}
      />
    </div>
  )
}
