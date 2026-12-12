import { useModule } from '../../hooks/useInstance'
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { RefreshCw, Save, Sparkles } from '../../components/icons/symbols'
import { askAssistant } from '../../features/assistant/askAssistant'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { queryKeys } from '../../config/queryKeys'
import EntityFieldsForm from '../../components/forms/EntityFieldsForm'
import OperationAlert from '../../components/ui/OperationAlert'
import type { TravelSummary } from '../../types/summary'
import { EdStep } from '../../features/editor-kit/EditorKit'
import { locale, t } from '../../i18n'

interface Props {
  travelId: string
}


/**
 * Editing surface for the "Podsumowanie" tab.
 *
 * The Assistant writes the summary (it waits in the inbox until accepted); here
 * it is corrected by hand and saved with the button.
 */
export default function StepTravelSummary({ travelId }: Props) {
  const qc = useQueryClient()
  const [form, setForm] = useState<TravelSummary>({})
  const [dirty, setDirty] = useState(false)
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

  const update = (next: Record<string, unknown>) => {
    setForm(next as TravelSummary)
    setDirty(true)
  }

  const hasAi = useModule('ai')

  const save = async () => {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      await editorApi.updateSummary(travelId, form)
      await qc.invalidateQueries({ queryKey: queryKeys.travels.detail(travelId) })
      setDirty(false)
      setMessage(t('Podsumowanie zapisane.'))
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || t('Nie udało się zapisać podsumowania.'))
    } finally {
      setSaving(false)
    }
  }

  const c = metrics?.counts
  return (
    <EdStep className="summary-step" title={t('Podsumowanie')}
      lead={t('Rzeczowy opis wyjazdu i każdej miejscowości. Liczby pochodzą z zapisanych noclegów, przejazdów i wydatków.{x}', { x: hasAi ? ` ${t('Asystent pisze podsumowanie z danych podróży; czeka ono w skrzynce, aż je zatwierdzisz.')}` : '' })}
      figures={c ? [
        { label: t('Dni'), value: metrics?.days || '—' },
        { label: t('Miejscowości'), value: c.cities },
        { label: t('Nocy'), value: c.nights },
        { label: t('Przejazdy'), value: c.flights + c.carTrips + c.otherTransports },
        { label: t('Aktywności'), value: c.activities },
        { label: t('Dystans'), value: metrics?.distance?.totalKm ? <>{Math.round(metrics.distance.totalKm).toLocaleString(locale)}<small>km</small></> : '—' },
      ] : undefined}
      actions={<>
        {hasAi && <Link className="btn-secondary" to={askAssistant(travelId, t('Napisz podsumowanie tej podróży'))}>
          <Sparkles size={15} />{t('Napisz z Asystentem')}
        </Link>}
        <button type="button" className="btn-primary" onClick={save} disabled={saving || !dirty}>
          {saving ? <RefreshCw size={15} className="spin-icon" /> : <Save size={15} />}
          {saving ? t('Zapisywanie...') : dirty ? t('Zapisz podsumowanie') : t('Zapisane')}
        </button>
      </>}
      >

      {error && <OperationAlert tone="danger" message={error} onClose={() => setError(null)} />}
      {message && <OperationAlert tone="success" message={message} onClose={() => setMessage(null)} />}

      <EntityFieldsForm section="summary" value={form as Record<string, unknown>} onChange={update} travelId={travelId} />
    </EdStep>
  )
}
