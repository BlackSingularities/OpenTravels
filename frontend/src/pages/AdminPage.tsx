import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '../api/auth'
import { useAuthStore } from '../stores/authStore'
import { useNavigate } from 'react-router-dom'
import {
  Users, CheckCircle, XCircle, Ban, Unlock,
  Copy, Mail, AlertCircle, Send, Trash2, Bot, RefreshCw,
  Link2, Unlink, BarChart3, Globe, Camera, Plane, Car, Package,
  Database, Shield, TrendingUp, UserCheck, UserX, Clock,
} from 'lucide-react'

type Tab = 'analytics' | 'pending' | 'users' | 'smtp' | 'ai'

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

interface Analytics {
  users: { total: number; active: number; pending: number; blocked: number; admins: number }
  content: { travels: number; photos: number; flights: number; car_trips: number; other_transports: number; souvenirs: number }
  top_users: { username: string; email: string; travel_count: number }[]
  registrations_14d: { day: string; count: number }[]
  db_size_bytes: number
}

function fmtDate(s?: string) {
  if (!s) return '—'
  const [y, m, d] = s.slice(0, 10).split('-')
  return `${d}.${m}.${y}`
}

function fmtBytes(b: number) {
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1024 / 1024).toFixed(2)} MB`
}

export default function AdminPage() {
  const { isAdmin } = useAuthStore()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('analytics')
  const [activationLinks, setActivationLinks] = useState<Record<number, string>>({})
  const [copied, setCopied] = useState<number | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [linkTargets, setLinkTargets] = useState<Record<number, string>>({})
  const [userSearch, setUserSearch] = useState('')

  useEffect(() => { if (!isAdmin) navigate('/') }, [isAdmin, navigate])
  if (!isAdmin) return null

  const { data: analytics, isLoading: loadingAnalytics } = useQuery<Analytics>({
    queryKey: ['admin', 'analytics'],
    queryFn: adminApi.analytics,
    enabled: tab === 'analytics',
    refetchInterval: 30_000,
  })

  const { data: pending = [], isLoading: loadingPending } = useQuery<UserInfo[]>({
    queryKey: ['admin', 'pending'],
    queryFn: adminApi.pending,
    enabled: tab === 'pending' || tab === 'analytics',
  })

  const { data: users = [], isLoading: loadingUsers } = useQuery<UserInfo[]>({
    queryKey: ['admin', 'users'],
    queryFn: adminApi.users,
    enabled: tab === 'users',
  })

  const approve = useMutation({
    mutationFn: (id: number) => adminApi.approve(id),
    onSuccess: (data: ApproveResult, id) => {
      if (data.activation_link) setActivationLinks(p => ({ ...p, [id]: data.activation_link! }))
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
      setLinkTargets(p => { const n = { ...p }; delete n[vars.id]; return n })
      qc.invalidateQueries({ queryKey: ['admin', 'users'] })
    },
  })
  const unlinkAccount = useMutation({
    mutationFn: (id: number) => adminApi.unlinkAccount(id),
    onSuccess: (_, id) => {
      setLinkTargets(p => { const n = { ...p }; delete n[id]; return n })
      qc.invalidateQueries({ queryKey: ['admin', 'users'] })
    },
  })

  const copyLink = (id: number, link: string) => {
    navigator.clipboard.writeText(link)
    setCopied(id)
    setTimeout(() => setCopied(null), 2000)
  }

  const filteredUsers = users.filter(u =>
    !userSearch || u.username.toLowerCase().includes(userSearch.toLowerCase()) || u.email.toLowerCase().includes(userSearch.toLowerCase())
  )

  const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
    { id: 'analytics', label: 'Analityka', icon: BarChart3 },
    { id: 'pending', label: 'Oczekujące', icon: AlertCircle },
    { id: 'users', label: 'Użytkownicy', icon: Users },
    { id: 'smtp', label: 'SMTP', icon: Mail },
    { id: 'ai', label: 'AI', icon: Bot },
  ]

  return (
    <div className="page-container admin-page">

      {/* Header */}
      <div className="admin-header">
        <div className="admin-header-left">
          <div className="admin-header-icon"><Shield size={18} /></div>
          <div>
            <h1 className="admin-header-title">Panel administratora</h1>
            <p className="admin-header-sub">Zarządzanie użytkownikami, ustawieniami i analityka</p>
          </div>
        </div>
        {pending.length > 0 && (
          <div className="admin-pending-alert" onClick={() => setTab('pending')}>
            <AlertCircle size={14} />
            {pending.length} {pending.length === 1 ? 'konto czeka' : 'konta czekają'} na zatwierdzenie
          </div>
        )}
      </div>

      {/* Tab bar */}
      <div className="admin-tabs">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)} className={`admin-tab${tab === id ? ' admin-tab--active' : ''}`}>
            <Icon size={15} />
            {label}
            {id === 'pending' && pending.length > 0 && (
              <span className="admin-tab-badge">{pending.length}</span>
            )}
          </button>
        ))}
      </div>

      {/* ── ANALYTICS ─────────────────────────────────────────── */}
      {tab === 'analytics' && (
        <div className="admin-analytics">
          {loadingAnalytics ? (
            <div className="admin-loading">Ładowanie analityki…</div>
          ) : analytics ? (
            <>
              {/* Stat cards — users */}
              <p className="admin-section-label"><Users size={13} /> Użytkownicy</p>
              <div className="admin-stat-grid">
                <StatCard icon={<Users size={18} />} label="Wszyscy" value={analytics.users.total} color="blue" />
                <StatCard icon={<UserCheck size={18} />} label="Aktywni" value={analytics.users.active} color="green" />
                <StatCard icon={<Clock size={18} />} label="Oczekujący" value={analytics.users.pending} color="amber" />
                <StatCard icon={<UserX size={18} />} label="Zablokowani" value={analytics.users.blocked} color="red" />
                <StatCard icon={<Shield size={18} />} label="Administratorzy" value={analytics.users.admins} color="purple" />
              </div>

              {/* User status bar */}
              {analytics.users.total > 0 && (
                <div className="admin-card" style={{ marginTop: '0.75rem' }}>
                  <p className="admin-card-title">Rozkład statusów</p>
                  <div className="admin-status-bar-wrap">
                    <div className="admin-status-bar">
                      {analytics.users.active > 0 && (
                        <div className="admin-status-bar-seg admin-status-bar-seg--green" style={{ flex: analytics.users.active }} title={`Aktywni: ${analytics.users.active}`} />
                      )}
                      {analytics.users.pending > 0 && (
                        <div className="admin-status-bar-seg admin-status-bar-seg--amber" style={{ flex: analytics.users.pending }} title={`Oczekujący: ${analytics.users.pending}`} />
                      )}
                      {analytics.users.blocked > 0 && (
                        <div className="admin-status-bar-seg admin-status-bar-seg--red" style={{ flex: analytics.users.blocked }} title={`Zablokowani: ${analytics.users.blocked}`} />
                      )}
                    </div>
                    <div className="admin-status-legend">
                      <LegendItem color="green" label="Aktywni" value={analytics.users.active} total={analytics.users.total} />
                      <LegendItem color="amber" label="Oczekujący" value={analytics.users.pending} total={analytics.users.total} />
                      <LegendItem color="red" label="Zablokowani" value={analytics.users.blocked} total={analytics.users.total} />
                    </div>
                  </div>
                </div>
              )}

              {/* Content stats */}
              <p className="admin-section-label" style={{ marginTop: '1.5rem' }}><Globe size={13} /> Treści</p>
              <div className="admin-stat-grid">
                <StatCard icon={<Globe size={18} />} label="Podróże" value={analytics.content.travels} color="blue" />
                <StatCard icon={<Camera size={18} />} label="Zdjęcia" value={analytics.content.photos} color="purple" />
                <StatCard icon={<Plane size={18} />} label="Loty" value={analytics.content.flights} color="cyan" />
                <StatCard icon={<Car size={18} />} label="Wycieczki autem" value={analytics.content.car_trips} color="green" />
                <StatCard icon={<Package size={18} />} label="Pamiątki" value={analytics.content.souvenirs} color="amber" />
              </div>

              <div className="admin-two-col" style={{ marginTop: '1.25rem' }}>

                {/* Rejestracje 14 dni */}
                <div className="admin-card">
                  <p className="admin-card-title"><TrendingUp size={13} /> Rejestracje (ostatnie 14 dni)</p>
                  <RegistrationsChart data={analytics.registrations_14d} />
                </div>

                {/* Top users */}
                <div className="admin-card">
                  <p className="admin-card-title"><Users size={13} /> Użytkownicy wg liczby podróży</p>
                  {analytics.top_users.length === 0 ? (
                    <p className="admin-empty-text">Brak danych</p>
                  ) : (
                    <div className="admin-top-users">
                      {analytics.top_users.filter(u => u.travel_count > 0).slice(0, 8).map((u, i) => (
                        <TopUserRow key={u.username} rank={i + 1} username={u.username} count={u.travel_count}
                          max={analytics.top_users[0].travel_count} />
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* System */}
              <p className="admin-section-label" style={{ marginTop: '1.5rem' }}><Database size={13} /> System</p>
              <div className="admin-card admin-system-info">
                <SystemRow icon={<Database size={14} />} label="Rozmiar bazy SQLite" value={fmtBytes(analytics.db_size_bytes)} />
                <SystemRow icon={<Globe size={14} />} label="Łączna liczba podróży" value={String(analytics.content.travels)} />
                <SystemRow icon={<Camera size={14} />} label="Łączna liczba zdjęć" value={String(analytics.content.photos)} />
                <SystemRow icon={<Users size={14} />} label="Zarejestrowani użytkownicy" value={String(analytics.users.total)} />
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* ── PENDING ───────────────────────────────────────────── */}
      {tab === 'pending' && (
        <div className="admin-section">
          {loadingPending ? (
            <div className="admin-loading">Ładowanie…</div>
          ) : pending.length === 0 ? (
            <div className="admin-empty-card">
              <CheckCircle size={36} className="admin-empty-icon admin-empty-icon--green" />
              <p>Brak oczekujących kont — wszystko zatwierdzone</p>
            </div>
          ) : (
            <div className="admin-pending-list">
              {pending.map(user => (
                <div key={user.id} className="admin-card admin-pending-card">
                  <div className="admin-pending-row">
                    <div className="admin-user-avatar">{user.username[0].toUpperCase()}</div>
                    <div className="admin-pending-info">
                      <div className="admin-pending-name">
                        <span>{user.username}</span>
                        <span className="admin-badge admin-badge--amber">oczekuje</span>
                      </div>
                      <p className="admin-pending-email">{user.email}</p>
                      <p className="admin-pending-date">Zarejestrowany {fmtDate(user.created_at)}</p>
                    </div>
                    <div className="admin-pending-actions">
                      <button onClick={() => approve.mutate(user.id)} disabled={approve.isPending} className="btn-admin-approve">
                        <CheckCircle size={14} /> Zatwierdź
                      </button>
                      <button onClick={() => reject.mutate(user.id)} disabled={reject.isPending} className="btn-admin-reject">
                        <XCircle size={14} /> Odrzuć
                      </button>
                    </div>
                  </div>
                  {activationLinks[user.id] && (
                    <div className="admin-activation-link-box">
                      <Mail size={14} className="admin-activation-icon" />
                      <div className="admin-activation-content">
                        <p className="admin-activation-label">SMTP nie skonfigurowane — skopiuj i wyślij ręcznie</p>
                        <p className="admin-activation-url">{activationLinks[user.id]}</p>
                      </div>
                      <button onClick={() => copyLink(user.id, activationLinks[user.id])} className="admin-copy-btn">
                        {copied === user.id ? <CheckCircle size={14} className="admin-copy-ok" /> : <Copy size={14} />}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── USERS ─────────────────────────────────────────────── */}
      {tab === 'users' && (
        <div className="admin-section">
          {/* Search */}
          <div className="admin-search-wrap">
            <input
              className="admin-search"
              placeholder="Szukaj użytkownika po nazwie lub emailu…"
              value={userSearch}
              onChange={e => setUserSearch(e.target.value)}
            />
          </div>

          {loadingUsers ? (
            <div className="admin-loading">Ładowanie…</div>
          ) : (
            <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Użytkownik</th>
                    <th>Email</th>
                    <th>Status</th>
                    <th>Rejestracja</th>
                    <th>Wspólne dane</th>
                    <th style={{ textAlign: 'right' }}>Akcje</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map(user => (
                    <tr key={user.id}>
                      <td>
                        <div className="admin-table-user">
                          <div className="admin-user-avatar admin-user-avatar--sm">{user.username[0].toUpperCase()}</div>
                          <span className="admin-table-username">{user.username}</span>
                          {user.is_admin && <span className="admin-badge admin-badge--blue">admin</span>}
                        </div>
                      </td>
                      <td className="admin-table-email">{user.email}</td>
                      <td>
                        {!user.is_approved
                          ? <span className="admin-badge admin-badge--amber">oczekuje</span>
                          : !user.is_active
                            ? <span className="admin-badge admin-badge--red">zablokowane</span>
                            : <span className="admin-badge admin-badge--green">aktywne</span>
                        }
                      </td>
                      <td className="admin-table-date">{fmtDate(user.created_at)}</td>
                      <td className="admin-table-link">
                        <div className="admin-link-row">
                          <select
                            value={linkTargets[user.id] ?? user.data_owner_user_id ?? ''}
                            onChange={e => setLinkTargets(p => ({ ...p, [user.id]: e.target.value }))}
                            className="admin-link-select"
                          >
                            <option value="">własne dane</option>
                            {users.filter(o => o.id !== user.id).map(o => (
                              <option key={o.id} value={o.id}>{o.username}</option>
                            ))}
                          </select>
                          <button
                            title="Połącz dane"
                            onClick={() => {
                              const t = linkTargets[user.id] ?? String(user.data_owner_user_id ?? '')
                              if (t) linkAccount.mutate({ id: user.id, ownerUserId: Number(t) })
                            }}
                            disabled={linkAccount.isPending || !(linkTargets[user.id] ?? user.data_owner_user_id)}
                            className="admin-icon-btn admin-icon-btn--blue"
                          >
                            <Link2 size={12} />
                          </button>
                          {user.data_owner_user_id && (
                            <button title="Odłącz dane" onClick={() => unlinkAccount.mutate(user.id)}
                              disabled={unlinkAccount.isPending} className="admin-icon-btn admin-icon-btn--red">
                              <Unlink size={12} />
                            </button>
                          )}
                        </div>
                        {user.data_owner_username && (
                          <p className="admin-link-owner">→ {user.data_owner_username}</p>
                        )}
                      </td>
                      <td>
                        {!user.is_admin && (
                          <div className="admin-table-actions">
                            {user.is_active
                              ? <ActionBtn onClick={() => block.mutate(user.id)} variant="red" icon={<Ban size={11} />}>Zablokuj</ActionBtn>
                              : <ActionBtn onClick={() => unblock.mutate(user.id)} variant="green" icon={<Unlock size={11} />}>Odblokuj</ActionBtn>
                            }
                            {confirmDeleteId === user.id ? (
                              <div className="admin-confirm-row">
                                <span className="admin-confirm-text">Na pewno?</span>
                                <button onClick={() => deleteUser.mutate(user.id)} disabled={deleteUser.isPending} className="admin-confirm-yes">
                                  {deleteUser.isPending ? '…' : 'Usuń'}
                                </button>
                                <button onClick={() => setConfirmDeleteId(null)} className="admin-confirm-no">Anuluj</button>
                              </div>
                            ) : (
                              <ActionBtn onClick={() => setConfirmDeleteId(user.id)} variant="red" icon={<Trash2 size={11} />}>Usuń</ActionBtn>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredUsers.length === 0 && (
                    <tr><td colSpan={6} className="admin-table-empty">Brak wyników dla „{userSearch}"</td></tr>
                  )}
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

// ── Sub-components ──────────────────────────────────────────────────────────

function StatCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: number; color: string }) {
  return (
    <div className={`admin-stat-card admin-stat-card--${color}`}>
      <div className={`admin-stat-icon admin-stat-icon--${color}`}>{icon}</div>
      <div>
        <p className="admin-stat-value">{value.toLocaleString('pl-PL')}</p>
        <p className="admin-stat-label">{label}</p>
      </div>
    </div>
  )
}

function LegendItem({ color, label, value, total }: { color: string; label: string; value: number; total: number }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0
  return (
    <div className="admin-legend-item">
      <span className={`admin-legend-dot admin-legend-dot--${color}`} />
      <span className="admin-legend-label">{label}</span>
      <span className="admin-legend-value">{value} <span className="admin-legend-pct">({pct}%)</span></span>
    </div>
  )
}

function RegistrationsChart({ data }: { data: { day: string; count: number }[] }) {
  if (data.length === 0) return <p className="admin-empty-text">Brak rejestracji w tym okresie</p>
  const max = Math.max(...data.map(d => d.count), 1)
  const last14 = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (13 - i))
    const key = d.toISOString().slice(0, 10)
    const found = data.find(r => r.day === key)
    const label = d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })
    return { key, count: found?.count ?? 0, label }
  })
  return (
    <div className="admin-reg-chart">
      {last14.map(d => (
        <div key={d.key} className="admin-reg-col" title={`${d.label}: ${d.count}`}>
          <div className="admin-reg-bar-wrap">
            <div
              className={`admin-reg-bar${d.count > 0 ? ' admin-reg-bar--active' : ''}`}
              style={{ height: `${Math.max((d.count / max) * 100, d.count > 0 ? 8 : 2)}%` }}
            />
          </div>
          <span className="admin-reg-label">{d.count > 0 ? d.count : ''}</span>
        </div>
      ))}
    </div>
  )
}

function TopUserRow({ rank, username, count, max }: { rank: number; username: string; count: number; max: number }) {
  return (
    <div className="admin-top-user-row">
      <span className="admin-top-user-rank">#{rank}</span>
      <div className="admin-user-avatar admin-user-avatar--xs">{username[0].toUpperCase()}</div>
      <span className="admin-top-user-name">{username}</span>
      <div className="admin-top-user-bar-wrap">
        <div className="admin-top-user-bar" style={{ width: `${(count / max) * 100}%` }} />
      </div>
      <span className="admin-top-user-count">{count}</span>
    </div>
  )
}

function SystemRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="admin-system-row">
      <span className="admin-system-icon">{icon}</span>
      <span className="admin-system-label">{label}</span>
      <span className="admin-system-value">{value}</span>
    </div>
  )
}

function ActionBtn({ children, onClick, variant, icon }: {
  children: string; onClick: () => void; variant: 'red' | 'green'; icon: React.ReactNode
}) {
  return (
    <button onClick={onClick} className={`btn-admin-action btn-admin-action--${variant}`}>
      {icon} {children}
    </button>
  )
}

// ── Settings panels ─────────────────────────────────────────────────────────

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

  if (isLoading) return <div className="admin-loading">Ładowanie…</div>

  const FIELDS: [keyof typeof form, string, string, string][] = [
    ['smtp_host', 'Serwer SMTP', 'text', 'smtp.gmail.com'],
    ['smtp_port', 'Port', 'number', '587'],
    ['smtp_user', 'Login / adres email', 'text', 'twoj@email.com'],
    ['smtp_password', 'Hasło aplikacji', 'password', '••••••••'],
    ['smtp_from', 'Adres nadawcy', 'email', 'travels@domena.pl'],
    ['smtp_admin_email', 'Email admina (powiadomienia)', 'email', 'admin@domena.pl'],
  ]

  return (
    <div className="admin-settings-panel">
      <div className="admin-settings-header">
        <div className="admin-settings-icon"><Mail size={16} /></div>
        <div>
          <h3 className="admin-settings-title">Konfiguracja SMTP</h3>
          <p className="admin-settings-desc">Serwer do wysyłania emaili aktywacyjnych i powiadomień.</p>
        </div>
      </div>

      <div className="admin-settings-grid">
        {FIELDS.map(([key, label, type, placeholder]) => (
          <div key={key} className="admin-field">
            <label className="admin-field-label">{label}</label>
            <input
              type={type}
              value={form[key]}
              onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
              placeholder={placeholder}
              className="admin-input"
            />
          </div>
        ))}
      </div>

      {testResult && (
        <div className={`admin-test-result${testResult.success ? ' admin-test-result--ok' : ' admin-test-result--err'}`}>
          {testResult.success
            ? <><CheckCircle size={14} /> Email testowy wysłany na {testResult.to}</>
            : <><XCircle size={14} /> {testResult.error || 'Wysyłanie nie powiodło się'}</>}
        </div>
      )}

      <div className="admin-settings-actions">
        <button onClick={() => save.mutate()} disabled={save.isPending} className="btn btn-primary">
          {save.isPending ? 'Zapisywanie…' : 'Zapisz ustawienia'}
        </button>
        <button onClick={() => { setTestResult(null); test.mutate() }} disabled={test.isPending} className="btn">
          <Send size={13} /> {test.isPending ? 'Testowanie…' : 'Wyślij testowy email'}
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

  const filteredModels = (models as Array<{ id: string; name?: string; inputModalities?: string[] }>)
    .filter(m => {
      const q = modelQuery.trim().toLowerCase()
      return !q || m.id.toLowerCase().includes(q) || (m.name ?? '').toLowerCase().includes(q)
    })

  if (isLoading) return <div className="admin-loading">Ładowanie…</div>

  return (
    <div className="admin-settings-panel">
      <div className="admin-settings-header">
        <div className="admin-settings-icon"><Bot size={16} /></div>
        <div>
          <h3 className="admin-settings-title">Konfiguracja OpenRouter AI</h3>
          <p className="admin-settings-desc">Globalny klucz API, model i temperatura dla edytora AI.</p>
        </div>
      </div>

      <div className="admin-settings-grid">
        <div className="admin-field">
          <label className="admin-field-label">Klucz API OpenRouter</label>
          <input
            type="password"
            value={form.ai_openrouter_api_key}
            onChange={e => setForm(f => ({ ...f, ai_openrouter_api_key: e.target.value }))}
            placeholder={ai?.apiKeyConfigured ? '(zapisany — wpisz aby zmienić)' : 'sk-or-v1-...'}
            className="admin-input"
          />
        </div>
        <div className="admin-field">
          <label className="admin-field-label">Temperatura (0–2)</label>
          <input
            type="number" min="0" max="2" step="0.1"
            value={form.ai_openrouter_temperature}
            onChange={e => setForm(f => ({ ...f, ai_openrouter_temperature: e.target.value }))}
            className="admin-input"
          />
        </div>
      </div>

      <div className="admin-field" style={{ marginBottom: '1rem' }}>
        <label className="admin-field-label">Model</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            value={form.ai_openrouter_model}
            onChange={e => setForm(f => ({ ...f, ai_openrouter_model: e.target.value }))}
            placeholder="np. google/gemini-2.5-flash"
            className="admin-input"
            style={{ flex: 1 }}
          />
          <button type="button" className="btn" onClick={() => refetchModels()} disabled={modelsLoading}
            style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
            <RefreshCw size={13} />
            {modelsLoading ? 'Pobieranie…' : 'Pobierz listę'}
          </button>
        </div>
      </div>

      {(models as any[]).length > 0 && (
        <div style={{ marginBottom: '1.25rem' }}>
          <input
            type="text" value={modelQuery} onChange={e => setModelQuery(e.target.value)}
            placeholder="Filtruj modele…" className="admin-input" style={{ width: '100%', marginBottom: 8 }}
          />
          <div className="admin-model-list">
            {filteredModels.slice(0, 120).map((m: any) => (
              <button key={m.id} type="button"
                onClick={() => setForm(f => ({ ...f, ai_openrouter_model: m.id }))}
                className={`admin-model-row${form.ai_openrouter_model === m.id ? ' admin-model-row--active' : ''}`}>
                <span className="admin-model-id">{m.id}</span>
                <span className="admin-model-meta">{m.name || 'OpenRouter'}{m.inputModalities?.length ? ` · ${m.inputModalities.join(', ')}` : ''}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="admin-settings-actions">
        <button onClick={() => save.mutate()} disabled={save.isPending} className="btn btn-primary">
          {save.isPending ? 'Zapisywanie…' : 'Zapisz ustawienia'}
        </button>
      </div>
    </div>
  )
}
