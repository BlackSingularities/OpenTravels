import { useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { recorderApi } from '../../api/recorder'
import { FileUp, Loader2 } from '../../components/icons/symbols'
import { queryKeys } from '../../config/queryKeys'
import { t } from '../../i18n'
import { recordingSpan, STATUS_LABEL } from '../../pages/recorder/recorderFormat'
import type { Recording } from '../../types/recorder'

/** GPS recordings from the phone (or a GPX/CSV file); each opens its review on the map. */
export default function Recordings({ onError }: { onError: (e: unknown) => void }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const { data: recordings = [] } = useQuery({ queryKey: queryKeys.recorder.list(), queryFn: recorderApi.list })

  // A recording can also be built from a file alone (watch, bike computer, FR24).
  const fromFile = useMutation({
    mutationFn: async (file: File) => {
      const rec = await recorderApi.create({ name: file.name.replace(/\.(gpx|csv)$/i, ''), status: 'stopped' })
      try {
        await recorderApi.importTrack(rec.id, file, { replace: true })
      } catch (e) {
        // an unreadable file leaves no empty recording behind
        await recorderApi.remove(rec.id).catch(() => undefined)
        throw e
      }
      return rec
    },
    onSuccess: rec => {
      qc.invalidateQueries({ queryKey: queryKeys.recorder.all() })
      navigate(`/assistant/recordings/${rec.id}`)
    },
    onError,
  })

  return (
    <div className="as-side-block">
      <div className="as-side-head">
        <h3>{t('Nagrania')}</h3>
        <input ref={fileRef} type="file" accept=".gpx,.csv,application/gpx+xml,text/csv" hidden
          onChange={e => { const f = e.target.files?.[0]; if (f) fromFile.mutate(f); e.target.value = '' }} />
        <button type="button" className="icon-btn" title={t('Nowe nagranie z pliku GPX / CSV')} aria-label={t('Nowe nagranie z pliku GPX / CSV')}
          disabled={fromFile.isPending} onClick={() => fileRef.current?.click()}>
          {fromFile.isPending ? <Loader2 size={16} className="spin-icon" /> : <FileUp size={16} />}
        </button>
      </div>
      {recordings.length === 0 ? (
        <p className="as-muted">{t('Telefon zapisuje trasę w Rejestratorze; tu pojawi się każdy nagrany dzień.')}</p>
      ) : (
        <ul className="as-threads">
          {recordings.map((r: Recording) => (
            <li key={r.id}>
              <Link to={`/assistant/recordings/${r.id}`} className="as-thread">
                <span className="as-thread-title">{r.name || t('Nagranie bez nazwy')}</span>
                <small>
                  <span className={`rec-status rec-status--${r.status}`}>
                    {r.status === 'recording' && <span className="rec-live-dot" aria-hidden="true" />}{STATUS_LABEL[r.status]}
                  </span>
                  {' '}{recordingSpan(r)}
                </small>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
