import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle, Clipboard, Camera, ChevronDown, ChevronUp, FileText, FileUp, Loader2, Pencil, RefreshCw,
  Sparkles, Trash2, Wand2, Paperclip
} from '../../components/icons/symbols'
import { aiApi, type AiApplyPolicy, type AiChange, type AiDraft, type AiMode } from '../../api/ai'
import { travelsApi } from '../../api/travels'
import type { TravelSummary } from '../../types'
import OperationAlert from '../../components/ui/OperationAlert'
import EntityFieldsForm from '../../components/forms/EntityFieldsForm'
import ChangeDiff from '../../features/changes/ChangeDiff'
import { changesApi } from '../../api/changes'
import { t } from '../../i18n'
import { SECTION_LABELS, isEntitySection, visibleFieldsFor } from '../../config/entityFields'
import { pluralize } from '../../utils/formatters'
import { isImageFile } from '../../utils/fileType'

const PHOTO_ACCEPT = 'image/*'
const DOC_ACCEPT = '.pdf,.txt,.csv,.json,.gpx,.doc,.docx,.xls,.xlsx,.kml,.kmz'

interface AiTravelEditorProps {
  travelId: string | null
  isEditing: boolean
  onApplied: (travelId: string) => void
}

const MODES: Array<{ id: AiMode; label: string; hint: string }> = [
  { id: 'create', label: t('Nowa podróż'), hint: t('z planu i plików') },
  { id: 'edit', label: t('Edycja'), hint: t('wybierz podróż') },
  { id: 'auto', label: t('Auto'), hint: t('dobierz podróż') },
]

const sectionLabels: Record<string, string> = {
  travel: t('Podróż'),
  accommodation: t('Noclegi'),
  flight: t('Loty'),
  carTrip: t('Auto'),
  otherTransport: t('Transport'),
  timeline: t('Aktywności'),
  souvenir: t('Zakupy'),
  photo: t('Zdjęcia'),
  summary: t('Podsumowanie'),
}

const RECORD_SECTIONS = new Set(['travel', 'accommodation', 'flight', 'carTrip', 'otherTransport', 'timeline', 'souvenir', 'photo', 'summary'])

const actionLabels: Record<string, string> = {
  create: t('Utwórz'),
  update: t('Aktualizuj'),
  delete: t('Usuń'),
}

const FILE_PURPOSES = [
  { value: 'auto', label: t('Wykryj auto') },
  { value: 'context', label: t('Tylko do odczytu') },
  { value: 'photo', label: t('Zdjęcie do galerii') },
  { value: 'transport', label: t('Bilet / transport') },
  { value: 'flight', label: t('Lot') },
  { value: 'carTrip', label: t('Przejazd autem') },
  { value: 'otherTransport', label: t('Inny transport') },
  { value: 'timeline', label: t('Aktywność') },
  { value: 'souvenir', label: t('Zakup') },
  { value: 'accommodation', label: t('Nocleg') },
  { value: 'gpx', label: t('Trasa GPX') },
]

const GPX_TRANSPORT_TYPES = [
  { value: 'walk', label: t('Pieszo') },
  { value: 'bicycle', label: t('Rower') },
  { value: 'train', label: t('Pociąg') },
  { value: 'bus', label: t('Autobus') },
  { value: 'ferry', label: t('Prom') },
  { value: 'car', label: t('Samochód') },
  { value: 'scooter', label: t('Skuter') },
  { value: 'other', label: t('Inne') },
]

const MARKDOWN_REGEN_PROMPT = `Regeneruj markdown w opisach tej podróży i powiązanych obiektów.

Zakres:
- opis podróży,
- opisy i notatki aktywności/atrakcji,
- opisy pamiątek,
- opisy zdjęć,
- notatki transportu i noclegów, jeśli są opisowe.

Zachowaj fakty, daty, ceny, lokalizacje, kolejność i identyfikatory. Zmień tylko pola tekstowe typu description/notes na czytelny Markdown: akapity, listy, pogrubienia i linki tam, gdzie pasują.`

interface FileEntry {
  file: File
  purpose: string
  gpxTransportType?: string
}

