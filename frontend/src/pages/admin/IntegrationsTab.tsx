import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle, XCircle, Send, RefreshCw, Search } from 'lucide-react'
import { adminApi } from '../../api/auth'
import AdminPanel, { AdminLoading } from './AdminPanel'
import { useAdminSystem } from './adminData'

function StateTag({ on, onText, offText }: { on: boolean; onText: string; offText: string }) {
  return <span className={`adm-status adm-status--${on ? 'green' : 'red'}`}>{on ? onText : offText}</span>
}

export default function IntegrationsTab() {
  const { data: system } = useAdminSystem()
  return (
    <div className="adm-grid adm-grid--2 adm-grid--top">
      <SmtpSettings configured={system?.integrations.smtp} />
      <AiSettings configured={system?.integrations.openrouter} />
    </div>
  )
}

function SmtpSettings({ configured }: { configured?: boolean }) {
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
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  })
  const test = useMutation({
    mutationFn: adminApi.testSmtp,
    onSuccess: d => setTestResult(d),
    onError: (e: any) => setTestResult({ success: false, error: e?.response?.data?.detail || e.message }),
  })

  const fields: [keyof typeof form, string, string, string][] = [
    ['smtp_host', 'Serwer SMTP', 'text', 'smtp.gmail.com'],
    ['smtp_port', 'Port', 'number', '587'],
    ['smtp_user', 'Login', 'text', 'twoj@email.com'],
    ['smtp_password', 'Hasło aplikacji', 'password', smtp?.smtp_password === '***' ? 'zapisane, wpisz, by zmienić' : '••••••••'],
    ['smtp_from', 'Adres nadawcy', 'email', 'travels@domena.pl'],
    ['smtp_admin_email', 'Powiadomienia dla admina', 'email', 'admin@domena.pl'],
  ]

  return (
    <AdminPanel
      title="Poczta (SMTP)"
      aside={configured !== undefined && <StateTag on={configured} onText="skonfigurowana" offText="nieskonfigurowana" />}
    >
      {isLoading ? <AdminLoading /> : (
        <form className="adm-form" onSubmit={e => { e.preventDefault(); save.mutate() }}>
          <p className="adm-hint">Wysyła linki aktywacyjne, linki do zmiany hasła i powiadomienia o nowych kontach.</p>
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
              {testResult.success ? <><CheckCircle size={14} /> Testowy email wysłany na {testResult.to}.</> : <><XCircle size={14} /> {testResult.error || 'Wysyłka nie powiodła się.'}</>}
            </p>
          )}
          {save.isSuccess && !save.isPending && <p className="adm-notice adm-notice--ok" role="status"><CheckCircle size={14} /> Ustawienia poczty zapisane.</p>}
          <div className="adm-form-actions">
            <button type="submit" className="btn-primary" disabled={save.isPending}>{save.isPending ? 'Zapisywanie…' : 'Zapisz ustawienia'}</button>
            <button type="button" className="btn-secondary" disabled={test.isPending} onClick={() => { setTestResult(null); test.mutate() }}>
              <Send size={14} /> {test.isPending ? 'Wysyłanie…' : 'Wyślij testowy email'}
            </button>
          </div>
        </form>
      )}
    </AdminPanel>
  )
}

