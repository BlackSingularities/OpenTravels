import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { instanceApi, type InstanceSettings } from '../../api/instance'
import { queryKeys } from '../../config/queryKeys'
import ChoiceCards from '../../features/instance/ChoiceCards'
import ModuleSwitches from '../../features/instance/ModuleSwitches'
import { ACCESS, CURRENCY_CHOICES, MODES, TIMEZONES, errorText } from '../../features/instance/options'
import { adoptInstanceCurrency } from '../../config/currency'
import UpdatePanel from '../../features/updates/UpdatePanel'
import { setLang, t, type Lang } from '../../i18n'
import AdminPanel, { AdminEmpty, AdminLoading } from './AdminPanel'
import { fmtBytes, fmtDateTimeShort } from './adminData'

/** What exists in this installation and how it is reached. */
export default function InstanceTab() {
  const { data } = useQuery({ queryKey: queryKeys.instanceSettings(), queryFn: instanceApi.settings })
  return (
    <div className="adm-grid adm-grid--2 adm-grid--top">
      <AdminPanel title={t('Moduły')}>
        <p className="adm-hint">{t('Wyłączony moduł znika z menu, ustawień i telefonu. Jego dane zostają i wrócą po włączeniu.')}</p>
        <ModuleSwitches />
      </AdminPanel>
      {data ? <ServerSettings initial={data} /> : <AdminLoading />}
      <UpdatePanel />
      {data && <BackupPanel settings={data} />}
    </div>
  )
}

function ServerSettings({ initial }: { initial: InstanceSettings }) {
  const qc = useQueryClient()
  const [form, setForm] = useState(initial)
  const set = (patch: Partial<InstanceSettings>) => setForm(f => ({ ...f, ...patch }))
  const save = useMutation({
    mutationFn: () => instanceApi.saveSettings({
      mode: form.mode, access: form.access, baseUrl: form.baseUrl, language: form.language, timezone: form.timezone, currency: form.currency,
    }),
    onSuccess: next => {
      qc.setQueryData(queryKeys.instanceSettings(), next)
      void qc.invalidateQueries({ queryKey: ['instance'] })
      if (next.language !== initial.language) setLang(next.language)
      else adoptInstanceCurrency(next.currency)
    },
  })

  return (
    <AdminPanel title={t('Serwer')}>
      <form className="adm-form" onSubmit={e => { e.preventDefault(); save.mutate() }}>
        <ChoiceCards label={t('Kto korzysta')} value={form.mode} options={MODES} onChange={mode => set({ mode })} />
        <ChoiceCards label={t('Dostęp')} value={form.access} options={ACCESS} onChange={access => set({ access })} />
        <label className="field">
          <span className="field-label">{t('Adres aplikacji')}</span>
          <input type="url" value={form.baseUrl} onChange={e => set({ baseUrl: e.target.value })} />
          <span className="field-hint">{t('Używany w linkach wysyłanych pocztą i na telefonie.')}</span>
        </label>
        <div className="adm-form-grid">
          <label className="field">
            <span className="field-label">{t('Język')}</span>
            <select value={form.language} onChange={e => set({ language: e.target.value as Lang })}>
              <option value="pl">{t('Polski')}</option><option value="en">{t('English')}</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">{t('Strefa czasowa domu')}</span>
            <select value={form.timezone} onChange={e => set({ timezone: e.target.value })}>
              {TIMEZONES.map(z => <option key={z}>{z}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="field-label">{t('Waluta główna')}</span>
            <select value={form.currency} onChange={e => set({ currency: e.target.value })}>
              {CURRENCY_CHOICES.map(c => <option key={c}>{c}</option>)}
            </select>
            {form.currency !== initial.currency && <span className="field-hint">{t('Po zapisaniu wszystkie kwoty zostaną przeliczone na nową walutę po kursach z dni zakupu.')}</span>}
          </label>
        </div>
        {save.isError && <p className="adm-notice adm-notice--bad" role="alert">{errorText(save.error, t('Nie udało się zapisać ustawień.'))}</p>}
        {save.isSuccess && <p className="adm-notice adm-notice--ok" role="status">{t('Ustawienia zapisane.')}</p>}
        <div className="adm-form-actions">
          <button type="submit" className="btn-primary" disabled={save.isPending}>{t('Zapisz ustawienia')}</button>
        </div>
      </form>
    </AdminPanel>
  )
}

export function BackupFields({ settings }: { settings: InstanceSettings }) {
  const qc = useQueryClient()
  const [keep, setKeep] = useState(String(settings.backupKeep))
  const save = useMutation({
    mutationFn: instanceApi.saveSettings,
    onSuccess: next => { qc.setQueryData(queryKeys.instanceSettings(), next) },
  })
  return (
    <>
      <label className="module-row">
        <input type="checkbox" role="switch" className="switch" checked={settings.backupDaily} disabled={save.isPending}
          onChange={e => save.mutate({ backupDaily: e.target.checked })} />
        <span>
          <strong>{t('Codzienna kopia bazy')}</strong>
          <small>{t('Chroni przed błędem, ale nie przed awarią dysku. Kopia leży obok bazy i nie obejmuje zdjęć.')}</small>
        </span>
      </label>
      {settings.backupDaily && (
        <label className="field adm-field-narrow">
          <span className="field-label">{t('Ile kopii trzymać')}</span>
          <input type="number" min={1} max={90} value={keep} onChange={e => setKeep(e.target.value)}
            onBlur={() => { if (Number(keep) !== settings.backupKeep) save.mutate({ backupKeep: Number(keep) }) }} />
        </label>
      )}
      {save.isError && <p className="adm-notice adm-notice--bad" role="alert">{errorText(save.error, t('Nie udało się zapisać ustawień.'))}</p>}
    </>
  )
}

function BackupPanel({ settings }: { settings: InstanceSettings }) {
  const qc = useQueryClient()
  const { data: backups = [] } = useQuery({ queryKey: ['admin', 'backups'], queryFn: instanceApi.backups })
  const create = useMutation({ mutationFn: instanceApi.createBackup, onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'backups'] }) })
  return (
    <AdminPanel title={t('Kopie bazy')} aside={
      <button type="button" className="btn-secondary" disabled={create.isPending} onClick={() => create.mutate()}>
        {create.isPending ? t('Tworzenie kopii…') : t('Zrób kopię teraz')}
      </button>
    }>
      <div className="adm-form">
        <BackupFields settings={settings} />
        {create.isError && <p className="adm-notice adm-notice--bad" role="alert">{t('Nie udało się utworzyć kopii.')}</p>}
        {backups.length === 0 ? <AdminEmpty>{t('Nie ma jeszcze żadnej kopii.')}</AdminEmpty> : (
          <dl className="adm-facts adm-facts--list">
            {backups.slice(0, 10).map(b => (
              <div key={b.name} title={b.name}>
                <dt>{fmtDateTimeShort(b.createdAt)}, {b.kind === 'daily' ? t('codzienna') : t('przed aktualizacją')}</dt>
                <dd className="num">{fmtBytes(b.sizeBytes)}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </AdminPanel>
  )
}
