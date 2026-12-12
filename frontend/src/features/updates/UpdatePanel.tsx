import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { instanceApi } from '../../api/instance'
import { updatesApi, type UpdateJob } from '../../api/updates'
import { confirm } from '../../components/ui/confirm'
import { queryKeys } from '../../config/queryKeys'
import { lang, t } from '../../i18n'
import AdminPanel from '../../pages/admin/AdminPanel'
import { fmtDateTimeShort } from '../../pages/admin/adminData'
import { errorText } from '../instance/options'

const steps = (): Record<UpdateJob['step'], string> => ({
  waiting: t('Czekam na kontener aktualizujący…'),
  download: t('Pobieranie nowej wersji…'),
  backup: t('Kopia bazy…'),
  start: t('Uruchamianie nowej wersji…'),
  done: t('Aktualizacja zakończona.'),
  failed: t('Aktualizacja się nie udała.'),
})
const failures = (): Record<string, string> => ({
  download: t('Nie udało się pobrać nowej wersji. Nic się nie zmieniło.'),
  backup: t('Nie udało się zrobić kopii bazy. Nic się nie zmieniło.'),
  rolled_back: t('Nowa wersja nie wystartowała. Przywrócono poprzednią razem z bazą.'),
  broken: t('Nowa wersja nie wystartowała, a poprzedniej nie udało się przywrócić. Sprawdź logi kontenera.'),
  no_container: t('Kontener aktualizujący nie znalazł aplikacji. Sprawdź docs/updates.md.'),
})

/** Version, what is new and the way to install it. */
export default function UpdatePanel() {
  const qc = useQueryClient()
  const { data } = useQuery({
    queryKey: queryKeys.update(), queryFn: updatesApi.state,
    // the server disappears for a moment while it is being replaced
    refetchInterval: q => (q.state.data?.job && !q.state.data.job.finished ? 3000 : false),
  })
  const busy = !!data?.job && !data.job.finished
  const wasBusy = useRef(false)
  useEffect(() => {
    if (wasBusy.current && !busy && data?.job?.step === 'done') window.location.reload()
    wasBusy.current = busy
  }, [busy, data])
  const keep = (next: unknown) => qc.setQueryData(queryKeys.update(), next)
  const check = useMutation({ mutationFn: updatesApi.check, onSuccess: keep })
  const install = useMutation({ mutationFn: updatesApi.install, onSuccess: keep })
  const toggle = useMutation({ mutationFn: (on: boolean) => instanceApi.saveSettings({ updateCheck: on }), onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.update() }) })
  if (!data) return null

  const newest = data.newer[0]
  return (
    <AdminPanel title={t('Aktualizacje')} aside={
      <button type="button" className="btn-secondary" disabled={check.isPending || busy} onClick={() => check.mutate()}>{check.isPending ? t('Sprawdzanie…') : t('Sprawdź teraz')}</button>
    }>
      <div className="adm-form">
        <p className={`adm-notice adm-notice--${newest ? 'warn' : 'ok'}`}>
          {newest ? t('Masz wersję {a}, dostępna jest {b}.', { a: data.version, b: newest.version }) : t('Masz wersję {a}, nowszej nie ma.', { a: data.version })}
          {data.checkedAt && ` ${t('Sprawdzono {date}.', { date: fmtDateTimeShort(data.checkedAt) })}`}
        </p>
        {data.error && <p className="adm-notice adm-notice--bad">{t(data.error)}</p>}
        {data.newer.map(r => (
          <section key={r.version} className="update-notes">
            <h3>{r.version}{r.date && <small>{r.date}</small>}</h3>
            <p>{r.notes[lang].replace(/^[-*] /gm, '• ').replace(/[*`#]/g, '')}</p>
          </section>
        ))}
        {data.job && <p className={`adm-notice adm-notice--${data.job.step === 'failed' ? 'bad' : 'ok'}`} role="status">{data.job.error ? failures()[data.job.error] : steps()[data.job.step]}</p>}
        {install.error && <p className="adm-notice adm-notice--bad" role="alert">{errorText(install.error, t('Nie udało się rozpocząć aktualizacji'))}</p>}
        {newest && (data.canInstall ? (
          <div className="adm-form-actions">
            <button type="button" className="btn-primary" disabled={busy || install.isPending} onClick={async () => {
              if (await confirm(t('Aplikacja zniknie na chwilę. Najpierw powstanie kopia bazy, a gdy nowa wersja nie wystartuje, wróci obecna.'), {
                title: t('Zaktualizować do {v}?', { v: newest.version }), confirmLabel: t('Aktualizuj'), cancelLabel: t('Anuluj'),
              })) install.mutate(newest.version)
            }}>{t('Aktualizuj do {v}', { v: newest.version })}</button>
          </div>
        ) : (
          <div className="update-manual">
            <p>{t('W folderze z plikiem docker-compose.yml uruchom:')}</p>
            <pre>{t('docker compose pull')}{'\n'}{t('docker compose up -d')}</pre>
            <p>{t('Na NAS-ie ze sklepem z aplikacjami użyj jego przycisku aktualizacji. Przycisk w tym miejscu włączysz według docs/updates.md.')}</p>
          </div>
        ))}
        <label className="module-row">
          <input type="checkbox" role="switch" className="switch" checked={data.enabled} disabled={toggle.isPending} onChange={e => toggle.mutate(e.target.checked)} />
          <span>
            <strong>{t('Sprawdzaj raz dziennie')}</strong>
            <small>{t('Serwer pyta o listę wydań aplikacji i pobiera nową wersję na telefon. Nie wysyła żadnych danych.')}</small>
          </span>
        </label>
      </div>
    </AdminPanel>
  )
}
