import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { mailboxApi, type MailboxSettings, type MailMessage } from '../../api/mailbox'
import { confirm } from '../../components/ui/confirm'
import { MAIL_PROVIDERS } from '../../config/mailProviders'
import { queryKeys } from '../../config/queryKeys'
import { t, tn } from '../../i18n'
import { fmtDateTimeShort } from '../../pages/admin/adminData'
import { errorText } from '../instance/options'
import OutlookConnect from './OutlookConnect'

const outcome = (m: MailMessage) => {
  if (m.status === 'reading') return t('Czytanie…')
  if (m.status === 'ignored') return `${t('Pominięta')}: ${t(m.note)}`
  if (m.status === 'failed') return `${t('Błąd')}: ${t(m.note)}`
  return m.items ? `${t('Propozycje')}: ${m.items} ${tn(m.items, 'zmiana', 'zmiany', 'zmian')}` : t('Nic do zmiany')
}

function Form({ start, isNew, onSaved, onCancel }: { start: MailboxSettings; isNew: boolean; onSaved: () => void; onCancel?: () => void }) {
  const [form, setForm] = useState({ ...start, password: '', senders: start.senders.join(', ') })
  const set = (patch: Partial<typeof form>) => setForm(f => ({ ...f, ...patch }))
  const save = useMutation({
    mutationFn: () => mailboxApi.save({ ...form, senders: form.senders.split(/[\s,;]+/).filter(Boolean) }),
    onSuccess: onSaved,
  })
  const provider = MAIL_PROVIDERS.find(p => p.id === form.provider)
  return (
    <form className="adm-form" onSubmit={e => { e.preventDefault(); save.mutate() }}>
      <label className="field"><span className="field-label">{t('Poczta')}</span>
        <select value={form.provider} onChange={e => set({ provider: e.target.value })}>
          {MAIL_PROVIDERS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
      {form.provider === 'other' && (
        <div className="adm-form-grid">
          <label className="field"><span className="field-label">{t('Serwer IMAP')}</span>
            <input required placeholder="imap.example.com" value={form.host} onChange={e => set({ host: e.target.value })} /></label>
          <label className="field"><span className="field-label">{t('Port')}</span>
            <select value={form.port} onChange={e => set({ port: Number(e.target.value) })}><option value={993}>993 (TLS)</option><option value={143}>143 (STARTTLS)</option></select></label>
        </div>
      )}
      <label className="field"><span className="field-label">{t('Login')}</span>
        <input required autoComplete="off" value={form.username} onChange={e => set({ username: e.target.value })} /></label>
      {provider?.hint && <p className="adm-hint">{provider.hint} {provider.help && <a href={provider.help} target="_blank" rel="noopener noreferrer">{t('Otwórz ustawienia konta')}</a>}</p>}
      {form.provider !== 'outlook' && (
        <label className="field"><span className="field-label">{t('Hasło aplikacji')}</span>
          <input type="password" required={isNew} autoComplete="new-password" placeholder={isNew ? '' : t('zapisane, wpisz, aby zmienić')} value={form.password} onChange={e => set({ password: e.target.value })} /></label>
      )}
      <label className="field"><span className="field-label">{t('Adresy, z których przekazujesz maile')}</span>
        <input required value={form.senders} onChange={e => set({ senders: e.target.value })} /></label>
      <div className="adm-form-grid">
        <label className="field"><span className="field-label">{t('Tag w temacie')}</span>
          <input required value={form.tag} onChange={e => set({ tag: e.target.value })} /></label>
        <label className="field"><span className="field-label">{t('Folder')}</span>
          <input required value={form.folder} onChange={e => set({ folder: e.target.value })} /></label>
        <label className="field"><span className="field-label">{t('Ile dni wstecz')}</span>
          <input type="number" required min={1} max={365} value={form.days} onChange={e => set({ days: Number(e.target.value) })} /></label>
        <label className="field"><span className="field-label">{t('Sprawdzaj co')}</span>
          <select value={form.interval} onChange={e => set({ interval: Number(e.target.value) })}>
            {[5, 15, 60].map(n => <option key={n} value={n}>{t('{n} min', { n })}</option>)}
          </select></label>
      </div>
      <label className="module-row">
        <input type="checkbox" role="switch" className="switch" checked={form.enabled} onChange={e => set({ enabled: e.target.checked })} />
        <span><strong>{t('Sprawdzaj pocztę')}</strong></span>
      </label>
      {save.isError && <p className="adm-notice adm-notice--bad" role="alert">{errorText(save.error, t('Nie udało się połączyć z serwerem.'))}</p>}
      <div className="adm-form-actions">
        <button className="btn-primary" disabled={save.isPending}>{save.isPending ? t('Sprawdzanie połączenia…') : t('Zapisz')}</button>
        {onCancel && <button type="button" className="btn-secondary" onClick={onCancel}>{t('Anuluj')}</button>}
      </div>
    </form>
  )
}

/** The signed-in person's mailbox with forwarded bookings. */
export default function MailboxCard() {
  const qc = useQueryClient()
  const [editing, setEditing] = useState(false)
  const { data } = useQuery({ queryKey: queryKeys.mailbox(), queryFn: mailboxApi.get, refetchInterval: q => q.state.data?.checking ? 2000 : 60_000 })
  const refresh = useCallback(() => { setEditing(false); void qc.invalidateQueries({ queryKey: queryKeys.mailbox() }) }, [qc])
  const check = useMutation({ mutationFn: mailboxApi.check, onSuccess: refresh })
  const retry = useMutation({ mutationFn: mailboxApi.retry, onSuccess: refresh })
  const remove = useMutation({ mutationFn: mailboxApi.remove, onSuccess: refresh })

  const checking = data?.checking
  useEffect(() => { if (checking === false) void qc.invalidateQueries({ queryKey: queryKeys.changes.count() }) }, [checking, qc])
  if (!data) return null
  const box = data.mailbox
  const empty: MailboxSettings = {
    provider: 'gmail', host: '', port: 993, username: data.email, folder: 'INBOX', tag: data.defaultTag, days: 30, interval: 5, senders: [data.email], enabled: true,
  }

  return (
    <section className="account-card">
      <h2>{t('Rezerwacje z poczty')}</h2>
      <p>{t('Przekaż do siebie mail z rezerwacją i dopisz w temacie {tag}. Aplikacja odczyta go i zaproponuje zmiany. W skrzynce niczego nie zmienia ani nie kasuje.', { tag: box?.tag ?? data.defaultTag })}</p>
      {!box || editing ? (
        <Form start={box ?? empty} isNew={!box} onSaved={refresh} onCancel={box ? () => setEditing(false) : undefined} />
      ) : (
        <>
          {!box.connected ? <OutlookConnect clientId={box.clientId} onConnected={refresh} /> : (
            <p className={`adm-notice adm-notice--${data.error ? 'bad' : 'ok'}`} role="status">
              {data.error ? t(data.error) : [box.username, data.checking ? t('Czytanie…') : data.checkedAt ? t('sprawdzono {date}', { date: fmtDateTimeShort(data.checkedAt) }) : t('jeszcze nie sprawdzono')].join(', ')}
            </p>
          )}
          <div className="adm-form-actions">
            {box.connected && <button type="button" className="btn-primary" disabled={check.isPending || data.checking} onClick={() => check.mutate()}>{t('Sprawdź teraz')}</button>}
            <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>{t('Ustawienia')}</button>
            <button type="button" className="btn-quiet" onClick={async () => {
              if (await confirm(t('Dane logowania zostaną usunięte z aplikacji. Podróże i propozycje zostają.'), { title: t('Odłączyć skrzynkę?'), confirmLabel: t('Odłącz'), cancelLabel: t('Anuluj') })) remove.mutate()
            }}>{t('Odłącz')}</button>
          </div>
        </>
      )}
      {data.messages.length > 0 && (
        <ul className="device-list mail-history">
          {data.messages.map(m => (
            <li key={m.id}>
              <span>
                <strong>{m.subject}</strong>
                <small>{fmtDateTimeShort(m.receivedAt)}, {outcome(m)}</small>
              </span>
              {m.status === 'failed' && <button type="button" className="btn-quiet" disabled={retry.isPending || data.checking} onClick={() => retry.mutate(m.id)}>{t('Ponów')}</button>}
              {m.items > 0 && <Link className="btn-quiet" to="/assistant?panel=inbox">{t('Przejrzyj')}</Link>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
