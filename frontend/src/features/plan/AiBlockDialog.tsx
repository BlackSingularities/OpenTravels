import { useState } from 'react'
import { Sparkles, CalendarDays, Map as MapIcon } from '../../components/icons/symbols'
import AppModal from '../../components/ui/AppModal'
import { editorApi } from '../../api/editor'
import type { PlanBlock } from '../../types'
import { t } from '../../i18n'

export type AiKind = 'days' | 'map'

const COPY: Record<AiKind, { title: string; lead: string; placeholder: string; cta: string }> = {
  days: {
    title: t('Rozpiska dni z tekstu'),
    lead: t('Wklej luźne notatki, maila z biura podróży albo terminarz. Powstanie rozpiska ułożona po dniach — bez dopisywanych atrakcji.'),
    placeholder: t('12.05 przylot do Wiednia 14:30, wieczorem Prater\n13.05 Schönbrunn rano, po południu pociąg do Salzburga…'),
    cta: t('Utwórz rozpiskę'),
  },
  map: {
    title: t('Mapka wyjazdu z opisu'),
    lead: t('Opisz trasę: skąd, dokąd, czym i za ile. Miejsca trafią na mapę, a przejazdy dostaną możliwości dojazdu z cenami za osobę albo za wszystkich. Brakujące ceny zostaną oszacowane i oznaczone jako szacunek.'),
    placeholder: t('Kraków → Wiedeń pociągiem (RegioJet ok. 120 zł/os.) albo Flixbus 89 zł. W Wiedniu 2 noce, potem Hallstatt autem z wypożyczalni (300 € za auto)…'),
    cta: t('Utwórz mapkę'),
  },
}

export default function AiBlockDialog({ kind, travelId, blocks, onClose, onResult }: {
  kind: AiKind; travelId: string; blocks: PlanBlock[]; onClose: () => void; onResult: (b: PlanBlock) => void
}) {
  const [text, setText] = useState('')
  const [useDoc, setUseDoc] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const c = COPY[kind]
  const docHasText = blocks.some(b => b.type !== 'divider' && b.type !== 'map')
  const run = async () => {
    setBusy(true); setError('')
    try {
      const block = await editorApi.generatePlanBlock(travelId, kind, text, useDoc ? blocks : undefined)
      onResult(block)
    } catch (e: unknown) {
      const detail = (e as { response?: { data?: { detail?: string }; status?: number } })?.response
      setError(detail?.data?.detail || (detail?.status === 402 || detail?.status === 403 ? t('Limit AI na ten miesiąc jest wykorzystany albo konto nie ma dostępu do AI.') : t('Nie udało się wygenerować. Sprawdź połączenie i spróbuj ponownie.')))
    } finally { setBusy(false) }
  }
  return <AppModal onClose={busy ? () => {} : onClose} title={c.title} subtitle={c.lead} icon={kind === 'days' ? <CalendarDays size={18} /> : <MapIcon size={18} />} maxWidth={640}
    actions={<>
      <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>{t('Anuluj')}</button>
      <button type="button" className="btn-primary" onClick={run} disabled={busy || (!text.trim() && !(useDoc && docHasText))}><Sparkles size={15} />{busy ? t('Generuję… to potrwa kilkanaście sekund') : c.cta}</button>
    </>}>
    <div className="field plan-ai-field">
      <label htmlFor="plan-ai-text">{t('Tekst')}</label>
      <textarea id="plan-ai-text" rows={9} value={text} onChange={e => setText(e.target.value)} placeholder={c.placeholder} autoFocus disabled={busy} />
    </div>
    <label className="plan-ai-check"><input type="checkbox" checked={useDoc} onChange={e => setUseDoc(e.target.checked)} disabled={busy || !docHasText} />
      {t('Uwzględnij to, co już jest w dokumencie')}{!docHasText && ` ${t('(dokument jest pusty)')}`}</label>
    {error && <p className="plan-inline-error" role="alert">{error}</p>}
    <p className="plan-ai-foot">{t('Wynik pojawi się jako nowa karta — możesz go poprawić ręcznie, zanim zapiszesz plan.')}</p>
  </AppModal>
}
