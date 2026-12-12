import { useState, useMemo, useRef, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '../../api/auth'
import { mediaUrl } from '../../config/env'
import {
  Trash2, Crop, RefreshCw, Search, ImageOff, HardDrive,
  CheckSquare, Square, AlertTriangle, X, Check, Upload, Images,
} from 'lucide-react'
import GalleryDangerZone from './GalleryDangerZone'
import { locale, t } from '../../i18n'

interface MediaItem {
  path: string
  url: string
  thumbnailUrl: string | null
  filename: string
  userId: string | null
  subfolder: string | null
  sizeBytes: number
  modifiedAt: number
  referenced: boolean
}

interface OrphanThumb {
  path: string
  url: string
  sizeBytes: number
  modifiedAt: number
}

interface MediaListing {
  items: MediaItem[]
  orphanThumbnails: OrphanThumb[]
  summary: {
    totalFiles: number
    totalSizeBytes: number
    unusedCount: number
    unusedSizeBytes: number
    orphanThumbnailCount: number
    orphanThumbnailSizeBytes: number
  }
}

interface DanglingRef {
  entityType: string
  entityLabel: string
  entityId: string | null
  travelId: string | null
  field: string
  value: string
}

function danglingRefKey(r: DanglingRef): string {
  return `${r.entityType}::${r.entityId}::${r.field}::${r.value}`
}

type Filter = 'all' | 'unused' | 'used'

function fmtBytes(b: number) {
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1024 / 1024).toFixed(2)} MB`
}

function withCacheBust(url: string | null, v: number): string | undefined {
  if (!url) return undefined
  const resolved = mediaUrl(url)
  if (!resolved) return undefined
  return `${resolved}${resolved.includes('?') ? '&' : '?'}cb=${Math.round(v)}`
}

export default function MediaManager() {
  const qc = useQueryClient()
  const [filter, setFilter] = useState<Filter>('unused')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false)
  const [confirmDeleteSelected, setConfirmDeleteSelected] = useState(false)
  const [cropTarget, setCropTarget] = useState<MediaItem | null>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const [replaceTarget, setReplaceTarget] = useState<MediaItem | null>(null)

  const { data, isLoading } = useQuery<MediaListing>({
    queryKey: ['admin', 'media'],
    queryFn: adminApi.media,
  })

  const { data: danglingData } = useQuery<{ items: DanglingRef[] }>({
    queryKey: ['admin', 'media', 'dangling-refs'],
    queryFn: adminApi.danglingRefs,
  })
  const danglingRefs = danglingData?.items ?? []

  const invalidate = () => qc.invalidateQueries({ queryKey: ['admin', 'media'] })
  const invalidateDangling = () => qc.invalidateQueries({ queryKey: ['admin', 'media', 'dangling-refs'] })

  const clearDangling = useMutation({
    mutationFn: (items: DanglingRef[]) => adminApi.clearDanglingRefs(items),
    onSuccess: () => invalidateDangling(),
  })

  const deleteSelected = useMutation({
    mutationFn: (paths: string[]) => adminApi.deleteMedia(paths),
    onSuccess: () => { setSelected(new Set()); setConfirmDeleteSelected(false); invalidate() },
  })
  const deleteAllUnused = useMutation({
    mutationFn: () => adminApi.deleteAllUnusedMedia(),
    onSuccess: () => { setSelected(new Set()); setConfirmDeleteAll(false); invalidate() },
  })
  const deleteOrphanThumbs = useMutation({
    mutationFn: (paths: string[]) => adminApi.deleteOrphanThumbnails(paths),
    onSuccess: () => invalidate(),
  })
  const cropMutation = useMutation({
    mutationFn: (v: { path: string; x: number; y: number; width: number; height: number }) =>
      adminApi.cropMedia(v.path, v.x, v.y, v.width, v.height),
    onSuccess: () => { setCropTarget(null); invalidate() },
  })
  const replaceMutation = useMutation({
    mutationFn: (v: { path: string; file: File }) => adminApi.replaceMedia(v.path, v.file),
    onSuccess: () => { setReplaceTarget(null); invalidate() },
  })

  const items = data?.items ?? []
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter(i => {
      if (filter === 'unused' && i.referenced) return false
      if (filter === 'used' && !i.referenced) return false
      if (q && !i.filename.toLowerCase().includes(q) && !(i.userId ?? '').includes(q)) return false
      return true
    })
  }, [items, filter, search])

  const toggle = (path: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path); else next.add(path)
      return next
    })
  }

  const selectAllUnusedVisible = () => {
    setSelected(new Set(filtered.filter(i => !i.referenced).map(i => i.path)))
  }

  const onReplaceFileChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file && replaceTarget) {
      replaceMutation.mutate({ path: replaceTarget.path, file })
    }
    e.target.value = ''
  }

  if (isLoading || !data) return <div className="admin-loading">{t('Ładowanie mediów…')}</div>

  const { summary, orphanThumbnails } = data

  return (
    <div className="admin-section admin-media">
      {/* ── Summary row ─────────────────────────────────────────── */}
      <div className="admin-row">
        <MediaStat icon={<Images size={17} />} label={t('Wszystkie pliki')} value={summary.totalFiles} sub={fmtBytes(summary.totalSizeBytes)} color="blue" />
        <MediaStat icon={<ImageOff size={17} />} label={t('Nieużywane')} value={summary.unusedCount} sub={fmtBytes(summary.unusedSizeBytes)} color="red" />
        <MediaStat icon={<HardDrive size={17} />} label={t('Osierocone miniatury')} value={summary.orphanThumbnailCount} sub={fmtBytes(summary.orphanThumbnailSizeBytes)} color="amber" />
      </div>

      <GalleryDangerZone />

      {orphanThumbnails.length > 0 && (
        <div className="admin-card admin-media-orphan-card">
          <div className="admin-media-orphan-row">
            <AlertTriangle size={15} className="admin-media-orphan-icon" />
            <span>{orphanThumbnails.length} {t('miniatur bez oryginalnego pliku (bezpieczne do usunięcia)')}</span>
            <button
              className="btn-admin-action btn-admin-action--red"
              disabled={deleteOrphanThumbs.isPending}
              onClick={() => deleteOrphanThumbs.mutate(orphanThumbnails.map(entry => entry.path))}
            >
              <Trash2 size={12} /> {t('Usuń wszystkie')}
            </button>
          </div>
        </div>
      )}

      {danglingRefs.length > 0 && (
        <div className="admin-card admin-media-orphan-card">
          <div className="admin-media-orphan-row">
            <AlertTriangle size={15} className="admin-media-orphan-icon" />
            <span>{danglingRefs.length} {t('rekordów wskazuje na nieistniejące pliki (nie z galerii — z noclegów, aktywności, zakupów itd.)')}</span>
            <button
              className="btn-admin-action btn-admin-action--red"
              disabled={clearDangling.isPending}
              onClick={() => clearDangling.mutate(danglingRefs)}
            >
              <Trash2 size={12} /> {t('Wyczyść wszystkie')}
            </button>
          </div>
          <div className="admin-media-grid" style={{ marginTop: '0.5rem' }}>
            {danglingRefs.map(ref => (
              <div key={danglingRefKey(ref)} className="admin-media-tile" style={{ padding: '0.5rem' }}>
                <div className="admin-media-tile-info">
                  <p className="admin-media-tile-name" title={ref.value}>{ref.entityLabel}</p>
                  <p className="admin-media-tile-meta">{ref.field} · {ref.value.split('/').pop()}</p>
                </div>
                <div className="admin-media-tile-actions">
                  <button
                    title={t('Wyczyść referencję')}
                    disabled={clearDangling.isPending}
                    onClick={() => clearDangling.mutate([ref])}
                    className="admin-icon-btn admin-icon-btn--red"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Toolbar ─────────────────────────────────────────────── */}
      <div className="admin-media-toolbar">
        <div className="admin-media-filters">
          {(['unused', 'all', 'used'] as Filter[]).map(f => (
            <button key={f} onClick={() => setFilter(f)} className={`admin-tab admin-tab--sm${filter === f ? ` ${t('admin-tab--active')}` : ''}`}>
              {f === 'unused' ? t('Nieużywane') : f === 'all' ? t('Wszystkie') : t('Używane')}
            </button>
          ))}
        </div>
        <div className="admin-media-search-wrap">
          <Search size={14} className="admin-media-search-icon" />
          <input className="admin-input admin-media-search" placeholder={t('Szukaj po nazwie lub ID użytkownika…')}
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="admin-media-actions">
          <button className="btn-admin-action" onClick={selectAllUnusedVisible} disabled={filtered.every(i => i.referenced)}>
            <CheckSquare size={12} /> {t('Zaznacz nieużywane')}
          </button>
          {selected.size > 0 && (
            confirmDeleteSelected ? (
              <span className="admin-confirm-row">
                <span className="admin-confirm-text">{t('Usunąć')} {selected.size} {t('plików?')}</span>
                <button className="admin-confirm-yes" disabled={deleteSelected.isPending} onClick={() => deleteSelected.mutate([...selected])}>
                  {deleteSelected.isPending ? '…' : t('Usuń')}
                </button>
                <button className="admin-confirm-no" onClick={() => setConfirmDeleteSelected(false)}>{t('Anuluj')}</button>
              </span>
            ) : (
              <button className="btn-admin-action btn-admin-action--red" onClick={() => setConfirmDeleteSelected(true)}>
                <Trash2 size={12} /> {t('Usuń zaznaczone (')}{selected.size})
              </button>
            )
          )}
          {summary.unusedCount > 0 && (
            confirmDeleteAll ? (
              <span className="admin-confirm-row">
                <span className="admin-confirm-text">{t('Usunąć wszystkie')} {summary.unusedCount} {t('nieużywane?')}</span>
                <button className="admin-confirm-yes" disabled={deleteAllUnused.isPending} onClick={() => deleteAllUnused.mutate()}>
                  {deleteAllUnused.isPending ? '…' : t('Usuń')}
                </button>
                <button className="admin-confirm-no" onClick={() => setConfirmDeleteAll(false)}>{t('Anuluj')}</button>
              </span>
            ) : (
              <button className="btn-admin-action btn-admin-action--red" onClick={() => setConfirmDeleteAll(true)}>
                <Trash2 size={12} /> {t('Usuń wszystkie nieużywane')}
              </button>
            )
          )}
        </div>
      </div>

      {/* ── Grid ────────────────────────────────────────────────── */}
      {filtered.length === 0 ? (
        <div className="admin-empty-card">
          <ImageOff size={36} className="admin-empty-icon" />
          <p>{t('Brak plików spełniających kryteria')}</p>
        </div>
      ) : (
        <div className="admin-media-grid">
          {filtered.map(item => (
            <div key={item.path} className={`admin-media-tile${selected.has(item.path) ? ` ${t('admin-media-tile--selected')}` : ''}`}>
              <button className="admin-media-tile-select" onClick={() => toggle(item.path)} title={t('Zaznacz')}>
                {selected.has(item.path) ? <CheckSquare size={16} /> : <Square size={16} />}
              </button>
              {!item.referenced && <span className="admin-badge admin-badge--red admin-media-tile-badge">{t('nieużywane')}</span>}
              <div className="admin-media-tile-img-wrap" onClick={() => toggle(item.path)}>
                <img src={withCacheBust(item.thumbnailUrl ?? item.url, item.modifiedAt)} alt={item.filename} loading="lazy" />
              </div>
              <div className="admin-media-tile-info">
                <p className="admin-media-tile-name" title={item.filename}>{item.filename}</p>
                <p className="admin-media-tile-meta">{fmtBytes(item.sizeBytes)} {t('· user')} {item.userId}</p>
              </div>
              <div className="admin-media-tile-actions">
                <button title={t('Przytnij')} onClick={() => setCropTarget(item)} className="admin-icon-btn admin-icon-btn--blue"><Crop size={13} /></button>
                <button title={t('Podmień plik')} onClick={() => { setReplaceTarget(item); replaceInputRef.current?.click() }} className="admin-icon-btn admin-icon-btn--blue"><Upload size={13} /></button>
                {!item.referenced && (
                  <button title={t('Usuń')} onClick={() => deleteSelected.mutate([item.path])} className="admin-icon-btn admin-icon-btn--red"><Trash2 size={13} /></button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <input ref={replaceInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onReplaceFileChosen} />
      {replaceMutation.isPending && (
        <div className="admin-media-replace-toast"><RefreshCw size={14} className="admin-spin" /> {t('Podmieniam plik…')}</div>
      )}

      {cropTarget && (
        <CropModal
          item={cropTarget}
          onClose={() => setCropTarget(null)}
          onSave={(box) => cropMutation.mutate({ path: cropTarget.path, ...box })}
          saving={cropMutation.isPending}
          error={cropMutation.isError ? t('Nie udało się przyciąć obrazu') : null}
        />
      )}
    </div>
  )
}

function MediaStat({ icon, label, value, sub, color }: { icon: React.ReactNode; label: string; value: number; sub: string; color: string }) {
  return (
    <div className={`admin-stat-card admin-stat-card--${color}`}>
      <div className={`admin-stat-icon admin-stat-icon--${color}`}>{icon}</div>
      <div>
        <p className="admin-stat-value">{value.toLocaleString(locale)}</p>
        <p className="admin-stat-label">{label} · {sub}</p>
      </div>
    </div>
  )
}

// ── Cropper ──────────────────────────────────────────────────────────────────

interface Rect { x: number; y: number; w: number; h: number }
type Handle = 'nw' | 'ne' | 'sw' | 'se' | null

const ASPECTS: { label: string; value: number | null }[] = [
  { label: t('Dowolny'), value: null },
  { label: '1:1', value: 1 },
  { label: '4:3', value: 4 / 3 },
  { label: '16:9', value: 16 / 9 },
  { label: '3:4', value: 3 / 4 },
]

function CropModal({ item, onClose, onSave, saving, error }: {
  item: MediaItem
  onClose: () => void
  onSave: (box: { x: number; y: number; width: number; height: number }) => void
  saving: boolean
  error: string | null
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  const [displayed, setDisplayed] = useState<{ w: number; h: number } | null>(null)
  const [rect, setRect] = useState<Rect | null>(null)
  const [aspect, setAspect] = useState<number | null>(null)
  const dragState = useRef<{ mode: 'new' | 'move' | 'resize'; handle: Handle; startX: number; startY: number; origin: Rect } | null>(null)

  const onImgLoad = () => {
    const img = imgRef.current
    if (!img) return
    setNatural({ w: img.naturalWidth, h: img.naturalHeight })
    const box = img.getBoundingClientRect()
    setDisplayed({ w: box.width, h: box.height })
    // Default: full-image selection, inset by 5%
    const inset = 0.05
    setRect({ x: box.width * inset, y: box.height * inset, w: box.width * (1 - 2 * inset), h: box.height * (1 - 2 * inset) })
  }

  const clamp = useCallback((r: Rect): Rect => {
    if (!displayed) return r
    const x = Math.max(0, Math.min(r.x, displayed.w - 1))
    const y = Math.max(0, Math.min(r.y, displayed.h - 1))
    const w = Math.max(10, Math.min(r.w, displayed.w - x))
    const h = Math.max(10, Math.min(r.h, displayed.h - y))
    return { x, y, w, h }
  }, [displayed])

  const getPoint = (e: React.MouseEvent) => {
    const box = containerRef.current!.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top }
  }

  const startNew = (e: React.MouseEvent) => {
    const p = getPoint(e)
    dragState.current = { mode: 'new', handle: null, startX: p.x, startY: p.y, origin: { x: p.x, y: p.y, w: 0, h: 0 } }
    setRect({ x: p.x, y: p.y, w: 0, h: 0 })
  }

  const startMove = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!rect) return
    const p = getPoint(e)
    dragState.current = { mode: 'move', handle: null, startX: p.x, startY: p.y, origin: rect }
  }

  const startResize = (e: React.MouseEvent, handle: Handle) => {
    e.stopPropagation()
    if (!rect) return
    const p = getPoint(e)
    dragState.current = { mode: 'resize', handle, startX: p.x, startY: p.y, origin: rect }
  }

  const onMouseMove = (e: React.MouseEvent) => {
    const drag = dragState.current
    if (!drag || !displayed) return
    const p = getPoint(e)
    const dx = p.x - drag.startX
    const dy = p.y - drag.startY

    if (drag.mode === 'new') {
      const x = Math.min(drag.startX, p.x)
      const y = Math.min(drag.startY, p.y)
      let w = Math.abs(p.x - drag.startX)
      let h = Math.abs(p.y - drag.startY)
      if (aspect) h = w / aspect
      setRect(clamp({ x, y, w, h }))
      return
    }

    if (drag.mode === 'move') {
      setRect(clamp({ ...drag.origin, x: drag.origin.x + dx, y: drag.origin.y + dy }))
      return
    }

    if (drag.mode === 'resize' && drag.handle) {
      const o = drag.origin
      const anchorX = drag.handle.includes('w') ? o.x + o.w : o.x
      const anchorY = drag.handle.includes('n') ? o.y + o.h : o.y
      const movingX = drag.handle.includes('w') ? o.x + dx : o.x + o.w + dx
      const movingY = drag.handle.includes('n') ? o.y + dy : o.y + o.h + dy
      let w = movingX - anchorX
      let h = movingY - anchorY
      if (aspect) {
        const sign = (v: number) => (v < 0 ? -1 : 1)
        if (Math.abs(w) / aspect > Math.abs(h)) h = sign(h || 1) * Math.abs(w) / aspect
        else w = sign(w || 1) * Math.abs(h) * aspect
      }
      const x = Math.min(anchorX, anchorX + w)
      const y = Math.min(anchorY, anchorY + h)
      setRect(clamp({ x, y, w: Math.abs(w), h: Math.abs(h) }))
    }
  }

  const endDrag = () => { dragState.current = null }

  const applyAspect = (a: number | null) => {
    setAspect(a)
    if (a && rect) {
      const cx = rect.x + rect.w / 2
      const cy = rect.y + rect.h / 2
      let w = rect.w
      let h = w / a
      if (displayed && h > displayed.h) { h = rect.h; w = h * a }
      setRect(clamp({ x: cx - w / 2, y: cy - h / 2, w, h }))
    }
  }

  const handleSave = () => {
    if (!rect || !natural || !displayed) return
    const scaleX = natural.w / displayed.w
    const scaleY = natural.h / displayed.h
    onSave({ x: rect.x * scaleX, y: rect.y * scaleY, width: rect.w * scaleX, height: rect.h * scaleY })
  }

  return (
    <div className="detail-modal-overlay" onClick={onClose}>
      <div className="detail-modal admin-crop-modal" onClick={e => e.stopPropagation()}>
        <div className="detail-modal-header admin-crop-modal-header">
          <div className="detail-modal-header-info">
            <p className="detail-modal-type">{t('Kadrowanie')}</p>
            <p className="detail-modal-route">{item.filename}</p>
          </div>
          <button className="detail-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="detail-modal-body">
          <div className="admin-crop-aspect-row">
            {ASPECTS.map(a => (
              <button key={a.label} className={`admin-tab admin-tab--sm${aspect === a.value ? ` ${t('admin-tab--active')}` : ''}`} onClick={() => applyAspect(a.value)}>
                {a.label}
              </button>
            ))}
          </div>
          <div
            ref={containerRef}
            className="admin-crop-container"
            onMouseDown={startNew}
            onMouseMove={onMouseMove}
            onMouseUp={endDrag}
            onMouseLeave={endDrag}
          >
            <img ref={imgRef} src={mediaUrl(item.url)} alt={item.filename} onLoad={onImgLoad} draggable={false} className="admin-crop-img" />
            {rect && (
              <div
                className="admin-crop-rect"
                style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
                onMouseDown={startMove}
              >
                {(['nw', 'ne', 'sw', 'se'] as Handle[]).map(h => (
                  <span key={h} className={`admin-crop-handle admin-crop-handle--${h}`} onMouseDown={e => startResize(e, h)} />
                ))}
              </div>
            )}
          </div>
          {natural && rect && displayed && (
            <p className="admin-media-tile-meta admin-crop-dims">
              {Math.round((rect.w * natural.w) / displayed.w)} × {Math.round((rect.h * natural.h) / displayed.h)} px
            </p>
          )}
          {error && <p className="admin-crop-error">{error}</p>}
        </div>
        <div className="admin-settings-actions admin-crop-actions">
          <button className="btn" onClick={onClose}>{t('Anuluj')}</button>
          <button className="btn btn-primary" disabled={saving || !rect} onClick={handleSave}>
            {saving ? t('Zapisywanie…') : <><Check size={14} /> {t('Zastosuj kadrowanie')}</>}
          </button>
        </div>
      </div>
    </div>
  )
}