function AiSettings({ configured }: { configured?: boolean }) {
  const qc = useQueryClient()
  const [modelQuery, setModelQuery] = useState('')
  const [form, setForm] = useState({ ai_openrouter_api_key: '', ai_openrouter_model: '', ai_openrouter_temperature: '0.2' })
  const [loaded, setLoaded] = useState(false)
  const { data: ai, isLoading } = useQuery({ queryKey: ['admin', 'ai'], queryFn: adminApi.getAi })
  const { data: models = [], isFetching: modelsLoading, refetch: refetchModels } = useQuery({
    queryKey: ['admin', 'ai-models'], queryFn: adminApi.aiModels, enabled: false,
  })

  if (ai && !loaded) {
    setLoaded(true)
    setForm({
      ai_openrouter_api_key: ai.ai_openrouter_api_key === '***' ? '' : (ai.ai_openrouter_api_key || ''),
      ai_openrouter_model: ai.ai_openrouter_model || '',
      ai_openrouter_temperature: String(ai.ai_openrouter_temperature ?? '0.2'),
    })
  }

  const save = useMutation({
    mutationFn: () => adminApi.saveAi({
      ...form,
      ai_openrouter_api_key: form.ai_openrouter_api_key.trim() || (ai?.apiKeyConfigured ? '***' : ''),
      ai_openrouter_temperature: parseFloat(form.ai_openrouter_temperature),
    }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  })

  const list = models as Array<{ id: string; name?: string; inputModalities?: string[] }>
  const q = modelQuery.trim().toLowerCase()
  const filtered = list.filter(m => !q || m.id.toLowerCase().includes(q) || (m.name ?? '').toLowerCase().includes(q))

  return (
    <AdminPanel
      title="Modele AI (OpenRouter)"
      aside={configured !== undefined && <StateTag on={configured} onText="klucz zapisany" offText="brak klucza" />}
    >
      {isLoading ? <AdminLoading /> : (
        <form className="adm-form" onSubmit={e => { e.preventDefault(); save.mutate() }}>
          <p className="adm-hint">Jeden klucz i model dla edytora AI, podsumowań i generatora planów. Koszty liczą się w limitach kont.</p>
          <div className="adm-form-grid">
            <label className="field">
              <span className="field-label">Klucz API</span>
              <input type="password" autoComplete="new-password" value={form.ai_openrouter_api_key}
                placeholder={ai?.apiKeyConfigured ? 'zapisany, wpisz, by zmienić' : 'sk-or-v1-…'}
                onChange={e => setForm(f => ({ ...f, ai_openrouter_api_key: e.target.value }))} />
            </label>
            <label className="field">
              <span className="field-label">Temperatura (0–2)</span>
              <input type="number" min="0" max="2" step="0.1" value={form.ai_openrouter_temperature}
                onChange={e => setForm(f => ({ ...f, ai_openrouter_temperature: e.target.value }))} />
            </label>
          </div>
          <label className="field">
            <span className="field-label">Model</span>
            <div className="adm-form-row adm-form-row--tight">
              <input type="text" value={form.ai_openrouter_model} placeholder="np. google/gemini-2.5-flash"
                onChange={e => setForm(f => ({ ...f, ai_openrouter_model: e.target.value }))} />
              <button type="button" className="btn-secondary" onClick={() => refetchModels()} disabled={modelsLoading}>
                <RefreshCw size={14} className={modelsLoading ? 'admin-spin' : undefined} /> {modelsLoading ? 'Pobieranie…' : 'Lista modeli'}
              </button>
            </div>
          </label>
          {list.length > 0 && (
            <div className="adm-models">
              <label className="reg-search">
                <Search size={14} aria-hidden="true" />
                <input value={modelQuery} onChange={e => setModelQuery(e.target.value)} placeholder={`Filtruj ${list.length} modeli`} aria-label="Filtruj modele" />
              </label>
              <div className="adm-model-list" role="listbox" aria-label="Modele OpenRouter">
                {filtered.slice(0, 150).map(m => (
                  <button key={m.id} type="button" role="option" aria-selected={form.ai_openrouter_model === m.id}
                    className="adm-model" onClick={() => setForm(f => ({ ...f, ai_openrouter_model: m.id }))}>
                    <span className="adm-model-id">{m.id}</span>
                    <span className="adm-model-meta">{m.name || 'OpenRouter'}{m.inputModalities?.length ? `, wejście: ${m.inputModalities.join(', ')}` : ''}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {save.isSuccess && !save.isPending && <p className="adm-notice adm-notice--ok" role="status"><CheckCircle size={14} /> Ustawienia AI zapisane.</p>}
          <div className="adm-form-actions">
            <button type="submit" className="btn-primary" disabled={save.isPending}>{save.isPending ? 'Zapisywanie…' : 'Zapisz ustawienia'}</button>
          </div>
        </form>
      )}
    </AdminPanel>
  )
}
