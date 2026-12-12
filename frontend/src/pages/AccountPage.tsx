import { useState } from 'react'
import { authApi } from '../api/auth'
import { errorText } from '../features/instance/options'
import AboutCard from '../features/about/AboutCard'
import PhonesCard from '../features/devices/PhonesCard'
import ImmichCard from '../features/immich/ImmichCard'
import MailboxCard from '../features/mailbox/MailboxCard'
import ReminderSettingsCard from '../features/reminders/ReminderSettingsCard'
import TransferCard from '../features/transfer/TransferCard'
import { useInstance, useModule } from '../hooks/useInstance'
import { t } from '../i18n'
import { useAuthStore } from '../stores/authStore'

export default function AccountPage() {
  const { setToken, username, isAdmin } = useAuthStore()
  const phones = useModule('mobile')
  const inbox = useModule('inbox')
  const library = useModule('library')
  const reminders = useModule('reminders')
  const minimum = useInstance().data?.minPassword ?? 6
  const [form, setForm] = useState({ current: '', next: '', repeat: '' })
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (form.next !== form.repeat) return setResult({ ok: false, text: t('Hasła nie są takie same.') })
    setBusy(true)
    try {
      const data = await authApi.changePassword(form.current, form.next)
      setToken(data.access_token)
      setForm({ current: '', next: '', repeat: '' })
      setResult({ ok: true, text: t('Hasło zmienione. Pozostałe urządzenia zostały wylogowane.') })
    } catch (err) {
      setResult({ ok: false, text: errorText(err, t('Nie udało się zmienić hasła.')) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="account-page">
      <section className="account-card">
        <h2>{t('Zmiana hasła')}</h2>
        <p>{t('Konto: {name}. Po zmianie hasła wszystkie inne urządzenia zostaną wylogowane.', { name: username ?? '' })}</p>
        <form className="adm-form" onSubmit={submit}>
          <label className="field"><span className="field-label">{t('Obecne hasło')}</span>
            <input type="password" required autoComplete="current-password" value={form.current} onChange={e => setForm(f => ({ ...f, current: e.target.value }))} /></label>
          <label className="field"><span className="field-label">{t('Nowe hasło (min. {n} znaków)', { n: minimum })}</span>
            <input type="password" required minLength={minimum} autoComplete="new-password" value={form.next} onChange={e => setForm(f => ({ ...f, next: e.target.value }))} /></label>
          <label className="field"><span className="field-label">{t('Powtórz nowe hasło')}</span>
            <input type="password" required autoComplete="new-password" value={form.repeat} onChange={e => setForm(f => ({ ...f, repeat: e.target.value }))} /></label>
          {result && <p className={`adm-notice adm-notice--${result.ok ? 'ok' : 'bad'}`} role="status">{result.text}</p>}
          <button className="btn-primary" disabled={busy}>{busy ? t('Zapisywanie…') : t('Zmień hasło')}</button>
        </form>
      </section>
      {reminders && <ReminderSettingsCard />}
      {phones && <PhonesCard />}
      {inbox && <MailboxCard />}
      {library && !isAdmin && <ImmichCard />}
      <TransferCard />
      <AboutCard />
    </div>
  )
}
