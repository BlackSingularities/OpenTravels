import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { RecordingReview } from '../../api/changes'
import { recorderApi } from '../../api/recorder'
import { ArrowRight, Loader2, Route, Sparkles, Wand2 } from '../../components/icons/symbols'
import { queryKeys } from '../../config/queryKeys'
import { t, tn } from '../../i18n'
import { fmtEpoch } from '../../pages/recorder/recorderFormat'

const ENTITY_WORDS: Record<string, [string, string, string]> = {
  accommodation: ['nocleg', 'noclegi', 'noclegów'],
  activity: ['aktywność', 'aktywności', 'aktywności'],
  carTrip: ['przejazd autem', 'przejazdy autem', 'przejazdów autem'],
  otherTransport: ['przejazd', 'przejazdy', 'przejazdów'],
  flight: ['lot', 'loty', 'lotów'],
}

function span(r: RecordingReview) {
  if (!r.firstAt) return ''
  const a = fmtEpoch(r.firstAt)
  const b = fmtEpoch(r.lastAt)
  return a.slice(0, 10) === b.slice(0, 10) ? `${a} – ${b.slice(11)}` : `${a} – ${b}`
}

/** A recording in the inbox: what the analysis found, and the way into its review on the map. */
export default function RecordingReviewCard({ rec, onError }: { rec: RecordingReview; onError: (e: unknown) => void }) {
  const qc = useQueryClient()
  const analyze = useMutation({
    mutationFn: () => recorderApi.analyze(rec.id, false),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.changes.list() })
      qc.invalidateQueries({ queryKey: queryKeys.changes.count() })
      qc.invalidateQueries({ queryKey: queryKeys.recorder.all() })
    },
    onError,
  })
  const found = Object.entries(rec.byEntity).filter(([, n]) => n > 0)
    .map(([k, n]) => { const w = ENTITY_WORDS[k]; return w ? `${n} ${tn(n, ...w)}` : `${n} ${k}` })
  if (rec.updates) found.push(`${rec.updates} ${tn(rec.updates, 'uzupełnienie', 'uzupełnienia', 'uzupełnień')}`)
  const href = `/assistant/recordings/${rec.id}`

  return (
    <div className="changes-source changes-rec">
      <div className="changes-source-head">
        <Route size={15} />
        <strong>{rec.name || t('Nagranie GPS')}</strong>
        <small>{span(rec)}</small>
      </div>
      <div className="changes-rec-body">
        {rec.status === 'stopped' ? (
          <p>
            {t('Ślad z {n} punktów czeka na analizę: podział na noclegi, miejsca i przejazdy i dopasowanie do wpisów podróży.', { n: rec.pointCount.toLocaleString() })}
          </p>
        ) : (
          <p>
            <b>{rec.waiting} {tn(rec.waiting, 'propozycja', 'propozycje', 'propozycji')}</b>
            {found.length > 0 && `: ${found.join(', ')}`}
            {rec.distanceKm ? ` · ${rec.distanceKm.toLocaleString()} km` : ''}
            {rec.usedAi && <span className="changes-rec-ai"><Sparkles size={11} /> AI</span>}
          </p>
        )}
        <div className="changes-rec-actions">
          {rec.status === 'stopped' && (
            <button type="button" className="btn-secondary" disabled={analyze.isPending} onClick={() => analyze.mutate()}>
              {analyze.isPending ? <Loader2 size={14} className="spin-icon" /> : <Wand2 size={14} />}{t('Analizuj')}
            </button>
          )}
          <Link to={href} className={rec.status === 'stopped' ? 'btn-quiet' : 'btn-primary'}>
            {rec.status === 'stopped' ? t('Otwórz nagranie') : t('Przejrzyj na mapie')}<ArrowRight size={14} />
          </Link>
        </div>
      </div>
    </div>
  )
}
