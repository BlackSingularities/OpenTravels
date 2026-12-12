import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle, XCircle, Send } from '../../components/icons/symbols'
import { adminApi } from '../../api/auth'
import { instanceApi } from '../../api/instance'
import { MAIL_PROVIDERS } from '../../config/mailProviders'
import { queryKeys } from '../../config/queryKeys'
import { t } from '../../i18n'
import AdminPanel, { AdminLoading } from './AdminPanel'
import { useAdminSystem } from './adminData'
import AiProvidersSettings from './AiProvidersSettings'

function StateTag({ on, onText, offText }: { on: boolean; onText: string; offText: string }) {
  return <span className={`adm-status adm-status--${on ? 'green' : 'red'}`}>{on ? onText : offText}</span>
}

export default function IntegrationsTab() {
  const { data: system } = useAdminSystem()
  const { data: modules = [] } = useQuery({ queryKey: queryKeys.modules(), queryFn: instanceApi.modules })
  const on = (id: string) => modules.some(m => m.id === id && m.enabled)
  return (
    <div className="adm-grid adm-grid--2 adm-grid--top">
      {on('mail') && <SmtpSettings configured={system?.integrations.smtp} />}
      {on('ai') && <AiProvidersSettings />}
    </div>
  )
}

export function SmtpSettings({ configured }: { configured?: boolean }) {
  const qc = useQueryClient()
  const [testResult, setTestResult] = useState<{ success: boolean; to?: string; error?: string } | null>(null)
  const { data: smtp, isLoading } = useQuery({ queryKey: ['admin', 'smtp'], queryFn: adminApi.getSmtp })
  const [form, setForm] = useState({ smtp_host: '', smtp_port: '587', smtp_user: '', smtp_password: '', smtp_from: '', smtp_admin_email: '' })
  const [loaded, setLoaded] = useState(false)

  if (smtp && !loaded) {
    setLoaded(true)
    setForm({
      smtp_host: smtp.smtp_host || '', smtp_port: String(smtp.smtp_port || '587'), smtp_user: smtp.smtp_user || '',
      smtp_password: smtp.smtp_password === '***' ? '' : (smtp.smtp_password || ''),
      smtp_from: smtp.smtp_from || '', smtp_admin_email: smtp.smtp_admin_email || '',
    })
  }

  const save = useMutation({
    mutationFn: () => adminApi.saveSmtp({ ...form, smtp_port: parseInt(form.smtp_port) }),
    onSuccess: () => qc.invalidateQueries(),
  })
  const test = useMutation({
    mutationFn: adminApi.testSmtp,
    onSuccess: d => setTestResult(d),
    onError: (e: any) => setTestResult({ success: false, error: e?.response?.data?.detail || e.message }),
  })

  const fields: [keyof typeof form, string, string, string][] = [
    ['smtp_host', 'Serwer SMTP', 'text', 'smtp.gmail.com'],
    ['smtp_port', t('Port'), 'number', '587'],
    ['smtp_user', t('Login'), 'text', 'twoj@email.com'],
    ['smtp_password', t('Hasło aplikacji'), 'password', smtp?.smtp_password === '***' ? t('zapisane, wpisz, by zmienić') : '••••••••'],
    ['smtp_from', t('Adres nadawcy'), 'email', 'travels@domena.pl'],
    ['smtp_admin_email', t('Powiadomienia dla admina'), 'email', 'admin@domena.pl'],
  ]

  return (
    <AdminPanel
      title={t('Poczta (SMTP)')}
      aside={configured !== undefined && <StateTag on={configured} onText="skonfigurowana" offText="nieskonfigurowana" />}
    >
      {isLoading ? <AdminLoading /> : (
        <form className="adm-form" onSubmit={e => { e.preventDefault(); save.mutate() }}>
          <p className="adm-hint">{t('Wysyła linki aktywacyjne, linki do zmiany hasła i powiadomienia o nowych kontach.')}</p>
          <label className="field">
            <span className="field-label">{t('Poczta')}</span>
            <select value={MAIL_PROVIDERS.find(p => p.smtp && p.smtp === form.smtp_host)?.id ?? 'other'} onChange={e => {
              const p = MAIL_PROVIDERS.find(x => x.id === e.target.value)
              setForm(f => ({ ...f, smtp_host: p?.smtp ?? '', smtp_port: String(p?.smtpPort ?? 587) }))
            }}>
              {MAIL_PROVIDERS.filter(p => p.smtp || p.id === 'other').map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <div className="adm-form-grid">
            {fields.map(([key, label, type, placeholder]) => (
              <label key={key} className="field">
                <span className="field-label">{label}</span>
                <input type={type} value={form[key]} placeholder={placeholder}
                  autoComplete={type === 'password' ? 'new-password' : 'off'}
                  onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} />
              </label>
            ))}
          </div>
          {testResult && (
            <p className={`adm-notice adm-notice--${testResult.success ? 'ok' : 'bad'}`} role="status">
              {testResult.success ? <><CheckCircle size={14} /> {t('Testowy email wysłany na')} {testResult.to}.</> : <><XCircle size={14} /> {testResult.error || t('Wysyłka nie powiodła się.')}</>}
            </p>
          )}
          {save.isSuccess && !save.isPending && <p className="adm-notice adm-notice--ok" role="status"><CheckCircle size={14} /> {t('Ustawienia poczty zapisane.')}</p>}
          <div className="adm-form-actions">
            <button type="submit" className="btn-primary" disabled={save.isPending}>{save.isPending ? t('Zapisywanie…') : t('Zapisz ustawienia')}</button>
            <button type="button" className="btn-secondary" disabled={test.isPending} onClick={() => { setTestResult(null); test.mutate() }}>
              <Send size={14} /> {test.isPending ? t('Wysyłanie…') : t('Wyślij testowy email')}
            </button>
          </div>
        </form>
      )}
    </AdminPanel>
  )
}
