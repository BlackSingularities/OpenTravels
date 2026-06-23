import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '../api/auth'
import { useAuthStore } from '../stores/authStore'
import { useNavigate } from 'react-router-dom'
import {
  Users, Settings, CheckCircle, XCircle, Ban, Unlock,
  Copy, Mail, AlertCircle, Send, Trash2, Bot, RefreshCw, Link2, Unlink
} from 'lucide-react'

type Tab = 'pending' | 'users' | 'smtp' | 'ai'

interface UserInfo {
  id: number
  username: string
  email: string
  is_active: boolean
  is_approved: boolean
  is_admin: boolean
  data_owner_user_id?: number | null
  data_owner_username?: string | null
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

const s = {
  tabBar: {
    display: 'flex', gap: 4, marginBottom: '1.5rem',
    background: 'var(--bg-secondary)', borderRadius: 'var(--radius-xl)',
    padding: 4, width: 'fit-content',
  } as React.CSSProperties,
  emptyState: {
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', padding: '3rem 2rem', gap: '0.75rem',
    color: 'var(--text-secondary)',
  } as React.CSSProperties,
}

function tabStyle(active: boolean): React.CSSProperties {
  return {
    display: 'flex', alignItems: 'center', gap: 6,
    padding: '8px 16px', borderRadius: 'var(--radius-lg)',
    border: 'none', cursor: 'pointer', fontSize: '0.875rem', fontWeight: 500,
    transition: 'all 0.15s',
    background: active ? 'var(--bg-primary)' : 'transparent',
    color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
    boxShadow: active ? '0 1px 4px rgba(0,0,0,0.1)' : 'none',
  }
}

export default function AdminPage() {
  const { isAdmin } = useAuthStore()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('pending')
  const [activationLinks, setActivationLinks] = useState<Record<number, string>>({})
  const [copied, setCopied] = useState<number | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [linkTargets, setLinkTargets] = useState<Record<number, string>>({})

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

  const deleteUser = useMutation({
    mutationFn: (id: number) => adminApi.deleteUser(id),
    onSuccess: () => { setConfirmDeleteId(null); qc.invalidateQueries({ queryKey: ['admin'] }) },
  })

  const linkAccount = useMutation({
    mutationFn: ({ id, ownerUserId }: { id: number; ownerUserId: number }) => adminApi.linkAccount(id, ownerUserId),
    onSuccess: (_, vars) => {
      setLinkTargets(prev => {
        const next = { ...prev }
        delete next[vars.id]
        return next
      })
      qc.invalidateQueries({ queryKey: ['admin', 'users'] })
    },
  })

  const unlinkAccount = useMutation({
    mutationFn: (id: number) => adminApi.unlinkAccount(id),
    onSuccess: (_, id) => {
      setLinkTargets(prev => {
        const next = { ...prev }
        delete next[id]
        return next
      })
      qc.invalidateQueries({ queryKey: ['admin', 'users'] })
    },
  })

  const copyLink = (id: number, link: string) => {
    navigator.clipboard.writeText(link)
    setCopied(id)
    setTimeout(() => setCopied(null), 2000)
  }

  const fmtDate = (s?: string) => { if (!s) return '—'; const [y,m,d] = s.slice(0,10).split('-'); return `${d}-${m}-${y}` }

  return (
    <div className="page-container" style={{ maxWidth: 1180 }}>

      {/* Tabs */}
      <div style={s.tabBar}>
        {([
          { id: 'pending', label: 'Oczekujące', icon: AlertCircle },
          { id: 'users', label: 'Użytkownicy', icon: Users },
          { id: 'smtp', label: 'SMTP', icon: Settings },
          { id: 'ai', label: 'AI', icon: Bot },
        ] as const).map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)} style={tabStyle(tab === id)}>
            <Icon size={15} />
            {label}
            {id === 'pending' && pending.length > 0 && (
              <span style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                width: 18, height: 18, borderRadius: '50%',
                background: 'var(--color-danger)', color: 'white', fontSize: '0.7rem', fontWeight: 700,
              }}>
                {pending.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab: Oczekujące */}
      {tab === 'pending' && (
        <div>
          {loadingPending ? (
            <div className="card" style={s.emptyState}>
              <span style={{ color: 'var(--text-tertiary)' }}>Ładowanie…</span>
            </div>
          ) : pending.length === 0 ? (
            <div className="card" style={s.emptyState}>
              <CheckCircle size={40} color="var(--color-success, #22c55e)" />
              <span style={{ fontSize: '0.95rem' }}>Brak oczekujących kont</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {pending.map(user => (
                <div key={user.id} className="card" style={{ padding: '1.25rem' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{user.username}</span>
                        <span style={{
                          fontSize: '0.7rem', padding: '2px 8px', borderRadius: 99,
                          background: 'rgba(245,158,11,0.15)', color: '#d97706', fontWeight: 600,
                        }}>oczekuje</span>
                      </div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0 }}>{user.email}</p>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
                        Zarejestrowany: {fmtDate(user.created_at)}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                      <button onClick={() => approve.mutate(user.id)} disabled={approve.isPending}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 6,
                          padding: '6px 14px', borderRadius: 'var(--radius-lg)', border: 'none',
                          background: '#22c55e', color: 'white', fontSize: '0.85rem', fontWeight: 600,
                          cursor: 'pointer',
                        }}>
                        <CheckCircle size={14} /> Zatwierdź
                      </button>
                      <button onClick={() => reject.mutate(user.id)} disabled={reject.isPending}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 6,
                          padding: '6px 14px', borderRadius: 'var(--radius-lg)',
                          border: '1px solid rgba(239,68,68,0.3)',
                          background: 'rgba(239,68,68,0.08)', color: '#ef4444',
                          fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer',
                        }}>
                        <XCircle size={14} /> Odrzuć
                      </button>
                    </div>
                  </div>

                  {activationLinks[user.id] && (
                    <div style={{
                      marginTop: '1rem', padding: '0.75rem 1rem', borderRadius: 'var(--radius-lg)',
                      background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                        <Mail size={15} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: '0.8rem', color: '#d97706', fontWeight: 600, marginBottom: 4 }}>
                            SMTP nie skonfigurowane — skopiuj link i wyślij ręcznie
                          </p>
                          <p style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
                            {activationLinks[user.id]}
                          </p>
                        </div>
                        <button onClick={() => copyLink(user.id, activationLinks[user.id])}
                          style={{
                            flexShrink: 0, padding: 6, borderRadius: 'var(--radius-md)',
                            border: 'none', background: 'transparent', cursor: 'pointer',
                          }}>
                          {copied === user.id
                            ? <CheckCircle size={15} color="#22c55e" />
                            : <Copy size={15} color="#d97706" />}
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

      {/* Tab: Użytkownicy */}
      {tab === 'users' && (
        <div>
          {loadingUsers ? (
            <div className="card" style={s.emptyState}>
              <span style={{ color: 'var(--text-tertiary)' }}>Ładowanie…</span>
            </div>
          ) : (
            <div className="card" style={{ overflow: 'hidden', padding: 0 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--glass-border)' }}>
                    {['Użytkownik', 'Email', 'Status', 'Wspólne dane', 'Data reg.', 'Akcje'].map((h, i) => (
                      <th key={h} style={{
                        padding: '0.75rem 1rem', fontWeight: 600, fontSize: '0.8rem',
                        color: 'var(--text-secondary)', textAlign: i === 5 ? 'right' : 'left',
                      }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {users.map((user, idx) => (
                    <tr key={user.id} style={{
                      borderBottom: idx < users.length - 1 ? '1px solid var(--glass-border)' : 'none',
                    }}>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{user.username}</span>
                          {user.is_admin && (
                            <span style={{
                              fontSize: '0.65rem', padding: '1px 6px', borderRadius: 4,
                              background: 'rgba(99,102,241,0.15)', color: 'var(--accent-primary)',
                              fontWeight: 700,
                            }}>admin</span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)' }}>{user.email}</td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        {!user.is_approved
                          ? <Badge color="#d97706" bg="rgba(245,158,11,0.12)">oczekuje</Badge>
                          : !user.is_active
                            ? <Badge color="#ef4444" bg="rgba(239,68,68,0.12)">zablokowane</Badge>
                            : <Badge color="#22c55e" bg="rgba(34,197,94,0.12)">aktywne</Badge>
                        }
                      </td>
                      <td style={{ padding: '0.75rem 1rem', minWidth: 230 }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <select
                              value={linkTargets[user.id] ?? user.data_owner_user_id ?? ''}
                              onChange={e => setLinkTargets(prev => ({ ...prev, [user.id]: e.target.value }))}
                              style={{
                                flex: 1, minWidth: 150, padding: '5px 8px',
                                borderRadius: 'var(--radius-md)', border: '1px solid var(--glass-border)',
                                background: 'var(--bg-secondary)', color: 'var(--text-primary)',
                                fontSize: '0.78rem',
                              }}
                            >
                              <option value="">własne dane</option>
                              {users.filter(owner => owner.id !== user.id).map(owner => (
                                <option key={owner.id} value={owner.id}>
                                  {owner.username}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              title="Połącz dane"
                              onClick={() => {
                                const target = linkTargets[user.id] ?? String(user.data_owner_user_id ?? '')
                                if (target) linkAccount.mutate({ id: user.id, ownerUserId: Number(target) })
                              }}
                              disabled={linkAccount.isPending || !(linkTargets[user.id] ?? user.data_owner_user_id)}
                              style={{
                                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                width: 28, height: 28, borderRadius: 'var(--radius-md)',
                                border: '1px solid rgba(99,102,241,0.3)',
                                background: 'rgba(99,102,241,0.08)', color: 'var(--accent-primary)',
                                cursor: 'pointer',
                              }}
                            >
                              <Link2 size={13} />
                            </button>
                            {user.data_owner_user_id && (
                              <button
                                type="button"
                                title="Odłącz dane"
                                onClick={() => unlinkAccount.mutate(user.id)}
                                disabled={unlinkAccount.isPending}
                                style={{
                                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                  width: 28, height: 28, borderRadius: 'var(--radius-md)',
                                  border: '1px solid rgba(239,68,68,0.3)',
                                  background: 'rgba(239,68,68,0.08)', color: '#ef4444',
                                  cursor: 'pointer',
                                }}
                              >
                                <Unlink size={13} />
                              </button>
                            )}
                          </div>
                          {user.data_owner_username && (
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)' }}>
                              używa danych: {user.data_owner_username}
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '0.75rem 1rem', color: 'var(--text-tertiary)', fontSize: '0.8rem' }}>
                        {fmtDate(user.created_at)}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                        {!user.is_admin && (
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                            {user.is_active
                              ? <ActionBtn onClick={() => block.mutate(user.id)} color="#ef4444" icon={<Ban size={12} />}>Zablokuj</ActionBtn>
                              : <ActionBtn onClick={() => unblock.mutate(user.id)} color="#22c55e" icon={<Unlock size={12} />}>Odblokuj</ActionBtn>
                            }
                            {confirmDeleteId === user.id ? (
                              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>Na pewno?</span>
                                <button
                                  onClick={() => deleteUser.mutate(user.id)}
                                  disabled={deleteUser.isPending}
                                  style={{
                                    padding: '3px 9px', borderRadius: 'var(--radius-md)',
                                    background: '#ef4444', border: 'none',
                                    color: '#fff', fontSize: '0.78rem', cursor: 'pointer', fontWeight: 600,
                                  }}
                                >
                                  {deleteUser.isPending ? '...' : 'Usuń'}
                                </button>
                                <button
                                  onClick={() => setConfirmDeleteId(null)}
                                  style={{
                                    padding: '3px 9px', borderRadius: 'var(--radius-md)',
                                    background: 'var(--bg-secondary)', border: '1px solid var(--glass-border)',
                                    color: 'var(--text-primary)', fontSize: '0.78rem', cursor: 'pointer',
                                  }}
                                >
                                  Anuluj
                                </button>
                              </div>
                            ) : (
                              <ActionBtn onClick={() => setConfirmDeleteId(user.id)} color="#ef4444" icon={<Trash2 size={12} />}>Usuń</ActionBtn>
                            )}
                          </div>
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
      {tab === 'ai' && <AiSettings />}
    </div>
  )
}

function Badge({ children, color, bg }: { children: string; color: string; bg: string }) {
  return (
    <span style={{
      fontSize: '0.7rem', padding: '2px 8px', borderRadius: 99,
      background: bg, color, fontWeight: 600,
    }}>{children}</span>
  )
}

function ActionBtn({ children, onClick, color, icon }: {
  children: string; onClick: () => void; color: string; icon: React.ReactNode
}) {
  return (
    <button onClick={onClick} style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      fontSize: '0.8rem', color,
      padding: '4px 10px', borderRadius: 'var(--radius-md)',
      border: `1px solid ${color}30`, background: `${color}0d`,
      cursor: 'pointer',
    }}>
      {icon} {children}
    </button>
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

  if (isLoading) return (
    <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3rem', color: 'var(--text-tertiary)' }}>
      Ładowanie…
    </div>
  )

  const fieldStyle: React.CSSProperties = {
    display: 'flex', flexDirection: 'column', gap: 6,
  }
  const labelStyle: React.CSSProperties = {
    fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)',
  }
  const inputStyle: React.CSSProperties = {
    padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--glass-border)', background: 'var(--bg-secondary)',
    color: 'var(--text-primary)', fontSize: '0.875rem', outline: 'none',
  }

  return (
    <div className="card" style={{ padding: '1.5rem' }}>
      <h3 style={{ margin: '0 0 0.25rem', fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
        Konfiguracja SMTP
      </h3>
      <p style={{ margin: '0 0 1.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
        Skonfiguruj serwer SMTP, aby wysyłać emaile aktywacyjne.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
        {([
          ['smtp_host', 'Serwer SMTP', 'text', 'smtp.gmail.com'],
          ['smtp_port', 'Port', 'number', '587'],
          ['smtp_user', 'Login', 'text', 'twoj@email.com'],
          ['smtp_password', 'Hasło', 'password', '••••••••'],
          ['smtp_from', 'Adres nadawcy', 'email', 'travels@domena.pl'],
          ['smtp_admin_email', 'Email admina', 'email', 'admin@domena.pl'],
        ] as const).map(([key, label, type, placeholder]) => (
          <div key={key} style={fieldStyle}>
            <label style={labelStyle}>{label}</label>
            <input
              type={type}
              value={form[key as keyof typeof form]}
              onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
              placeholder={placeholder}
              style={inputStyle}
            />
          </div>
        ))}
      </div>

      {testResult && (
        <div style={{
          marginBottom: '1rem', padding: '0.75rem 1rem', borderRadius: 'var(--radius-lg)',
          border: `1px solid ${testResult.success ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`,
          background: testResult.success ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.08)',
          display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.875rem',
          color: testResult.success ? '#22c55e' : '#ef4444',
        }}>
          {testResult.success
            ? <><CheckCircle size={14} /> Email testowy wysłany na {testResult.to}</>
            : <><XCircle size={14} /> {testResult.error || 'Wysyłanie nie powiodło się'}</>}
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.75rem' }}>
        <button onClick={() => save.mutate()} disabled={save.isPending} className="btn btn-primary">
          {save.isPending ? 'Zapisywanie…' : 'Zapisz ustawienia'}
        </button>
        <button onClick={() => { setTestResult(null); test.mutate() }} disabled={test.isPending}
          className="btn"
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Send size={14} />
          {test.isPending ? 'Testowanie…' : 'Wyślij testowy email'}
        </button>
      </div>
    </div>
  )
}

function AiSettings() {
  const qc = useQueryClient()
  const [modelQuery, setModelQuery] = useState('')
  const [form, setForm] = useState({
    ai_openrouter_api_key: '',
    ai_openrouter_model: '',
    ai_openrouter_temperature: '0.2',
  })

  const { data: ai, isLoading } = useQuery({
    queryKey: ['admin', 'ai'],
    queryFn: adminApi.getAi,
  })

  const { data: models = [], isFetching: modelsLoading, refetch: refetchModels } = useQuery({
    queryKey: ['admin', 'ai-models'],
    queryFn: adminApi.aiModels,
    enabled: false,
  })

  if (ai && form.ai_openrouter_model === '' && (ai.ai_openrouter_model || ai.ai_openrouter_api_key)) {
    setForm({
      ai_openrouter_api_key: ai.ai_openrouter_api_key === '***' ? '' : (ai.ai_openrouter_api_key || ''),
      ai_openrouter_model: ai.ai_openrouter_model || '',
      ai_openrouter_temperature: String(ai.ai_openrouter_temperature ?? '0.2'),
    })
  }

  const save = useMutation({
    mutationFn: () => {
      const apiKey = form.ai_openrouter_api_key.trim()
      return adminApi.saveAi({
        ...form,
        ai_openrouter_api_key: apiKey || (ai?.apiKeyConfigured ? '***' : ''),
        ai_openrouter_temperature: parseFloat(form.ai_openrouter_temperature),
      })
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'ai'] }),
  })

  const filteredModels = (models as Array<{ id: string; name?: string; inputModalities?: string[] }>).filter(model => {
    const q = modelQuery.trim().toLowerCase()
    if (!q) return true
    return model.id.toLowerCase().includes(q) || (model.name ?? '').toLowerCase().includes(q)
  })

  if (isLoading) return (
    <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3rem', color: 'var(--text-tertiary)' }}>
      Ładowanie…
    </div>
  )

  const fieldStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6 }
  const labelStyle: React.CSSProperties = { fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }
  const inputStyle: React.CSSProperties = {
    padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--glass-border)', background: 'var(--bg-secondary)',
    color: 'var(--text-primary)', fontSize: '0.875rem', outline: 'none',
  }

  return (
    <div className="card" style={{ padding: '1.5rem' }}>
      <h3 style={{ margin: '0 0 0.25rem', fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
        Konfiguracja OpenRouter AI
      </h3>
      <p style={{ margin: '0 0 1.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
        Ustaw globalny klucz API, model i temperaturę dla edytora AI.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
        <div style={fieldStyle}>
          <label style={labelStyle}>Klucz API OpenRouter</label>
          <input
            type="password"
            value={form.ai_openrouter_api_key}
            onChange={e => setForm(f => ({ ...f, ai_openrouter_api_key: e.target.value }))}
            placeholder={ai?.apiKeyConfigured ? '***' : 'sk-or-v1-...'}
            style={inputStyle}
          />
        </div>
        <div style={fieldStyle}>
          <label style={labelStyle}>Temperatura</label>
          <input
            type="number"
            min="0"
            max="2"
            step="0.1"
            value={form.ai_openrouter_temperature}
            onChange={e => setForm(f => ({ ...f, ai_openrouter_temperature: e.target.value }))}
            style={inputStyle}
          />
        </div>
      </div>

      <div style={{ ...fieldStyle, marginBottom: '1rem' }}>
        <label style={labelStyle}>Model</label>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <input
            type="text"
            value={form.ai_openrouter_model}
            onChange={e => setForm(f => ({ ...f, ai_openrouter_model: e.target.value }))}
            placeholder="np. google/gemini-2.5-flash"
            style={{ ...inputStyle, flex: '1 1 280px' }}
          />
          <button type="button" className="btn" onClick={() => refetchModels()} disabled={modelsLoading} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <RefreshCw size={14} />
            {modelsLoading ? 'Pobieranie...' : 'Pobierz modele'}
          </button>
        </div>
      </div>

      {models.length > 0 && (
        <div style={{ marginBottom: '1.25rem' }}>
          <input
            type="text"
            value={modelQuery}
            onChange={e => setModelQuery(e.target.value)}
            placeholder="Filtruj modele..."
            style={{ ...inputStyle, width: '100%', marginBottom: '0.75rem' }}
          />
          <div style={{ maxHeight: 260, overflow: 'auto', border: '1px solid var(--glass-border)', borderRadius: 'var(--radius-lg)' }}>
            {filteredModels.slice(0, 120).map(model => (
              <button
                key={model.id}
                type="button"
                onClick={() => setForm(f => ({ ...f, ai_openrouter_model: model.id }))}
                style={{
                  width: '100%', textAlign: 'left', padding: '0.65rem 0.8rem',
                  border: 'none', borderBottom: '1px solid var(--glass-border)',
                  background: form.ai_openrouter_model === model.id ? 'rgba(99,102,241,0.12)' : 'transparent',
                  color: 'var(--text-primary)', cursor: 'pointer',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{model.id}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                  {model.name || 'OpenRouter'} {model.inputModalities?.length ? `· ${model.inputModalities.join(', ')}` : ''}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.75rem' }}>
        <button onClick={() => save.mutate()} disabled={save.isPending} className="btn btn-primary">
          {save.isPending ? 'Zapisywanie...' : 'Zapisz ustawienia'}
        </button>
      </div>
    </div>
  )
}
