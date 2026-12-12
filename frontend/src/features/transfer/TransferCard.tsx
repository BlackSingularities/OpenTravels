import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { transferApi, type ImportJob, type ImportPreview } from '../../api/transfer'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { t, tn } from '../../i18n'
import { Meter } from '../../pages/admin/AdminPanel'
import { fmtDateTimeShort, fmtNum } from '../../pages/admin/adminData'
import type { TravelSummary } from '../../types'
import { formatDateRange } from '../../utils/formatters'
import { errorText } from '../instance/options'

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

function Export() {
  const [travel, setTravel] = useState('')
  const [photos, setPhotos] = useState(true)
  const [error, setError] = useState('')
  const { data: travels = [] } = useQuery<TravelSummary[]>({ queryKey: queryKeys.travels.all(), queryFn: () => travelsApi.list() })

  const download = async () => {
    setError('')
    try { window.location.assign(await transferApi.exportUrl(travel || null, photos)) }
    catch (e) { setError(errorText(e, t('Nie udało się przygotować pliku'))) }
  }
  return (
    <form className="adm-form" onSubmit={e => { e.preventDefault(); void download() }}>
      <label className="field"><span className="field-label">{t('Co wyeksportować')}</span>
        <select value={travel} onChange={e => setTravel(e.target.value)}>
          <option value="">{t('Wszystkie podróże')}</option>
          {travels.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select></label>
      <label className="transfer-check"><input type="checkbox" checked={photos} onChange={e => setPhotos(e.target.checked)} /> {t('Ze zdjęciami z galerii')}</label>
      <p className="adm-hint">{t('Jeden plik ZIP z podróżami, planami, biletami i śladami GPX. Nie ma w nim haseł, kluczy ani ustawień, a także dokumentów z modułu Dokumenty i zdjęć z folderów oraz Immich.')}</p>
      {error && <p className="adm-notice adm-notice--bad" role="alert">{error}</p>}
      <div className="adm-form-actions"><button className="btn-primary">{t('Pobierz plik')}</button></div>
    </form>
  )
}

function Import() {
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [upload, setUpload] = useState<number | null>(null)
  const [found, setFound] = useState<{ id: string; data: ImportPreview } | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [plans, setPlans] = useState(true)
  const [job, setJob] = useState<ImportJob | null>(null)
  const [error, setError] = useState('')

  const read = async (file: File) => {
    setError(''); setJob(null); setFound(null); setUpload(0)
    try {
      const id = await transferApi.upload(file, setUpload)
      try {
        const data = await transferApi.preview(id)
        setFound({ id, data })
        setPicked(new Set(data.travels.filter(x => !x.exists).map(x => x.id)))
      } catch (e) { void transferApi.cancel(id).catch(() => {}); throw e }
    } catch (e) { setError(errorText(e, t('Nie udało się wczytać pliku'))) }
    finally { setUpload(null); if (input.current) input.current.value = '' }
  }
  const run = async () => {
    if (!found) return
    setError('')
    try {
      let state = await transferApi.start(found.id, [...picked], plans && found.data.plans > 0)
      for (setJob(state); state.running; setJob(state)) { await wait(700); state = await transferApi.progress(found.id) }
      if (state.error) setError(t(state.error))
      setFound(null)
      void qc.invalidateQueries()
    } catch (e) { setError(errorText(e, t('Nie udało się dokończyć importu'))) }
  }
  const toggle = (id: string) => setPicked(s => {
    const next = new Set(s)
    if (!next.delete(id)) next.add(id)
    return next
  })

  if (job?.running) return (
    <div className="transfer-progress"><span>{t('Importowanie…')}</span><Meter value={job.done} max={job.total} tone="var(--copper)" label={t('Postęp importu')} /></div>
  )
  if (upload !== null) return (
    <div className="transfer-progress"><span>{t('Wysyłanie pliku…')}</span><Meter value={upload} max={1} tone="var(--copper)" label={t('Postęp wysyłania')} /></div>
  )
  return (
    <div className="adm-form">
      {found ? (
        <>
          <p className="adm-hint">{found.data.exportedAt && `${t('Plik z {date}', { date: fmtDateTimeShort(found.data.exportedAt) })}. `}{t('Zaznacz, co dodać. Nic, co już masz, nie zostanie zmienione.')}</p>
          <ul className="transfer-list">
            {found.data.travels.map(x => (
              <li key={x.id}>
                <label>
                  <input type="checkbox" checked={picked.has(x.id)} onChange={() => toggle(x.id)} />
                  <span>
                    <strong>{x.name}</strong>
                    <small>{[
                      formatDateRange(x.startDate, x.endDate || x.startDate),
                      x.transport && `${x.transport} ${tn(x.transport, 'przejazd', 'przejazdy', 'przejazdów')}`,
                      x.stays && `${x.stays} ${tn(x.stays, 'nocleg', 'noclegi', 'noclegów')}`,
                      x.photos && `${fmtNum(x.photos)} ${tn(x.photos, 'zdjęcie', 'zdjęcia', 'zdjęć')}`,
                    ].filter(Boolean).join(', ')}</small>
                  </span>
                  {x.exists && <em>{t('już jest, doda się kopia')}</em>}
                </label>
              </li>
            ))}
          </ul>
          {found.data.plans > 0 && (
            <label className="transfer-check"><input type="checkbox" checked={plans} onChange={e => setPlans(e.target.checked)} /> {t('Propozycje z generatora planów ({n})', { n: found.data.plans })}</label>
          )}
        </>
      ) : <p className="adm-hint">{t('Wybierz plik ZIP pobrany wcześniej z OpenTravels. Przed dodaniem zobaczysz, co w nim jest.')}</p>}
      {job?.result && !found && (
        <p className="adm-notice adm-notice--ok" role="status">
          {t('Dodano: {travels}, zdjęć: {photos}.', { travels: `${job.result.travels} ${tn(job.result.travels, 'podróż', 'podróże', 'podróży')}`, photos: fmtNum(job.result.photos) })}
          {job.result.skippedFiles > 0 && ` ${t('Pominięte pliki: {n}.', { n: job.result.skippedFiles })}`}
        </p>
      )}
      {error && <p className="adm-notice adm-notice--bad" role="alert">{error}</p>}
      <input ref={input} type="file" accept=".zip,application/zip" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void read(f) }} />
      <div className="adm-form-actions">
        {found && <button type="button" className="btn-primary" disabled={!picked.size && !(plans && found.data.plans > 0)} onClick={() => void run()}>{t('Dodaj zaznaczone')}</button>}
        {found
          ? <button type="button" className="btn-secondary" onClick={() => { void transferApi.cancel(found.id).catch(() => {}); setFound(null) }}>{t('Anuluj')}</button>
          : <button type="button" className="btn-secondary" onClick={() => input.current?.click()}>{t('Wybierz plik')}</button>}
      </div>
    </div>
  )
}

/** Moving trips to another installation and back. */
export default function TransferCard() {
  return (
    <section className="account-card">
      <h2>{t('Eksport i import')}</h2>
      <Export />
      <h3>{t('Import z pliku')}</h3>
      <Import />
    </section>
  )
}
