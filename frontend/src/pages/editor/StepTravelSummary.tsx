import { useModule } from '../../hooks/useInstance'
import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, RefreshCw, Save, Sparkles } from 'lucide-react'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { queryKeys } from '../../config/queryKeys'
import EntityFieldsForm from '../../components/forms/EntityFieldsForm'
import OperationAlert from '../../components/ui/OperationAlert'
import type { SummaryScope, TravelSummary } from '../../types/summary'
import { EdStep } from '../../features/editor-kit/EditorKit'

interface Props {
  travelId: string
}

const SCOPES: Array<{ id: SummaryScope; label: string; hint: string }> = [
  { id: 'all', label: 'Całość', hint: 'wszystkie sekcje' },
  { id: 'places', label: 'Miejscowości', hint: 'jedno wywołanie na miasto' },
  { id: 'narrative', label: 'Przebieg', hint: 'tytuł, opis, trasa, etapy' },
  { id: 'attractions', label: 'Obiekty', hint: 'odwiedzone atrakcje' },
  { id: 'climate', label: 'Klimat', hint: 'normy i realna pogoda' },
  { id: 'culture', label: 'Kultura', hint: 'zwyczaje, wydarzenia, kontekst' },
  { id: 'practical', label: 'Praktyczne', hint: 'waluta, transport, słowniczek' },
]

/**
 * Editing surface for the "Podsumowanie" tab.
 *
 * Generation returns a draft that is merged into the local form; nothing reaches
 * the database until the user presses save, so a weak generation can't overwrite
 * text written by hand.
 */
export default function StepTravelSummary({ travelId }: Props) {
  const qc = useQueryClient()
  const [form, setForm] = useState<TravelSummary>({})
  const [dirty, setDirty] = useState(false)
  const [scope, setScope] = useState<SummaryScope>('all')
  const [city, setCity] = useState('')
  const [generating, setGenerating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const { data: travel } = useQuery({
    queryKey: queryKeys.travels.detail(travelId),
    queryFn: () => travelsApi.get(travelId),
  })
  const { data: metrics } = useQuery({
    queryKey: queryKeys.travels.summaryMetrics(travelId),
    queryFn: () => travelsApi.summaryMetrics(travelId),
  })

  useEffect(() => {
    if (travel?.summary && !dirty) setForm(travel.summary as TravelSummary)
  }, [travel, dirty])

  const cityOptions = useMemo(() => (metrics?.cities ?? []).map(c => c.city), [metrics])

  const update = (next: Record<string, unknown>) => {
    setForm(next as TravelSummary)
    setDirty(true)
  }

  const hasAi = useModule('ai')

  const generate = async () => {
    setGenerating(true)
    setError(null)
    setMessage(null)
    try {
      const draft = await editorApi.generateSummary(travelId, scope, scope === 'places' ? city || undefined : undefined)
      // Section-scoped generation must not wipe the sections it didn't touch.
      setForm(prev => ({ ...prev, ...draft }))
      setDirty(true)
      setMessage('Wygenerowano propozycję — sprawdź pola i zapisz, jeśli pasują.')
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || 'Nie udało się wygenerować podsumowania.')
    } finally {
      setGenerating(false)
    }
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      await editorApi.updateSummary(travelId, form)
      await qc.invalidateQueries({ queryKey: queryKeys.travels.detail(travelId) })
      setDirty(false)
      setMessage('Podsumowanie zapisane.')
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || 'Nie udało się zapisać podsumowania.')
    } finally {
      setSaving(false)
    }
  }

  const c = metrics?.counts
  return (
    <EdStep className="summary-step" title="Podsumowanie"
      lead={`Rzeczowy opis wyjazdu i każdej miejscowości. Liczby pochodzą z zapisanych noclegów, przejazdów i wydatków.${hasAi ? ' Wygenerowany tekst trafia najpierw do formularza; zapisuje się dopiero przyciskiem.' : ''}`}
      figures={c ? [
        { label: 'Dni', value: metrics?.days || '—' },
        { label: 'Miejscowości', value: c.cities },
        { label: 'Nocy', value: c.nights },
        { label: 'Przejazdy', value: c.flights + c.carTrips + c.otherTransports },
        { label: 'Aktywności', value: c.activities },
        { label: 'Dystans', value: metrics?.distance?.totalKm ? <>{Math.round(metrics.distance.totalKm).toLocaleString('pl-PL')}<small>km</small></> : '—' },
      ] : undefined}
      actions={<>
        {hasAi && <button type="button" className="btn-secondary" onClick={generate} disabled={generating}>
          {generating ? <Loader2 size={15} className="spin-icon" /> : <Sparkles size={15} />}
          {generating ? 'Generowanie...' : 'Wygeneruj'}
        </button>}
        <button type="button" className="btn-primary" onClick={save} disabled={saving || !dirty}>
          {saving ? <RefreshCw size={15} className="spin-icon" /> : <Save size={15} />}
          {saving ? 'Zapisywanie...' : dirty ? 'Zapisz podsumowanie' : 'Zapisane'}
        </button>
      </>}
      toolbar={hasAi &&
        <div className="summary-step-scopes">
          <label htmlFor="summary-scope">Co wygenerować</label>
          <select id="summary-scope" value={scope} onChange={e => setScope(e.target.value as SummaryScope)}>
            {SCOPES.map(entry => (
              <option key={entry.id} value={entry.id}>{entry.label} — {entry.hint}</option>
            ))}
          </select>
          {scope === 'places' && (
            <select value={city} onChange={e => setCity(e.target.value)} aria-label="Miasto">
              <option value="">Wszystkie miasta</option>
              {cityOptions.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          )}
        </div>
      }>

      {generating && (
        <p className="summary-note">
          Generowanie miejscowości to jedno zapytanie na miasto
          {metrics?.counts.cities ? ` (${metrics.counts.cities})` : ''} — może potrwać dłuższą chwilę.
        </p>
      )}
      {error && <OperationAlert tone="danger" message={error} onClose={() => setError(null)} />}
      {message && <OperationAlert tone="success" message={message} onClose={() => setMessage(null)} />}

      <EntityFieldsForm section="summary" value={form as Record<string, unknown>} onChange={update} travelId={travelId} />
    </EdStep>
  )
}