/** Sections the field schema covers — everything else keeps only the JSON escape hatch. */
function hasEditableFields(change: AiChange) {
  return visibleFieldsFor(change.section, change.data ?? {}).length > 0
}

function fileSize(size: number) {
  if (size > 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`
  if (size > 1024) return `${Math.round(size / 1024)} KB`
  return `${size} B`
}

function pastedImageName(type: string, index: number) {
  const ext = type.split('/')[1]?.split('+')[0] || 'png'
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  return `wklejone-zdjecie-${stamp}-${index + 1}.${ext}`
}

export default function AiTravelEditor({ travelId, isEditing, onApplied }: AiTravelEditorProps) {
  const qc = useQueryClient()
  const photoInputRef = useRef<HTMLInputElement>(null)
  const docInputRef = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<AiMode>(isEditing ? 'edit' : 'create')
  const [selectedTravelId, setSelectedTravelId] = useState<string>(travelId ?? '')
  const [applyPolicy, setApplyPolicy] = useState<AiApplyPolicy>(isEditing ? 'replace' : 'empty_only')
  const [prompt, setPrompt] = useState('')
  const [files, setFiles] = useState<FileEntry[]>([])
  const [dragOver, setDragOver] = useState(false)
  const [draft, setDraft] = useState<AiDraft | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editingChangeId, setEditingChangeId] = useState<string | null>(null)
  const [jsonChangeId, setJsonChangeId] = useState<string | null>(null)
  const [editingJson, setEditingJson] = useState('')
  const [editingJsonError, setEditingJsonError] = useState<string | null>(null)
  const [validating, setValidating] = useState(false)

  const { data: travels = [], isLoading: travelsLoading } = useQuery<TravelSummary[]>({
    queryKey: ['travels', 'ai-editor-select'],
    queryFn: () => travelsApi.list(),
  })

  useEffect(() => {
    if (travelId) {
      setSelectedTravelId(travelId)
    }
  }, [travelId])

  const selectedCount = selected.size
  const hasInput = prompt.trim().length > 0 || files.length > 0
  const bigImageCount = files.filter(e => isImageFile(e.file) && e.file.size > 5 * 1024 * 1024).length
  const selectedTravel = travels.find(trip => trip.id === selectedTravelId)
  const hasCurrentTravelFallback = !!selectedTravelId && !selectedTravel
  const requiresTravel = mode === 'edit'
  const canGenerate = hasInput && (!requiresTravel || !!selectedTravelId)

  const grouped = useMemo(() => {
    const result: Record<string, AiChange[]> = {}
    for (const change of draft?.changes ?? []) {
      const key = change.section || 'inne'
      result[key] = result[key] ?? []
      result[key].push(change)
    }
    return result
  }, [draft])
  const selectedChanges = (draft?.changes ?? []).filter(change => selected.has(change.id))
  const selectedCreates = selectedChanges.filter(change => change.action === 'create').length
  const selectedUpdates = selectedChanges.filter(change => change.action === 'update').length
  const selectedDeletes = selectedChanges.filter(change => change.action === 'delete').length
  const claimedAttachmentIds = new Set(selectedChanges.flatMap(change => change.attachmentIds ?? []))
  const unclaimedAttachmentCount = (draft?.attachments ?? []).filter(item => item.purpose !== 'context' && !claimedAttachmentIds.has(item.id)).length

  const addFiles = (next: FileList | File[] | null, inputToReset?: HTMLInputElement | null) => {
    // Copy out of the live FileList before clearing the input — resetting
    // input.value empties the same FileList object `next` may be pointing at.
    const list = next ? Array.from(next) : []
    if (inputToReset) inputToReset.value = ''
    if (list.length === 0) return
    setFiles(prev => [...prev, ...list.map(file => ({
      file,
      purpose: file.name.toLowerCase().endsWith('.gpx') ? 'gpx' : 'auto',
      gpxTransportType: file.name.toLowerCase().endsWith('.gpx') ? 'walk' : undefined,
    }))])
    setMessage(t('Dodano {list}.', { list: pluralize(list.length, 'plik', 'pliki', 'plików') }))
    setError(null)
  }

  const setFileGpxType = (index: number, gpxTransportType: string) => {
    setFiles(prev => prev.map((entry, i) => i === index ? { ...entry, gpxTransportType } : entry))
  }

  const addPastedImages = (items: DataTransferItemList | undefined) => {
    if (!items) return 0
    const pasted = Array.from(items)
      .filter(item => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item, index) => {
        const file = item.getAsFile()
        if (!file) return null
        return new File([file], pastedImageName(file.type, index), {
          type: file.type,
          lastModified: Date.now(),
        })
      })
      .filter((file): file is File => !!file)

    if (pasted.length > 0) {
      setFiles(prev => [...prev, ...pasted.map(file => ({ file, purpose: 'photo' }))])
      setMessage(t('Dodano ze schowka: {pasted}.', { pasted: pluralize(pasted.length, 'obraz', 'obrazy', 'obrazów') }))
      setError(null)
    }
    return pasted.length
  }

  const removeFile = (index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index))
  }

  const toggleChangeAttachment = (changeId: string, attachmentId: string) => {
    setDraft(prev => prev ? {
      ...prev,
      validation: undefined,
      changes: prev.changes.map(change => {
        if (change.id !== changeId) return change
        const ids = new Set(change.attachmentIds ?? [])
        if (ids.has(attachmentId)) ids.delete(attachmentId)
        else ids.add(attachmentId)
        return { ...change, attachmentIds: Array.from(ids) }
      }),
    } : prev)
  }

  const selectMode = (nextMode: AiMode) => {
    setMode(nextMode)
    setApplyPolicy(nextMode === 'edit' ? 'replace' : 'empty_only')
  }

  const setFilePurpose = (index: number, purpose: string) => {
    setFiles(prev => prev.map((entry, i) => i === index ? { ...entry, purpose } : entry))
  }

  const makeDraft = async () => {
    if (mode === 'edit' && !selectedTravelId) {
      setError(t('Wybierz podróż, którą AI ma edytować.'))
      return
    }
    setLoading(true)
    setError(null)
    setMessage(null)
    setDraft(null)
    try {
      const result = await aiApi.draft({
        mode,
        travelId: mode === 'create' ? null : (selectedTravelId || null),
        prompt,
        applyPolicy,
        files: files.map(e => e.file),
        filePurposes: files.map(e =>
          e.purpose === 'gpx' && e.gpxTransportType
            ? `gpx:${e.gpxTransportType}`
            : e.purpose
        ),
      })
      setDraft(result)
      setSelected(new Set(result.changes.filter(c => c.enabled !== false).map(c => c.id)))
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || t('AI nie zwróciło propozycji.'))
    } finally {
      setLoading(false)
    }
  }

  /**
   * Edits land on the local draft only; the whole draft is POSTed back on
   * validate/apply, so a hand-corrected field travels with it. Any previous
   * validation result is dropped — it described the pre-edit draft.
   */
  const updateChangeData = (changeId: string, next: Record<string, unknown>) => {
    setDraft(prev => prev ? {
      ...prev,
      validation: undefined,
      changes: prev.changes.map(c => c.id === changeId ? { ...c, data: next } : c),
    } : prev)
  }

  const toggleEditChange = (change: AiChange) => {
    setEditingChangeId(prev => (prev === change.id ? null : change.id))
    setJsonChangeId(null)
  }

  const toggleJsonChange = (change: AiChange) => {
    if (jsonChangeId === change.id) {
      setJsonChangeId(null)
      return
    }
    setJsonChangeId(change.id)
    setEditingJson(JSON.stringify(change.data, null, 2))
    setEditingJsonError(null)
  }

  const saveEditJson = (changeId: string) => {
    try {
      updateChangeData(changeId, JSON.parse(editingJson))
      setJsonChangeId(null)
      setEditingJsonError(null)
    } catch {
      setEditingJsonError(t('Nieprawidłowy JSON — sprawdź składnię.'))
    }
  }

  const applyDraft = async () => {
    if (!draft || selectedCount === 0) return
    setApplying(true)
    setValidating(true)
    setError(null)
    setMessage(null)
    try {
      const validation = await aiApi.validate(draft, Array.from(selected))
      setDraft(prev => prev ? { ...prev, validation } : prev)
      setValidating(false)
      if (!validation.valid) {
        setError(t('Podgląd zawiera błędy: {x}', { x: validation.errors.join(' ') }))
        return
      }
      const result = await aiApi.apply(draft, Array.from(selected), applyPolicy)
      const byAction = result.applied.reduce<Record<string, number>>((acc, item) => {
        const key = item.action === 'update' ? 'zaktualizowano' : item.action === 'delete' ? t('usunięto') : 'utworzono'
        acc[key] = (acc[key] || 0) + 1
        return acc
      }, {})
      const details = Object.entries(byAction).map(([label, count]) => `${label}: ${count}`).join(', ')
      setMessage(t('Zmiany zapisane pomyślnie — {details}.', { details }))
      await qc.invalidateQueries()
      onApplied(result.travelId)
      setDraft(null)
      setFiles([] as FileEntry[])
      setPrompt('')
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || t('Nie udało się zapisać zmian.'))
    } finally {
      setValidating(false)
      setApplying(false)
    }
  }

  /** Leave the chosen proposals for later, on the page with pending changes. */
  const keepForLater = async () => {
    if (!draft) return
    setApplying(true)
    setError(null)
    try {
      await changesApi.keepDraft({ ...draft, travelId: draft.travelId ?? (mode === 'create' ? null : selectedTravelId || null) }, Array.from(selected))
      await qc.invalidateQueries({ queryKey: ['changes'] })
      // Only the trip's records wait on that page; plan, documents and settings are applied here.
      const skipped = draft.changes.filter(c => selected.has(c.id) && !RECORD_SECTIONS.has(c.section)).length
      setMessage(skipped
        ? t('Zmiany rekordów czekają na stronie „Do zatwierdzenia”. Pozostałych ({n}) nie da się odłożyć, zastosuj je od razu.', { n: skipped })
        : t('Zmiany czekają na stronie „Do zatwierdzenia”.'))
      setDraft(null)
      setFiles([])
      setPrompt('')
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message)
    } finally {
      setApplying(false)
    }
  }

  return (
    <div
      className="ai-workspace"
      onPaste={e => {
        const added = addPastedImages(e.clipboardData?.items)
        if (added > 0) e.preventDefault()
      }}
    >
      <div className="ai-mode-strip">
        {MODES.map(item => (
          <button
            key={item.id}
            type="button"
            className={mode === item.id ? 'active' : ''}
            disabled={item.id === 'edit' && !travelId && !travelsLoading && travels.length === 0}
            onClick={() => selectMode(item.id)}
          >
            <strong>{item.label}</strong>
            <span>{item.hint}</span>
          </button>
        ))}
      </div>

      {(mode === 'edit' || mode === 'auto') && (
        <section className="ai-context-panel">
          <div>
            <strong>{mode === 'edit' ? t('Podróż do edycji') : t('Zakres auto')}</strong>
            <span>
              {mode === 'edit'
                ? t('AI przygotuje zmiany tylko dla wybranej podróży.')
                : t('Możesz wskazać podróż albo zostawić wybór AI na podstawie bazy.')}
            </span>
          </div>
          <select
            value={selectedTravelId}
            onChange={e => setSelectedTravelId(e.target.value)}
            disabled={travelsLoading}
          >
            <option value="">
              {mode === 'edit' ? t('Wybierz podróż...') : t('AI wybierze z bazy')}
            </option>
            {hasCurrentTravelFallback && (
              <option value={selectedTravelId}>{t('Aktualna podróż')}</option>
            )}
            {travels.map(travel => (
              <option key={travel.id} value={travel.id}>
                {travel.name} ({travel.startDate || '?'} - {travel.endDate || '?'})
              </option>
            ))}
          </select>
          {selectedTravel && (
            <small>
              {selectedTravel.countries?.join(', ') || t('Brak krajów')} · {selectedTravel.durationDays || 0} {t('dni')}
            </small>
          )}
        </section>
      )}

      <div className="ai-work-grid">
        <section className="ai-command-surface">
          <div className="ai-surface-title">
            <Wand2 size={17} />
            <span>{t('Instrukcja')}</span>
          </div>
          <textarea
            value={prompt}
            onChange={e => setPrompt(e.target.value)}
            placeholder={t('Wklej plan podróży, opisz co zmienić albo dodaj pliki i napisz co z nimi zrobić...')}
          />
          <div className="ai-command-footer">
            <label>
              {t('Zapis')}
              <select value={applyPolicy} onChange={e => setApplyPolicy(e.target.value as AiApplyPolicy)}>
                <option value="empty_only">{t('Tylko puste pola')}</option>
                <option value="replace">{t('Nadpisuj zaakceptowane')}</option>
              </select>
            </label>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setPrompt(prev => prev.trim() ? `${prev.trim()}\n\n${MARKDOWN_REGEN_PROMPT}` : MARKDOWN_REGEN_PROMPT)}
            >
              <RefreshCw size={16} />
              {t('Regeneruj Markdown')}
            </button>
            <button type="button" className="btn-primary" onClick={makeDraft} disabled={loading || !canGenerate}>
              {loading ? <Loader2 size={16} className="spin-icon" /> : <Sparkles size={16} />}
              {loading ? t('Analizowanie...') : t('Wygeneruj podgląd')}
            </button>
          </div>
        </section>

        <aside className="ai-files-panel">
          <div className="ai-surface-title">
            <FileUp size={17} />
            <span>{t('Pliki')}</span>
          </div>
          <div className="ai-paste-hint">
            <Clipboard size={15} />
            <span>{t('Możesz też wkleić obraz ze schowka skrótem Ctrl+V.')}</span>
          </div>
          <div
            className={`ai-dropzone${dragOver ? ' drag-over' : ''}`}
            onDragOver={e => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onDrop={e => {
              e.preventDefault()
              setDragOver(false)
              addFiles(e.dataTransfer.files)
            }}
          >
            <FileUp size={22} />
            <strong>{files.length ? t('{files} plików gotowych', { files: files.length }) : t('Przeciągnij pliki tutaj')}</strong>
            <span>{t('albo wybierz z telefonu / komputera')}
              {bigImageCount > 0 && <span style={{ color: 'var(--accent-secondary)', marginLeft: 6 }}>· {bigImageCount} {t('duże zdjęcia zostaną zmniejszone dla AI')}</span>}
            </span>
            <div className="ai-dropzone-buttons">
              <label htmlFor="ai-photo-input" className="ai-dropzone-btn">
                <Camera size={16} />
                {t('Zdjęcia')}
              </label>
              <label htmlFor="ai-doc-input" className="ai-dropzone-btn">
                <FileText size={16} />
                {t('Bilety, PDF-y, GPX')}
              </label>
            </div>
          </div>
          {/* Two separate, type-scoped inputs — mixing image/* with document
              extensions in one <input accept> breaks the native multi-select
              picker UI on several mobile browsers (falls back to single-file
              or no multi-select at all). Scoping accept per-input keeps each
              picker in its reliable multi-select mode. */}
          <input
            id="ai-photo-input"
            ref={photoInputRef}
            type="file"
            multiple
            className="visually-hidden-file-input"
            accept={PHOTO_ACCEPT}
            onChange={e => addFiles(e.target.files, photoInputRef.current)}
          />
          <input
            id="ai-doc-input"
            ref={docInputRef}
            type="file"
            multiple
            className="visually-hidden-file-input"
            accept={DOC_ACCEPT}
            onChange={e => addFiles(e.target.files, docInputRef.current)}
          />

          {files.length > 0 && (
            <div className="ai-file-stack">
              <div className="ai-file-bulk-row">
                <span>{t('Wszystkie (')}{files.length}):</span>
                <select
                  className="ai-file-purpose"
                  defaultValue=""
                  onChange={e => {
                    if (e.target.value) {
                      setFiles(prev => prev.map(f => ({ ...f, purpose: e.target.value })))
                      e.target.value = ''
                    }
                  }}
                >
                  <option value="">{t('Ustaw cel wszystkich…')}</option>
                  {FILE_PURPOSES.map(p => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
              </div>
              {files.map((entry, index) => (
                <div key={`${entry.file.name}-${index}`} className="ai-file-item">
                  <FileText size={15} />
                  <span>
                    <strong>{entry.file.name}</strong>
                    <small>
                      {entry.file.type || 'plik'} · {fileSize(entry.file.size)}
                      {entry.file.size > 5 * 1024 * 1024 && isImageFile(entry.file) && (
                        <span style={{ color: 'var(--accent-secondary)', marginLeft: 4 }}>{t('↓ zmniejszone dla AI')}</span>
                      )}
                    </small>
                  </span>
                  <select
                    className="ai-file-purpose"
                    value={entry.purpose}
                    onChange={e => setFilePurpose(index, e.target.value)}
                    title={t('Cel pliku')}
                  >
                    {FILE_PURPOSES.map(p => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                  {entry.purpose === 'gpx' && (
                    <select
                      className="ai-file-purpose"
                      value={entry.gpxTransportType ?? 'walk'}
                      onChange={e => setFileGpxType(index, e.target.value)}
                      title={t('Typ transportu GPX')}
                    >
                      {GPX_TRANSPORT_TYPES.map(row => (
                        <option key={row.value} value={row.value}>{row.label}</option>
                      ))}
                    </select>
                  )}
                  <button type="button" onClick={() => removeFile(index)} title={t('Usuń plik')}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      {error && <OperationAlert tone="danger" title={t('Nie udało się wykonać operacji')} message={error} onClose={() => setError('')} />}
      {message && <OperationAlert tone="success" title={t('Gotowe')} message={message} onClose={() => setMessage('')} />}

      {draft && (
        <section className="ai-preview">
          <div className="ai-preview-header">
            <div>
              <h3>{t('Podgląd zmian')}</h3>
              <p>{draft.summary || t('Gotowe propozycje zmian.')}</p>
            </div>
            <div className="ai-confidence">
              {Math.round((Number(draft.confidence) || 0) * 100)}%
            </div>
          </div>

          <div className="ai-preview-toolbar">
            <div className="ai-preview-totals">
              <span><b>{selectedCount}</b> {t('wybranych')}</span>
              <span className="create"><b>{selectedCreates}</b> {t('nowych')}</span>
              <span className="update"><b>{selectedUpdates}</b> {t('aktualizacji')}</span>
              <span className="delete"><b>{selectedDeletes}</b> {t('usunięć')}</span>
              <span className={unclaimedAttachmentCount ? 'warning' : ''}><Paperclip size={13} /><b>{unclaimedAttachmentCount}</b> {t('bez przypisania')}</span>
            </div>
            <div className="ai-preview-select-actions">
              <button type="button" onClick={() => setSelected(new Set(draft.changes.map(change => change.id)))}>{t('Zaznacz wszystko')}</button>
              <button type="button" onClick={() => setSelected(new Set())}>{t('Wyczyść')}</button>
            </div>
          </div>

          <div className="ai-preview-groups">
            {Object.entries(grouped).map(([section, changes]) => (
              <div key={section} className="ai-change-group">
                <h4>{sectionLabels[section] ?? (isEntitySection(section) ? SECTION_LABELS[section] : section)} <span>{changes.length}</span></h4>
                {changes.map(change => (
                  <div
                    key={change.id}
                    className={`ai-change-item ai-change-${(change.action || 'create').toLowerCase()}${editingChangeId === change.id ? ' ai-change-editing' : ''}`}
                  >
                    <label style={{ display: 'contents' }}>
                      <input
                        type="checkbox"
                        checked={selected.has(change.id)}
                        onChange={e => {
                          setSelected(prev => {
                            const next = new Set(prev)
                            if (e.target.checked) next.add(change.id)
                            else next.delete(change.id)
                            return next
                          })
                        }}
                      />
                      <span>
                        <span className="ai-change-title-row">
                          <strong>{change.title || `${change.action} ${change.section}`}</strong>
                          <b>{actionLabels[(change.action || 'create').toLowerCase()] ?? t('Utwórz')}</b>
                        </span>
                        {change.reason && <em>{change.reason}</em>}
                        <ChangeDiff change={change} />
                        {!!draft.attachments?.length && (
                          <div className="ai-change-attachments">
                            <small>{t('Pliki przypisane do tej zmiany')}</small>
                            <div>
                              {draft.attachments.map(attachment => (
                                <label key={attachment.id}>
                                  <input
                                    type="checkbox"
                                    checked={(change.attachmentIds ?? []).includes(attachment.id)}
                                    onChange={() => toggleChangeAttachment(change.id, attachment.id)}
                                  />
                                  <FileText size={12} />
                                  <span>{attachment.filename}</span>
                                  {attachment.purpose && <b>{attachment.purpose}</b>}
                                </label>
                              ))}
                            </div>
                          </div>
                        )}
                      </span>
                    </label>
                    <div className="ai-change-tools">
                      {change.action !== 'delete' && hasEditableFields(change) && (
                        <button
                          type="button"
                          className="ai-change-edit-btn"
                          title={t('Edytuj pola tej propozycji')}
                          onClick={() => toggleEditChange(change)}
                        >
                          <Pencil size={13} />
                          {editingChangeId === change.id ? t('Zwiń') : t('Edytuj pola')}
                          {editingChangeId === change.id ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </button>
                      )}
                      <button
                        type="button"
                        className="ai-change-json-btn"
                        title={t('Podgląd i edycja surowego JSON-a (pola spoza formularza)')}
                        onClick={() => toggleJsonChange(change)}
                      >
                        JSON
                      </button>
                    </div>

                    {editingChangeId === change.id && (
                      <div className="ai-change-form">
                        <EntityFieldsForm
                          section={change.section}
                          value={change.data ?? {}}
                          before={change.action === 'update' ? change.before : null}
                          onChange={next => updateChangeData(change.id, next)}
                          travelId={draft.travelId ?? selectedTravelId ?? undefined}
                        />
                      </div>
                    )}

                    {jsonChangeId === change.id && (
                      <div className="ai-change-json-editor">
                        <textarea
                          value={editingJson}
                          onChange={e => setEditingJson(e.target.value)}
                          rows={10}
                          spellCheck={false}
                          style={{ fontFamily: 'monospace', fontSize: '0.78rem', width: '100%', resize: 'vertical' }}
                        />
                        {editingJsonError && (
                          <div style={{ color: '#ef4444', fontSize: '0.75rem' }}>{editingJsonError}</div>
                        )}
                        <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.4rem' }}>
                          <button type="button" className="btn-primary" style={{ fontSize: '0.8rem', padding: '4px 12px' }} onClick={() => saveEditJson(change.id)}>
                            {t('Zapisz JSON')}
                          </button>
                          <button type="button" className="btn-secondary" style={{ fontSize: '0.8rem', padding: '4px 12px' }} onClick={() => setJsonChangeId(null)}>
                            {t('Anuluj')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>

          {draft.warnings && draft.warnings.length > 0 && (
            <div className="ai-alert">{draft.warnings.join(' ')}</div>
          )}
          {draft.validation && (
            <div className={`ai-validation-summary ${draft.validation.valid ? 'valid' : 'invalid'}`}>
              <strong>{draft.validation.valid ? t('Podgląd gotowy do zapisu') : t('Podgląd wymaga poprawy')}</strong>
              {draft.validation.errors.map((item, index) => <span key={`e-${index}`}>{item}</span>)}
              {draft.validation.warnings.map((item, index) => <span key={`w-${index}`}>{item}</span>)}
            </div>
          )}

          <div className="ai-preview-actions">
            <button type="button" className="btn-primary" onClick={applyDraft} disabled={applying || selectedCount === 0}>
              {applying ? <RefreshCw size={16} className="spin-icon" /> : <CheckCircle size={16} />}
              {validating ? t('Sprawdzanie...') : applying ? t('Zapisywanie...') : t('Sprawdź i zastosuj ({selectedCount})', { selectedCount })}
            </button>
            <button type="button" className="btn-secondary" onClick={keepForLater} disabled={applying || selectedCount === 0}>
              {t('Odłóż do zatwierdzenia')}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setDraft(null)} disabled={applying}>
              {t('Odrzuć')}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
