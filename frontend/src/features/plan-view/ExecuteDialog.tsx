import { useEffect, useState } from 'react'
import { Check, LoaderCircle } from '../../components/icons/symbols'
import AppModal from '../../components/ui/AppModal'
import EntityFieldsForm from '../../components/forms/EntityFieldsForm'
import { planViewApi } from '../../api/planView'
import type { PlanViewDoc, PvItem } from './types'
import { t } from '../../i18n'

/** "Zmień i zapisz": the record a plan item would become, editable before it lands in the trip's data. */
export default function ExecuteDialog({ travelId, item, onClose, onDone }: {
  travelId: string; item: PvItem; onClose: () => void; onDone: (view: PlanViewDoc) => void
}) {
  const [draft, setDraft] = useState<{ kind: 'otherTransport' | 'activity' | null; record: Record<string, unknown> } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    planViewApi.draft(travelId, item.id).then(setDraft).catch(() => setError(t('Nie udało się przygotować zapisu. Spróbuj ponownie.')))
  }, [travelId, item.id])

  const save = async () => {
    if (!draft) return
    setBusy(true); setError('')
    try {
      const res = await planViewApi.execute(travelId, item.id, draft.kind ? draft.record : undefined)
      onDone(res.view)
    } catch {
      setError(t('Zapis się nie udał — sprawdź daty i kwoty i spróbuj jeszcze raz.'))
      setBusy(false)
    }
  }

  const section = draft?.kind === 'otherTransport' ? 'otherTransport' : 'timeline'
  return <AppModal onClose={onClose} title={item.title} subtitle={draft?.kind === 'otherTransport' ? t('Przejazd trafi do transportu podróży') : draft?.kind === 'activity' ? t('Aktywność trafi do aktywności i zakupów') : t('Punkt zostanie oznaczony jako wykonany')}
    maxWidth={760} actions={<>
      <button type="button" className="btn-secondary" onClick={onClose}>{t('Anuluj')}</button>
      <button type="button" className="btn-primary" disabled={!draft || busy} onClick={save}>
        {busy ? <LoaderCircle size={15} className="tpv-spin" /> : <Check size={15} />}{t('Zapisz w podróży')}
      </button>
    </>}>
    {error && <p role="alert" className="tpv-error">{error}</p>}
    {!draft && !error && <p className="tpv-muted" aria-busy="true">{t('Przygotowuję zapis…')}</p>}
    {draft && draft.kind && <EntityFieldsForm section={section} value={draft.record} travelId={travelId}
      onChange={record => setDraft({ ...draft, record })} />}
    {draft && !draft.kind && <p className="tpv-muted">{t('Ten punkt już jest w danych podróży (lot, nocleg albo zapisany przejazd) — zostanie tylko odhaczony.')}</p>}
  </AppModal>
}
