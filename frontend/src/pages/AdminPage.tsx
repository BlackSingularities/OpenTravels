import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '../api/auth'
import { useAuthStore } from '../stores/authStore'
import { useNavigate } from 'react-router-dom'
import {
  Users, Settings, Shield, CheckCircle, XCircle, Ban, Unlock,
  Copy, Mail, AlertCircle, Send
} from 'lucide-react'

type Tab = 'pending' | 'users' | 'smtp'

interface UserInfo {
  id: number
  username: string
  email: string
  is_active: boolean
  is_approved: boolean
  is_admin: boolean
  created_at: string
  approved_at?: string
  activated_at?: string
}

interface ApproveResult {
  status: string
  email_sent: boolean
  activation_link?: string
  message?: string
}

export default function AdminPage() {
  const { isAdmin } = useAuthStore()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('pending')
  const [activationLinks, setActivationLinks] = useState<Record<number, string>>({})
  const [copied, setCopied] = useState<number | null>(null)

  if (!isAdmin) {
    navigate('/')
    return null
  }

  const { data: pending = [], isLoading: loadingPending } = useQuery<UserInfo[]>({
    queryKey: ['admin', 'pending'],
    queryFn: adminApi.pending,
    enabled: tab === 'pending',
  })

  const { data: users = [], isLoading: loadingUsers } = useQuery<UserInfo[]>({
    queryKey: ['admin', 'users'],
    queryFn: adminApi.users,
    enabled: tab === 'users',
  })

  const approve = useMutation({
    mutationFn: (id: number) => adminApi.approve(id),
    onSuccess: (data: ApproveResult, id) => {
      if (data.activation_link) {
        setActivationLinks(prev => ({ ...prev, [id]: data.activation_link! }))
      }
      qc.invalidateQueries({ queryKey: ['admin'] })
    },
  })

  const reject = useMutation({
    mutationFn: (id: number) => adminApi.reject(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  })

  const block = useMutation({
    mutationFn: (id: number) => adminApi.block(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  })

  const unblock = useMutation({
    mutationFn: (id: number) => adminApi.unblock(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  })

  const copyLink = (id: number, link: string) => {
    navigator.clipboard.writeText(link)
    setCopied(id)
    setTimeout(() => setCopied(null), 2000)
  }

  const fmtDate = (s?: string) => s ? new Date(s).toLocaleDateString('pl-PL') : '—'

  return (
    <div className="page-container" style={{ maxWidth: 900 }}>
      <div className="flex items-center gap-3 mb-8">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary-500 to-primary-700 flex items-center justify-center">
          <Shield size={20} className="text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Panel administratora</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Zarządzanie użytkownikami i ustawieniami</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 bg-gray-100 dark:bg-gray-800 rounded-xl p-1 w-fit">
        {([
          { id: 'pending', label: 'Oczekujące', icon: AlertCircle },
          { id: 'users', label: 'Użytkownicy', icon: Users },
          { id: 'smtp', label: 'SMTP', icon: Settings },
        ] as const).map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              tab === id
                ? 'bg-white dark:bg-gray-700 text-primary-600 dark:text-primary-400 shadow-sm'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
            }`}>
            <Icon size={15} />
            {label}
            {id === 'pending' && pending.length > 0 && (
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-red-500 text-white text-xs">
                {pending.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'pending' && (
        <div>
          {loadingPending ? (
            <div className="text-center py-12 text-gray-400">Ładowanie…</div>
          ) : pending.length === 0 ? (
            <div className="card p-12 text-center">
              <CheckCircle size={40} className="mx-auto mb-3 text-green-500" />
              <p className="text-gray-600 dark:text-gray-400">Brak oczekujących kont</p>
            </div>
          ) : (
            <div className="space-y-3">
              {pending.map(user => (
                <div key={user.id} className="card p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-semibold text-gray-900 dark:text-gray-100">{user.username}</span>
                        <span className="text-xs bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full">
                          oczekuje
                        </span>
                      </div>
                      <p className="text-sm text-gray-500 dark:text-gray-400">{user.email}</p>
                      <p className="text-xs text-gray-400 mt-1">Zarejestrowany: {fmtDate(user.created_at)}</p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button onClick={() => approve.mutate(user.id)}
                        disabled={approve.isPending}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-500 hover:bg-green-600 text-white text-sm font-medium transition-colors">
                        <CheckCircle size={14} /> Zatwierdź
                      </button>
                      <button onClick={() => reject.mutate(user.id)}
                        disabled={reject.isPending}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-100 dark:bg-red-900/30 hover:bg-red-200 text-red-700 dark:text-red-400 text-sm font-medium transition-colors">
                        <XCircle size={14} /> Odrzuć
                      </button>
                    </div>
                  </div>

                  {activationLinks[user.id] && (
                    <div className="mt-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                      <div className="flex items-start gap-2">
                        <Mail size={15} className="text-amber-600 shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-amber-800 dark:text-amber-300 font-medium mb-1">
                            SMTP nie skonfigurowane — skopiuj link i wyślij ręcznie
                          </p>
                          <p className="text-xs font-mono text-amber-700 dark:text-amber-400 break-all">
                            {activationLinks[user.id]}
                          </p>
                        </div>
                        <button onClick={() => copyLink(user.id, activationLinks[user.id])}
                          className="shrink-0 p-1.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-800 transition-colors">
                          {copied === user.id
                            ? <CheckCircle size={15} className="text-green-600" />
                            : <Copy size={15} className="text-amber-600" />}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'users' && (
        <div>
          {loadingUsers ? (
            <div className="text-center py-12 text-gray-400">Ładowanie…</div>
          ) : (
            <div className="card overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 dark:border-gray-700">
                    <th className="text-left p-3 text-gray-500 font-medium">Użytkownik</th>
                    <th className="text-left p-3 text-gray-500 font-medium">Email</th>
                    <th className="text-left p-3 text-gray-500 font-medium">Status</th>
                    <th className="text-left p-3 text-gray-500 font-medium">Data reg.</th>
                    <th className="text-right p-3 text-gray-500 font-medium">Akcje</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map(user => (
                    <tr key={user.id} className="border-b border-gray-50 dark:border-gray-800 hover:bg-gray-50/50 dark:hover:bg-gray-800/30">
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-gray-900 dark:text-gray-100">{user.username}</span>
                          {user.is_admin && (
                            <span className="text-xs bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-400 px-1.5 py-0.5 rounded-md">admin</span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-gray-500">{user.email}</td>
                      <td className="p-3">
                        {!user.is_approved
                          ? <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">oczekuje</span>
                          : !user.is_active
                            ? <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full">zablokowane</span>
                            : <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">aktywne</span>
                        }
                      </td>
                      <td className="p-3 text-gray-500 text-xs">{fmtDate(user.created_at)}</td>
                      <td className="p-3 text-right">
                        {!user.is_admin && (
                          user.is_active
                            ? <button onClick={() => block.mutate(user.id)}
                                className="inline-flex items-center gap-1 text-xs text-red-600 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50 dark:hover:bg-red-900/20">
                                <Ban size={12} /> Zablokuj
                              </button>
                            : <button onClick={() => unblock.mutate(user.id)}
                                className="inline-flex items-center gap-1 text-xs text-green-600 hover:text-green-700 px-2 py-1 rounded hover:bg-green-50 dark:hover:bg-green-900/20">
                                <Unlock size={12} /> Odblokuj
                              </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'smtp' && <SmtpSettings />}
    </div>
  )
}

function SmtpSettings() {
  const qc = useQueryClient()
  const [testResult, setTestResult] = useState<{ success: boolean; to?: string; error?: string } | null>(null)

  const { data: smtp, isLoading } = useQuery({
    queryKey: ['admin', 'smtp'],
    queryFn: adminApi.getSmtp,
  })

  const [form, setForm] = useState({
    smtp_host: '', smtp_port: '587', smtp_user: '', smtp_password: '',
    smtp_from: '', smtp_admin_email: '',
  })

  if (smtp && form.smtp_host === '' && smtp.smtp_host) {
    setForm({
      smtp_host: smtp.smtp_host || '',
      smtp_port: smtp.smtp_port || '587',
      smtp_user: smtp.smtp_user || '',
      smtp_password: smtp.smtp_password === '***' ? '' : (smtp.smtp_password || ''),
      smtp_from: smtp.smtp_from || '',
      smtp_admin_email: smtp.smtp_admin_email || '',
    })
  }

  const save = useMutation({
    mutationFn: () => adminApi.saveSmtp({ ...form, smtp_port: parseInt(form.smtp_port) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'smtp'] }),
  })

  const test = useMutation({
    mutationFn: adminApi.testSmtp,
    onSuccess: (data) => setTestResult(data),
    onError: (err: any) => setTestResult({ success: false, error: err.message }),
  })

  const field = (key: keyof typeof form, label: string, type = 'text', placeholder = '') => (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">{label}</label>
      <input type={type} value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
        className="input" placeholder={placeholder} />
    </div>
  )

  if (isLoading) return <div className="text-center py-12 text-gray-400">Ładowanie…</div>

  return (
    <div className="card p-6">
      <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-1">Konfiguracja SMTP</h3>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
        Skonfiguruj serwer SMTP, aby wysyłać emaile aktywacyjne. Bez konfiguracji linki będą wyświetlane w panelu.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
        {field('smtp_host', 'Serwer SMTP', 'text', 'smtp.gmail.com')}
        {field('smtp_port', 'Port', 'number', '587')}
        {field('smtp_user', 'Nazwa użytkownika / login', 'text', 'twoj@email.com')}
        {field('smtp_password', 'Hasło', 'password', '••••••••')}
        {field('smtp_from', 'Adres nadawcy', 'email', 'travels@twojadomena.pl')}
        {field('smtp_admin_email', 'Email admina (do powiadomień)', 'email', 'admin@twojadomena.pl')}
      </div>

      {testResult && (
        <div className={`mb-4 p-3 rounded-xl border text-sm flex items-center gap-2 ${
          testResult.success
            ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-700 dark:text-green-400'
            : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-400'
        }`}>
          {testResult.success
            ? <><CheckCircle size={14} /> Email testowy wysłany na {testResult.to}</>
            : <><XCircle size={14} /> {testResult.error || 'Wysyłanie nie powiodło się'}</>}
        </div>
      )}

      <div className="flex gap-3">
        <button onClick={() => save.mutate()} disabled={save.isPending}
          className="btn-primary">
          {save.isPending ? 'Zapisywanie…' : 'Zapisz ustawienia'}
        </button>
        <button onClick={() => { setTestResult(null); test.mutate() }} disabled={test.isPending}
          className="flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
          <Send size={14} />
          {test.isPending ? 'Testowanie…' : 'Wyślij testowy email'}
        </button>
      </div>
    </div>
  )
}
