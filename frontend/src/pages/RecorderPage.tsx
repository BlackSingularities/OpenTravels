import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileUp, Loader2, MapPinned, Mic, Radio, Smartphone } from '../components/icons/symbols'
import { recorderApi } from '../api/recorder'
import { travelsApi } from '../api'
import { queryKeys } from '../config/queryKeys'
import EmptyState from '../components/ui/EmptyState'
import OperationAlert from '../components/ui/OperationAlert'
import type { Recording } from '../types/recorder'
import { recordingSpan, STATUS_LABEL } from './recorder/recorderFormat'
import { locale, t } from '../i18n'

export default function RecorderPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const { data: recordings = [], isLoading } = useQuery({ queryKey: queryKeys.recorder.list(), queryFn: recorderApi.list })
  const { data: travels = [] } = useQuery({ queryKey: queryKeys.travels.all(), queryFn: () => travelsApi.list() })
  const travelName = (id?: string | null) =>
    (travels as Array<{ id: string; name: string }>).find(entry => entry.id === id)?.name

  // A recording can also be built from a file alone (watch, bike computer, FR24).
  const fromFile = useMutation({
    mutationFn: async (file: File) => {
      const rec = await recorderApi.create({ name: file.name.replace(/\.(gpx|csv)$/i, ''), status: 'stopped' })
      await recorderApi.importTrack(rec.id, file, { replace: true })
      return rec
    },
    onSuccess: rec => {
      qc.invalidateQueries({ queryKey: queryKeys.recorder.all() })
      navigate(`/recorder/${rec.id}`)
    },
    onError: (e: unknown) => setError(errorText(e)),
  })

  return (
    <div className="page-container recorder-page">
      <header className="rec-intro">
        <div>
          <h1>{t('Rejestrator trasy')}</h1>
          <p>
            {t('Aplikacja na telefonie zapisuje pozycję przez cały dzień, a do tego zdjęcia i notatki głosowe. Tutaj ślad dzieli się na noclegi, przejazdy i miejsca, łączy z tym, co już jest w podróży, i czeka na Twoją akceptację. Nic nie trafia do podróży bez zatwierdzenia.')}
          </p>
        </div>
        <div className="rec-intro-actions">
          <input ref={fileRef} type="file" accept=".gpx,.csv,application/gpx+xml,text/csv" hidden
            onChange={e => { const f = e.target.files?.[0]; if (f) fromFile.mutate(f); e.target.value = '' }} />
          <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()} disabled={fromFile.isPending}>
            {fromFile.isPending ? <Loader2 size={15} className="spin-icon" /> : <FileUp size={15} />} {t('Nowa z pliku GPX / CSV')}
          </button>
        </div>
      </header>

      {error && <OperationAlert tone="danger" message={error} onClose={() => setError(null)} />}

      <div className="rec-howto">
        <div><Smartphone size={18} /><span><b>{t('Telefon')}</b> {t('Więcej → Rejestrator. Aplikacja sama zaproponuje włączenie, gdy trwa podróż albo jesteś daleko od domu.')}</span></div>
        <div><Mic size={18} /><span><b>{t('Notatki głosowe')}</b> {t('„Bilet do muzeum 12 euro” zamienia się w cenę aktywności, nie w wpis w dzienniku.')}</span></div>
        <div><MapPinned size={18} /><span><b>{t('Lepszy ślad')}</b> {t('Dowolny odcinek możesz zastąpić plikiem GPX albo CSV z FlightRadar24.')}</span></div>
      </div>

      {isLoading ? (
        <div className="rec-loading"><Loader2 className="spin-icon" /> {t('Wczytywanie nagrań…')}</div>
      ) : recordings.length === 0 ? (
        <EmptyState icon={Radio} title={t('Brak nagrań')} description={t('Włącz rejestrator w aplikacji na Androida albo wgraj ślad z pliku.')} />
      ) : (
        <div className="rec-list">
          {recordings.map((r: Recording) => (
            <Link key={r.id} to={`/recorder/${r.id}`} className="rec-card">
              <div className="rec-card-head">
                <span className={`rec-status rec-status--${r.status}`}>
                  {r.status === 'recording' && <span className="rec-live-dot" aria-hidden="true" />}
                  {STATUS_LABEL[r.status]}
                </span>
                <span className="rec-card-span">{recordingSpan(r)}</span>
              </div>
              <h3>{r.name || travelName(r.travelId) || t('Rejestracja bez nazwy')}</h3>
              <div className="rec-card-meta">
                <span>{r.travelId ? (travelName(r.travelId) ?? t('Podróż')) : t('Bez przypisanej podróży')}</span>
              </div>
              <dl className="rec-card-figs">
                <div><dt>{t('Punkty')}</dt><dd>{r.stats.pointCount.toLocaleString(locale)}</dd></div>
                <div><dt>{t('Notatki')}</dt><dd>{r.noteCount ?? 0}</dd></div>
                <div><dt>{t('Zdjęcia')}</dt><dd>{r.photoIds?.length ?? 0}</dd></div>
                <div><dt>{t('Propozycje')}</dt><dd>{r.draftSummary ? r.draftSummary.proposed + r.draftSummary.extras : '—'}</dd></div>
              </dl>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

export function errorText(e: unknown): string {
  const err = e as { response?: { data?: { detail?: string } }; message?: string }
  return err?.response?.data?.detail || err?.message || t('Coś poszło nie tak')
}
