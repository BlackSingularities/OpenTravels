import { useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Bot, CheckCircle, FileUp, RefreshCw, Sparkles, Wand2 } from 'lucide-react'
import { aiApi, type AiApplyPolicy, type AiChange, type AiDraft, type AiMode } from '../../api/ai'

interface AiTravelEditorProps {
  travelId: string | null
  isEditing: boolean
  onApplied: (travelId: string) => void
}

const sectionLabels: Record<string, string> = {
  travel: 'Podroz',
  accommodation: 'Nocleg',
  flight: 'Lot',
  carTrip: 'Auto',
  otherTransport: 'Transport',
  timeline: 'Atrakcja',
  souvenir: 'Pamiatka',
  photo: 'Zdjecie',
}

function formatData(data: Record<string, unknown>) {
  const entries = Object.entries(data || {}).filter(([, value]) => value !== undefined && value !== null && value !== '')
  if (!entries.length) return 'Brak pol do podgladu'
  return entries.slice(0, 8).map(([key, value]) => {
    const rendered = typeof value === 'object' ? JSON.stringify(value) : String(value)
    return `${key}: ${rendered}`
  }).join(' | ')
}

export default function AiTravelEditor({ travelId, isEditing, onApplied }: AiTravelEditorProps) {
  const qc = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<AiMode>(isEditing ? 'edit' : 'create')
  const [applyPolicy, setApplyPolicy] = useState<AiApplyPolicy>('empty_only')
  const [prompt, setPrompt] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [draft, setDraft] = useState<AiDraft | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const selectedCount = selected.size
  const hasInput = prompt.trim().length > 0 || files.length > 0

  const grouped = useMemo(() => {
    const result: Record<string, AiChange[]> = {}
    for (const change of draft?.changes ?? []) {
      const key = change.section || 'inne'
      result[key] = result[key] ?? []
      result[key].push(change)
    }
    return result
  }, [draft])

  const chooseFiles = (next: FileList | null) => {
    if (!next) return
    setFiles(prev => [...prev, ...Array.from(next)])
    if (fileRef.current) fileRef.current.value = ''
  }

  const makeDraft = async () => {
    setLoading(true)
    setError(null)
    setMessage(null)
    setDraft(null)
    try {
      const result = await aiApi.draft({ mode, travelId, prompt, applyPolicy, files })
      setDraft(result)
      setSelected(new Set(result.changes.filter(c => c.enabled !== false).map(c => c.id)))
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || 'AI nie zwrocilo propozycji.')
    } finally {
      setLoading(false)
    }
  }

  const applyDraft = async () => {
    if (!draft || selectedCount === 0) return
    setApplying(true)
    setError(null)
    setMessage(null)
    try {
      const result = await aiApi.apply(draft, Array.from(selected), applyPolicy)
      setMessage(`Zastosowano zmian: ${result.applied.length}`)
      await qc.invalidateQueries({ queryKey: ['travel'] })
      await qc.invalidateQueries({ queryKey: ['travels'] })
      onApplied(result.travelId)
      setDraft(null)
      setFiles([])
      setPrompt('')
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || 'Nie udalo sie zapisac zmian.')
    } finally {
      setApplying(false)
    }
  }

  return (
    <section className="ai-editor-panel">
      <div className="ai-editor-header">
        <div>
          <h2><Bot size={20} /> Edytor AI</h2>
          <p>Wklej plan, dodaj bilety, PDF-y albo zdjecia. AI przygotuje propozycje, a zapis nastapi dopiero po akceptacji.</p>
        </div>
        <Sparkles size={22} />
      </div>

      <div className="ai-editor-controls">
        <div className="field">
          <label>Tryb</label>
          <select value={mode} onChange={e => setMode(e.target.value as AiMode)}>
            <option value="create">Nowa podroz</option>
            <option value="edit" disabled={!travelId}>Edycja tej podrozy</option>
            <option value="auto">Auto - dobierz podroz z bazy</option>
          </select>
        </div>
        <div className="field">
          <label>Zasada zapisu</label>
          <select value={applyPolicy} onChange={e => setApplyPolicy(e.target.value as AiApplyPolicy)}>
            <option value="empty_only">Tylko puste pola</option>
            <option value="replace">Nadpisuj zaakceptowane</option>
          </select>
        </div>
      </div>

      <div className="field">
        <label>Prompt lub plan podrozy</label>
        <textarea
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
          rows={5}
          placeholder="Np. utworz plan wyjazdu, wyciagnij dane z biletow, dopisz atrakcje albo uporzadkuj zdjecia..."
        />
      </div>

      <div className="ai-file-row">
        <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()}>
          <FileUp size={15} /> Wybierz pliki
        </button>
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          accept="image/*,.pdf,.txt,.csv,.json"
          onChange={e => chooseFiles(e.target.files)}
        />
        {files.length > 0 && (
          <button type="button" className="btn-secondary" onClick={() => setFiles([])}>
            Wyczysc
          </button>
        )}
      </div>

      {files.length > 0 && (
        <div className="ai-file-list">
          {files.map((file, index) => (
            <span key={`${file.name}-${index}`}>
              {file.name}
              <button type="button" onClick={() => setFiles(prev => prev.filter((_, i) => i !== index))}>x</button>
            </span>
          ))}
        </div>
      )}

      <div className="editor-actions">
        <button type="button" className="btn-primary" onClick={makeDraft} disabled={loading || !hasInput}>
          {loading ? <RefreshCw size={15} className="spin-icon" /> : <Wand2 size={15} />}
          {loading ? 'Analizowanie...' : 'Przygotuj propozycje'}
        </button>
      </div>

      {error && <div className="ai-alert danger">{error}</div>}
      {message && <div className="ai-alert success"><CheckCircle size={15} /> {message}</div>}

      {draft && (
        <div className="ai-draft">
          <div className="ai-draft-summary">
            <strong>Podsumowanie AI</strong>
            <span>{draft.summary || 'Gotowe propozycje zmian.'}</span>
            <small>Pewnosc: {Math.round((Number(draft.confidence) || 0) * 100)}%</small>
          </div>

          {Object.entries(grouped).map(([section, changes]) => (
            <div key={section} className="ai-change-group">
              <h3>{sectionLabels[section] ?? section} ({changes.length})</h3>
              {changes.map(change => (
                <label key={change.id} className="ai-change-item">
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
                    <strong>{change.title || `${change.action} ${change.section}`}</strong>
                    {change.reason && <em>{change.reason}</em>}
                    <small>{formatData(change.data)}</small>
                  </span>
                </label>
              ))}
            </div>
          ))}

          {draft.warnings && draft.warnings.length > 0 && (
            <div className="ai-alert">
              {draft.warnings.join(' ')}
            </div>
          )}

          <div className="editor-actions">
            <button type="button" className="btn-primary" onClick={applyDraft} disabled={applying || selectedCount === 0}>
              {applying ? 'Zapisywanie...' : `Zastosuj zaznaczone (${selectedCount})`}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setDraft(null)} disabled={applying}>
              Odrzuc propozycje
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
