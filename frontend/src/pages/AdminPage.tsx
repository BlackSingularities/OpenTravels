import { useState, useEffect, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '../api/auth'
import { useAuthStore } from '../stores/authStore'
import { useNavigate } from 'react-router-dom'
import MediaManager from './admin/MediaManager'
import UserManageModal, { LinkBox, STATUS_LABEL, userStatus, fmtDateTime, type AdminUser, type LinkResult } from './admin/UserManageModal'
import { subscriptionApi } from '../api/subscription'
import { aiCreditsToUsd, usdToAiCredits } from '../utils/aiCredits'
import {
  Users, CheckCircle, XCircle, Ban, Unlock,
  Copy, Mail, AlertCircle, Send, Trash2, Bot, RefreshCw,
  Link2, Unlink, BarChart3, Globe, Camera, Plane, Car, Package,
  Database, Shield, TrendingUp, UserCheck, UserX, Clock,
  Wifi, HardDrive, Share2, Activity, ArrowRight, Images, KeyRound,
} from 'lucide-react'

type Tab = 'analytics' | 'pending' | 'users' | 'media' | 'smtp' | 'ai'

type UserInfo = AdminUser

interface Analytics {
  users: { total: number; active: number; pending: number; blocked: number; admins: number }
  funnel: { registered: number; approved: number; activated: number; active: number }
  content: { travels: number; photos: number; flights: number; car_trips: number; other_transports: number; expenses: number }
  averages: { travels_per_user: number; photos_per_user: number; flights_per_user: number }
  sharing: { tokens_total: number; tokens_active: number }
  top_users: { username: string; travel_count: number; photo_count: number }[]
  registrations_30d: { day: string; count: number }[]
  registrations_12m: { month: string; count: number }[]
  system: { db_size_bytes: number; images_size_bytes: number; db_query_ms: number }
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

function fmtMonth(s: string) {
  const [y, m] = s.split('-')
  return new Date(Number(y), Number(m) - 1).toLocaleDateString('pl-PL', { month: 'short', year: '2-digit' })
}

export default function AdminPage() {
  const { isAdmin } = useAuthStore()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('analytics')
  const [approveResults, setApproveResults] = useState<Record<number, LinkResult & { username: string }>>({})
  const [manageId, setManageId] = useState<number | null>(null)
  const [copied, setCopied] = useState<number | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [linkTargets, setLinkTargets] = useState<Record<number, string>>({})
  const [planDrafts, setPlanDrafts] = useState<Record<number, { tier: string; limit: string }>>({})
  const [userSearch, setUserSearch] = useState('')
  const [ping, setPing] = useState<number | null>(null)
  const [pingStatus, setPingStatus] = useState<'ok' | 'slow' | 'error' | 'checking'>('checking')

  useEffect(() => { if (!isAdmin) navigate('/') }, [isAdmin, navigate])

  // Live API latency
  useEffect(() => {
    let cancelled = false
    const measure = async () => {
      try {
        const t0 = performance.now()
        const r = await fetch('/api/health/ready', { cache: 'no-store' })
        const ms = Math.round(performance.now() - t0)
        if (!cancelled && r.ok) {
          setPing(ms)
          setPingStatus(ms < 150 ? 'ok' : ms < 500 ? 'slow' : 'error')
        }
      } catch {
        if (!cancelled) { setPing(null); setPingStatus('error') }
      }
    }
    measure()
    const id = setInterval(measure, 10_000)
    return () => { cancelled = true; clearInterval(id) }
  }, [])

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
    enabled: tab === 'users' || tab === 'pending',
  })
  const { data: subscriptions = [] } = useQuery<any[]>({
    queryKey: ['admin', 'subscriptions'],
    queryFn: subscriptionApi.adminUsers,
    enabled: tab === 'users',
  })
  const subscriptionByUser = Object.fromEntries(subscriptions.map(item => [item.userId, item]))

  const approve = useMutation({
    mutationFn: (id: number) => adminApi.approve(id),
    onSuccess: (data: LinkResult, id) => {
      const username = pending.find(u => u.id === id)?.username ?? ''
      setApproveResults(p => ({ ...p, [id]: { ...data, username } }))
      qc.invalidateQueries({ queryKey: ['admin'] })
    },
  })
  const reject   = useMutation({ mutationFn: (id: number) => adminApi.reject(id),   onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }) })
  const block    = useMutation({ mutationFn: (id: number) => adminApi.block(id),    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }) })
  const unblock  = useMutation({ mutationFn: (id: number) => adminApi.unblock(id),  onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }) })
  const deleteUser = useMutation({
    mutationFn: (id: number) => adminApi.deleteUser(id),
    onSuccess: () => { setConfirmDeleteId(null); qc.invalidateQueries({ queryKey: ['admin'] }) },
  })
  const linkAccount = useMutation({
    mutationFn: ({ id, ownerUserId }: { id: number; ownerUserId: number }) => adminApi.linkAccount(id, ownerUserId),
    onSuccess: (_, vars) => { setLinkTargets(p => { const n = { ...p }; delete n[vars.id]; return n }); qc.invalidateQueries({ queryKey: ['admin', 'users'] }) },
  })
  const unlinkAccount = useMutation({
    mutationFn: (id: number) => adminApi.unlinkAccount(id),
    onSuccess: (_, id) => { setLinkTargets(p => { const n = { ...p }; delete n[id]; return n }); qc.invalidateQueries({ queryKey: ['admin', 'users'] }) },
  })
  const updatePlan = useMutation({
    mutationFn: ({ id, tier, limit }: { id: number; tier: string; limit: string }) =>
      subscriptionApi.updateUser(id, tier, limit === '' ? null : aiCreditsToUsd(Number(limit))),
    onSuccess: (_, vars) => {
      setPlanDrafts(p => { const next = { ...p }; delete next[vars.id]; return next })
      qc.invalidateQueries({ queryKey: ['admin', 'subscriptions'] })
    },
  })

  const copyLink = (id: number, link: string) => {
    navigator.clipboard.writeText(link).catch(() => window.prompt('Skopiuj link:', link))
    setCopied(id)
    setTimeout(() => setCopied(null), 2000)
  }

  const filteredUsers = users.filter(u =>
    !userSearch || u.username.toLowerCase().includes(userSearch.toLowerCase()) || u.email.toLowerCase().includes(userSearch.toLowerCase())
  )

  const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
    { id: 'analytics', label: 'Analityka', icon: BarChart3 },
    { id: 'pending',   label: 'Oczekujące', icon: AlertCircle },
    { id: 'users',     label: 'Użytkownicy', icon: Users },
    { id: 'media',     label: 'Media', icon: Images },
    { id: 'smtp',      label: 'SMTP', icon: Mail },
    { id: 'ai',        label: 'AI', icon: Bot },
  ]

  return (
    <div className="admin-page">
      {/* Tab bar */}
      <div className="admin-topbar">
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

        {/* Live ping pill */}
        <div className={`admin-ping admin-ping--${pingStatus}`}>
          <span className="admin-ping-dot" />
          {pingStatus === 'checking' ? 'Sprawdzam…'
            : pingStatus === 'error' ? 'API niedostępne'
            : `API ${ping} ms`}
        </div>
      </div>

      {/* ── ANALYTICS ─────────────────────────────────────────── */}
      {tab === 'analytics' && (
        <div className="admin-analytics">
          {loadingAnalytics ? (
            <div className="admin-loading">Ładowanie analityki…</div>
          ) : analytics ? (
            <>
              {/* ── ROW 1: user stat cards ── */}
              <div className="admin-row">
                <StatCard icon={<Users size={17} />}     label="Wszyscy"        value={analytics.users.total}   color="blue" />
                <StatCard icon={<UserCheck size={17} />} label="Aktywni"         value={analytics.users.active}  color="green" />
                <StatCard icon={<Clock size={17} />}     label="Oczekujący"      value={analytics.users.pending} color="amber" />
                <StatCard icon={<UserX size={17} />}     label="Zablokowani"     value={analytics.users.blocked} color="red" />
                <StatCard icon={<Shield size={17} />}    label="Administratorzy" value={analytics.users.admins}  color="purple" />
                <StatCard icon={<Share2 size={17} />}    label="Aktywne linki"   value={analytics.sharing.tokens_active} color="cyan" />
              </div>

              {/* ── ROW 2: funnel + status bar ── */}
              <div className="admin-row admin-row--2col">
                {/* Activation funnel */}
                <div className="admin-card">
                  <p className="admin-card-title"><Activity size={13} /> Lejek aktywacji</p>
                  <FunnelChart funnel={analytics.funnel} />
                </div>

                {/* Status distribution */}
                <div className="admin-card">
                  <p className="admin-card-title"><Users size={13} /> Rozkład statusów</p>
                  {analytics.users.total > 0 ? (
                    <>
                      <div className="admin-status-bar">
                        {analytics.users.active > 0 && <div className="admin-status-bar-seg admin-status-bar-seg--green" style={{ flex: analytics.users.active }} />}
                        {analytics.users.pending > 0 && <div className="admin-status-bar-seg admin-status-bar-seg--amber" style={{ flex: analytics.users.pending }} />}
                        {analytics.users.blocked > 0 && <div className="admin-status-bar-seg admin-status-bar-seg--red" style={{ flex: analytics.users.blocked }} />}
                      </div>
                      <div className="admin-status-legend">
                        <LegendItem color="green" label="Aktywni"    value={analytics.users.active}  total={analytics.users.total} />
                        <LegendItem color="amber" label="Oczekujący" value={analytics.users.pending} total={analytics.users.total} />
                        <LegendItem color="red"   label="Zabl."      value={analytics.users.blocked} total={analytics.users.total} />
                      </div>
                      <div className="admin-avg-row">
                        <AvgBadge label="śr. podróży / user" value={analytics.averages.travels_per_user} />
                        <AvgBadge label="śr. zdjęć / user"   value={analytics.averages.photos_per_user} />
                        <AvgBadge label="śr. lotów / user"   value={analytics.averages.flights_per_user} />
                      </div>
                    </>
                  ) : <p className="admin-empty-text">Brak użytkowników</p>}
                </div>
              </div>

              {/* ── ROW 3: content stat cards ── */}
              <p className="admin-section-label"><Globe size={13} /> Treści</p>
              <div className="admin-row">
                <StatCard icon={<Globe size={17} />}   label="Podróże"         value={analytics.content.travels}         color="blue" />
                <StatCard icon={<Camera size={17} />}  label="Zdjęcia"          value={analytics.content.photos}          color="purple" />
                <StatCard icon={<Plane size={17} />}   label="Loty"             value={analytics.content.flights}         color="cyan" />
                <StatCard icon={<Car size={17} />}     label="Wycieczki autem"  value={analytics.content.car_trips}       color="green" />
                <StatCard icon={<Package size={17} />} label="Wydatki"          value={analytics.content.expenses}        color="amber" />
              </div>

              {/* ── ROW 4: content breakdown bars ── */}
              <div className="admin-card" style={{ marginTop: '0.5rem' }}>
                <p className="admin-card-title"><BarChart3 size={13} /> Rozkład treści (% całości)</p>
                <ContentBreakdown content={analytics.content} />
              </div>

              {/* ── ROW 5: charts ── */}
              <div className="admin-row admin-row--2col" style={{ marginTop: '0.75rem' }}>
                <div className="admin-card">
                  <div className="admin-card-title-row">
                    <p className="admin-card-title"><TrendingUp size={13} /> Rejestracje (30 dni)</p>
                  </div>
                  <BarChart data={analytics.registrations_30d} labelKey="day" countKey="count"
                    formatLabel={s => s.slice(5).replace('-', '.')} />
                </div>
                <div className="admin-card">
                  <p className="admin-card-title"><TrendingUp size={13} /> Rejestracje (12 miesięcy)</p>
                  <BarChart data={analytics.registrations_12m} labelKey="month" countKey="count"
                    formatLabel={fmtMonth} wide />
                </div>
              </div>

              {/* ── ROW 6: top users + system ── */}
              <div className="admin-row admin-row--2col" style={{ marginTop: '0.75rem' }}>
                <div className="admin-card">
                  <p className="admin-card-title"><Users size={13} /> Top użytkownicy (podróże + zdjęcia)</p>
                  {analytics.top_users.filter(u => u.travel_count > 0 || u.photo_count > 0).length === 0
                    ? <p className="admin-empty-text">Brak danych</p>
                    : <TopUsersTable users={analytics.top_users} />}
                </div>

                <div className="admin-card">
                  <p className="admin-card-title"><Database size={13} /> System</p>
                  <div className="admin-system-info">
                    <SystemRow icon={<Database size={13} />}   label="Baza SQLite"      value={fmtBytes(analytics.system.db_size_bytes)} />
                    <SystemRow icon={<HardDrive size={13} />}  label="Obrazy na dysku"  value={fmtBytes(analytics.system.images_size_bytes)} />
                    <SystemRow icon={<Activity size={13} />}   label="Czas zapytania DB" value={`${analytics.system.db_query_ms} ms`} />
                    <SystemRow icon={<Wifi size={13} />}       label="Latencja API"      value={ping !== null ? `${ping} ms` : '—'} highlight={pingStatus} />
                    <SystemRow icon={<Share2 size={13} />}     label="Linki udostępniania" value={`${analytics.sharing.tokens_active} / ${analytics.sharing.tokens_total}`} />
                    <SystemRow icon={<Users size={13} />}      label="Łącznie użytkowników" value={String(analytics.users.total)} />
                  </div>
                  {/* Storage bar */}
                  {(analytics.system.db_size_bytes + analytics.system.images_size_bytes) > 0 && (
                    <div style={{ marginTop: '1rem' }}>
                      <p className="admin-card-title" style={{ marginBottom: '0.4rem' }}><HardDrive size={13} /> Zajętość dysku</p>
                      <StorageBar db={analytics.system.db_size_bytes} images={analytics.system.images_size_bytes} />
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* ── PENDING ───────────────────────────────────────────── */}
      {tab === 'pending' && (
        <div className="admin-section">
          {Object.entries(approveResults).length > 0 && (
            <div className="admin-pending-list" style={{ marginBottom: '1rem' }}>
              {Object.entries(approveResults).map(([id, r]) => (
                <div key={id} className="admin-card admin-pending-card">
                  <div className="admin-pending-row">
                    <div className="admin-user-avatar">{(r.username[0] ?? '?').toUpperCase()}</div>
                    <div className="admin-pending-info">
                      <div className="admin-pending-name">
                        <span>{r.username}</span>
                        <span className="admin-badge admin-badge--blue">zatwierdzone — czeka na aktywację</span>
                      </div>
                    </div>
                    <div className="admin-pending-actions">
                      <button className="btn" onClick={() => setManageId(Number(id))}>Zarządzaj</button>
                      <button className="admin-icon-btn admin-icon-btn--red" title="Ukryj"
                        onClick={() => setApproveResults(p => { const n = { ...p }; delete n[Number(id)]; return n })}>
                        <XCircle size={12} />
                      </button>
                    </div>
                  </div>
                  {r.activation_link && (
                    <LinkBox label="Link aktywacyjny" link={r.activation_link}
                      mail={{ sent: r.email_sent, error: r.email_error }} />
                  )}
                </div>
              ))}
            </div>
          )}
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
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── USERS ─────────────────────────────────────────────── */}
      {tab === 'users' && (
        <div className="admin-section">
          <div className="admin-search-wrap">
            <input className="admin-search" placeholder="Szukaj po nazwie lub emailu…"
              value={userSearch} onChange={e => setUserSearch(e.target.value)} />
          </div>
          {loadingUsers ? (
            <div className="admin-loading">Ładowanie…</div>
          ) : (
            <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Użytkownik</th><th>Email</th><th>Status</th>
                    <th>Rejestracja</th><th>Plan / AI</th><th>Wspólne dane</th><th style={{ textAlign: 'right' }}>Akcje</th>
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
                        {(() => { const s = STATUS_LABEL[userStatus(user)]; return <span className={`admin-badge admin-badge--${s.tone}`}>{s.label}</span> })()}
                        {user.activation_link && (
                          <button className="admin-inline-link" title="Kopiuj link aktywacyjny"
                            onClick={() => copyLink(user.id, user.activation_link!)}>
                            {copied === user.id ? <><CheckCircle size={11} /> skopiowano</> : <><Copy size={11} /> link aktywacyjny</>}
                          </button>
                        )}
                        {user.reset_link && (
                          <button className="admin-inline-link" title="Kopiuj link do zmiany hasła"
                            onClick={() => copyLink(-user.id, user.reset_link!)}>
                            {copied === -user.id ? <><CheckCircle size={11} /> skopiowano</> : <><Copy size={11} /> link resetu hasła</>}
                          </button>
                        )}
                      </td>
                      <td className="admin-table-date">
                        {fmtDate(user.created_at)}
                        {user.last_login_at && <span className="admin-table-sub" title="Ostatnie logowanie">log. {fmtDateTime(user.last_login_at)}</span>}
                      </td>
                      <td>
                        {(() => {
                          const current = subscriptionByUser[user.id]
                          const draft = planDrafts[user.id] ?? {
                            tier: current?.isAdmin ? 'premium_max' : current?.tier ?? 'free',
                            limit: current?.ai.limitUsd == null ? '' : String(usdToAiCredits(current.ai.limitUsd)),
                          }
                          return <div className="admin-link-row" style={{ minWidth: 220 }}>
                            <select className="admin-link-select" value={draft.tier} disabled={user.is_admin} onChange={e => setPlanDrafts(p => ({ ...p, [user.id]: { ...draft, tier: e.target.value } }))}>
                              <option value="free">Free</option>
                              <option value="premium">24,99 / 300 kredytów</option>
                              <option value="premium_plus">40,99 / 500 kredytów</option>
                              <option value="premium_max">99,99 / 1500 kredytów</option>
                            </select>
                            <input className="admin-link-select" style={{ width: 94 }} type="number" min="0" step="10" title="Własny limit kredytów AI" placeholder="kredyty" value={draft.limit} disabled={user.is_admin} onChange={e => setPlanDrafts(p => ({ ...p, [user.id]: { ...draft, limit: e.target.value } }))} />
                            {!user.is_admin && <button className="admin-icon-btn admin-icon-btn--blue" title="Zapisz plan" onClick={() => updatePlan.mutate({ id: user.id, ...draft })}><CheckCircle size={12} /></button>}
                          </div>
                        })()}
                      </td>
                      <td className="admin-table-link">
                        <div className="admin-link-row">
                          <select value={linkTargets[user.id] ?? user.data_owner_user_id ?? ''}
                            onChange={e => setLinkTargets(p => ({ ...p, [user.id]: e.target.value }))}
                            className="admin-link-select">
                            <option value="">własne dane</option>
                            {users.filter(o => o.id !== user.id).map(o => (
                              <option key={o.id} value={o.id}>{o.username}</option>
                            ))}
                          </select>
                          <button title="Połącz"
                            onClick={() => { const t = linkTargets[user.id] ?? String(user.data_owner_user_id ?? ''); if (t) linkAccount.mutate({ id: user.id, ownerUserId: Number(t) }) }}
                            disabled={linkAccount.isPending || !(linkTargets[user.id] ?? user.data_owner_user_id)}
                            className="admin-icon-btn admin-icon-btn--blue"><Link2 size={12} /></button>
                          {user.data_owner_user_id && (
                            <button title="Odłącz" onClick={() => unlinkAccount.mutate(user.id)}
                              disabled={unlinkAccount.isPending} className="admin-icon-btn admin-icon-btn--red"><Unlink size={12} /></button>
                          )}
                        </div>
                        {user.data_owner_username && <p className="admin-link-owner">→ {user.data_owner_username}</p>}
                      </td>
                      <td>
                        <div className="admin-table-actions">
                          <button className="btn-admin-action btn-admin-action--blue" onClick={() => setManageId(user.id)}>
                            <KeyRound size={11} /> Zarządzaj
                          </button>
                        </div>
                        {!user.is_admin && userStatus(user) !== 'awaiting_activation' && (
                          <div className="admin-table-actions">
                            {user.is_active
                              ? <ActionBtn onClick={() => block.mutate(user.id)} variant="red" icon={<Ban size={11} />}>Zablokuj</ActionBtn>
                              : <ActionBtn onClick={() => unblock.mutate(user.id)} variant="green" icon={<Unlock size={11} />}>Odblokuj</ActionBtn>}
                            {confirmDeleteId === user.id ? (
                              <div className="admin-confirm-row">
                                <span className="admin-confirm-text">Na pewno?</span>
                                <button onClick={() => deleteUser.mutate(user.id)} disabled={deleteUser.isPending} className="admin-confirm-yes">{deleteUser.isPending ? '…' : 'Usuń'}</button>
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
                    <tr><td colSpan={7} className="admin-table-empty">Brak wyników dla „{userSearch}"</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {manageId !== null && (() => {
        const managed = users.find(u => u.id === manageId)
        return managed ? <UserManageModal key={managed.id} user={managed} onClose={() => setManageId(null)} /> : null
      })()}

      {tab === 'media' && <MediaManager />}
      {tab === 'smtp' && <SmtpSettings />}
      {tab === 'ai' && <AiSettings />}
    </div>
  )
}

// ── Analytics sub-components ────────────────────────────────────────────────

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

function AvgBadge({ label, value }: { label: string; value: number }) {
  return (
    <div className="admin-avg-badge">
      <span className="admin-avg-value">{value}</span>
      <span className="admin-avg-label">{label}</span>
    </div>
  )
}

function FunnelChart({ funnel }: { funnel: Analytics['funnel'] }) {
  const steps = [
    { label: 'Zarejestrowanych', value: funnel.registered, color: 'blue' },
    { label: 'Zatwierdzonych',   value: funnel.approved,   color: 'cyan' },
    { label: 'Aktywowanych',     value: funnel.activated,  color: 'purple' },
    { label: 'Aktywnych',        value: funnel.active,     color: 'green' },
  ]
  const max = Math.max(funnel.registered, 1)
  return (
    <div className="admin-funnel">
      {steps.map((s, i) => (
        <div key={s.label} className="admin-funnel-row">
          <div className="admin-funnel-meta">
            <span className="admin-funnel-label">{s.label}</span>
            <span className="admin-funnel-value">{s.value}</span>
          </div>
          <div className="admin-funnel-bar-wrap">
            <div className={`admin-funnel-bar admin-funnel-bar--${s.color}`}
              style={{ width: `${(s.value / max) * 100}%` }} />
          </div>
          {i < steps.length - 1 && funnel.registered > 0 && (
            <div className="admin-funnel-arrow">
              <ArrowRight size={11} />
              <span>{Math.round((steps[i + 1].value / Math.max(s.value, 1)) * 100)}%</span>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function ContentBreakdown({ content }: { content: Analytics['content'] }) {
  const items = [
    { label: 'Podróże',         value: content.travels,         color: '#3b82f6' },
    { label: 'Zdjęcia',          value: content.photos,          color: '#8b5cf6' },
    { label: 'Loty',             value: content.flights,         color: '#06b6d4' },
    { label: 'Wycieczki autem',  value: content.car_trips,       color: '#10b981' },
    { label: 'Wydatki',          value: content.expenses,        color: '#f59e0b' },
    { label: 'Inne transport.',  value: content.other_transports, color: '#ec4899' },
  ]
  const total = items.reduce((s, i) => s + i.value, 0) || 1
  return (
    <div className="admin-content-breakdown">
      {/* Stacked bar */}
      <div className="admin-stacked-bar">
        {items.filter(i => i.value > 0).map(i => (
          <div key={i.label} className="admin-stacked-seg"
            style={{ flex: i.value, background: i.color }}
            title={`${i.label}: ${i.value}`} />
        ))}
      </div>
      {/* Legend rows */}
      <div className="admin-breakdown-grid">
        {items.map(i => (
          <div key={i.label} className="admin-breakdown-row">
            <span className="admin-breakdown-dot" style={{ background: i.color }} />
            <span className="admin-breakdown-label">{i.label}</span>
            <div className="admin-breakdown-bar-wrap">
              <div className="admin-breakdown-bar" style={{ width: `${(i.value / total) * 100}%`, background: i.color }} />
            </div>
            <span className="admin-breakdown-count">{i.value.toLocaleString('pl-PL')}</span>
            <span className="admin-breakdown-pct">{Math.round((i.value / total) * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function BarChart({ data, labelKey, countKey, formatLabel, wide }: {
  data: Record<string, any>[]
  labelKey: string
  countKey: string
  formatLabel: (s: string) => string
  wide?: boolean
}) {
  const tooltipRef = useRef<HTMLDivElement>(null)
  if (data.length === 0) return <p className="admin-empty-text">Brak danych w tym okresie</p>
  const max = Math.max(...data.map(d => d[countKey]), 1)
  const total = data.reduce((s, d) => s + d[countKey], 0)

  return (
    <div>
      <div className={`admin-bar-chart${wide ? ' admin-bar-chart--wide' : ''}`}>
        {data.map(d => (
          <div key={d[labelKey]} className="admin-bar-col"
            onMouseEnter={e => {
              const tip = tooltipRef.current
              if (!tip) return
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
              const parent = (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect()
              tip.style.left = `${rect.left - parent.left + rect.width / 2}px`
              tip.style.opacity = '1'
              tip.textContent = `${formatLabel(d[labelKey])}: ${d[countKey]}`
            }}
            onMouseLeave={() => { if (tooltipRef.current) tooltipRef.current.style.opacity = '0' }}
          >
            <div className="admin-bar-wrap">
              <div className={`admin-bar${d[countKey] > 0 ? ' admin-bar--active' : ''}`}
                style={{ height: `${Math.max((d[countKey] / max) * 100, d[countKey] > 0 ? 10 : 2)}%` }} />
            </div>
            {!wide && <span className="admin-bar-label">{d[countKey] > 0 ? d[countKey] : ''}</span>}
          </div>
        ))}
        <div ref={tooltipRef} className="admin-bar-tooltip" style={{ opacity: 0 }} />
      </div>
      <p className="admin-chart-total">Łącznie: {total} rejestracji</p>
    </div>
  )
}

function TopUsersTable({ users }: { users: Analytics['top_users'] }) {
  const maxTravels = Math.max(...users.map(u => u.travel_count), 1)
  return (
    <div className="admin-top-users">
      {users.filter(u => u.travel_count > 0 || u.photo_count > 0).slice(0, 8).map((u, i) => (
        <div key={u.username} className="admin-top-user-row">
          <span className="admin-top-user-rank">#{i + 1}</span>
          <div className="admin-user-avatar admin-user-avatar--xs">{u.username[0].toUpperCase()}</div>
          <span className="admin-top-user-name">{u.username}</span>
          <div className="admin-top-user-bar-wrap">
            <div className="admin-top-user-bar" style={{ width: `${(u.travel_count / maxTravels) * 100}%` }} />
          </div>
          <span className="admin-top-user-count">{u.travel_count}</span>
          <span className="admin-top-user-photos">
            <Camera size={10} /> {u.photo_count}
          </span>
        </div>
      ))}
    </div>
  )
}

function SystemRow({ icon, label, value, highlight }: { icon: React.ReactNode; label: string; value: string; highlight?: string }) {
  return (
    <div className="admin-system-row">
      <span className="admin-system-icon">{icon}</span>
      <span className="admin-system-label">{label}</span>
      <span className={`admin-system-value${highlight ? ` admin-system-value--${highlight}` : ''}`}>{value}</span>
    </div>
  )
}

function StorageBar({ db, images }: { db: number; images: number }) {
  const total = db + images || 1
  return (
    <div>
      <div className="admin-stacked-bar" style={{ height: 10 }}>
        <div className="admin-stacked-seg" style={{ flex: db, background: '#3b82f6' }} title={`DB: ${fmtBytes(db)}`} />
        <div className="admin-stacked-seg" style={{ flex: images, background: '#8b5cf6' }} title={`Obrazy: ${fmtBytes(images)}`} />
      </div>
      <div style={{ display: 'flex', gap: '1rem', marginTop: '0.4rem' }}>
        <StorageLegend color="#3b82f6" label="SQLite" value={fmtBytes(db)} pct={Math.round((db / total) * 100)} />
        <StorageLegend color="#8b5cf6" label="Obrazy" value={fmtBytes(images)} pct={Math.round((images / total) * 100)} />
      </div>
    </div>
  )
}

function StorageLegend({ color, label, value, pct }: { color: string; label: string; value: string; pct: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0 }} />
      {label}: <strong style={{ color: 'var(--text-primary)' }}>{value}</strong>
      <span style={{ color: 'var(--text-muted)' }}>({pct}%)</span>
    </div>
  )
}

function ActionBtn({ children, onClick, variant, icon }: { children: string; onClick: () => void; variant: 'red' | 'green'; icon: React.ReactNode }) {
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
  const { data: smtp, isLoading } = useQuery({ queryKey: ['admin', 'smtp'], queryFn: adminApi.getSmtp })
  const [form, setForm] = useState({ smtp_host: '', smtp_port: '587', smtp_user: '', smtp_password: '', smtp_from: '', smtp_admin_email: '' })

  if (smtp && form.smtp_host === '' && smtp.smtp_host) {
    setForm({ smtp_host: smtp.smtp_host || '', smtp_port: smtp.smtp_port || '587', smtp_user: smtp.smtp_user || '',
      smtp_password: smtp.smtp_password === '***' ? '' : (smtp.smtp_password || ''),
      smtp_from: smtp.smtp_from || '', smtp_admin_email: smtp.smtp_admin_email || '' })
  }

  const save = useMutation({ mutationFn: () => adminApi.saveSmtp({ ...form, smtp_port: parseInt(form.smtp_port) }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'smtp'] }) })
  const test = useMutation({ mutationFn: adminApi.testSmtp, onSuccess: d => setTestResult(d), onError: (e: any) => setTestResult({ success: false, error: e.message }) })

  if (isLoading) return <div className="admin-loading">Ładowanie…</div>

  const FIELDS: [keyof typeof form, string, string, string][] = [
    ['smtp_host', 'Serwer SMTP', 'text', 'smtp.gmail.com'],
    ['smtp_port', 'Port', 'number', '587'],
    ['smtp_user', 'Login / adres email', 'text', 'twoj@email.com'],
    ['smtp_password', 'Hasło aplikacji', 'password', '••••••••'],
    ['smtp_from', 'Adres nadawcy', 'email', 'travels@domena.pl'],
    ['smtp_admin_email', 'Email admina', 'email', 'admin@domena.pl'],
  ]

  return (
    <div className="admin-settings-panel">
      <div className="admin-settings-header">
        <div className="admin-settings-icon"><Mail size={16} /></div>
        <div><h3 className="admin-settings-title">Konfiguracja SMTP</h3>
          <p className="admin-settings-desc">Serwer do wysyłania emaili aktywacyjnych i powiadomień.</p></div>
      </div>
      <div className="admin-settings-grid">
        {FIELDS.map(([key, label, type, placeholder]) => (
          <div key={key} className="admin-field">
            <label className="admin-field-label">{label}</label>
            <input type={type} value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder} className="admin-input" />
          </div>
        ))}
      </div>
      {testResult && (
        <div className={`admin-test-result${testResult.success ? ' admin-test-result--ok' : ' admin-test-result--err'}`}>
          {testResult.success ? <><CheckCircle size={14} /> Email wysłany na {testResult.to}</> : <><XCircle size={14} /> {testResult.error || 'Błąd wysyłania'}</>}
        </div>
      )}
      <div className="admin-settings-actions">
        <button onClick={() => save.mutate()} disabled={save.isPending} className="btn btn-primary">{save.isPending ? 'Zapisywanie…' : 'Zapisz'}</button>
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
  const [form, setForm] = useState({ ai_openrouter_api_key: '', ai_openrouter_model: '', ai_openrouter_temperature: '0.2' })
  const { data: ai, isLoading } = useQuery({ queryKey: ['admin', 'ai'], queryFn: adminApi.getAi })
  const { data: models = [], isFetching: modelsLoading, refetch: refetchModels } = useQuery({ queryKey: ['admin', 'ai-models'], queryFn: adminApi.aiModels, enabled: false })

  if (ai && form.ai_openrouter_model === '' && (ai.ai_openrouter_model || ai.ai_openrouter_api_key)) {
    setForm({ ai_openrouter_api_key: ai.ai_openrouter_api_key === '***' ? '' : (ai.ai_openrouter_api_key || ''),
      ai_openrouter_model: ai.ai_openrouter_model || '', ai_openrouter_temperature: String(ai.ai_openrouter_temperature ?? '0.2') })
  }

  const save = useMutation({
    mutationFn: () => adminApi.saveAi({ ...form, ai_openrouter_api_key: form.ai_openrouter_api_key.trim() || (ai?.apiKeyConfigured ? '***' : ''), ai_openrouter_temperature: parseFloat(form.ai_openrouter_temperature) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'ai'] }),
  })

  const filteredModels = (models as Array<{ id: string; name?: string; inputModalities?: string[] }>)
    .filter(m => { const q = modelQuery.trim().toLowerCase(); return !q || m.id.toLowerCase().includes(q) || (m.name ?? '').toLowerCase().includes(q) })

  if (isLoading) return <div className="admin-loading">Ładowanie…</div>

  return (
    <div className="admin-settings-panel">
      <div className="admin-settings-header">
        <div className="admin-settings-icon"><Bot size={16} /></div>
        <div><h3 className="admin-settings-title">Konfiguracja OpenRouter AI</h3>
          <p className="admin-settings-desc">Globalny klucz API, model i temperatura dla edytora AI.</p></div>
      </div>
      <div className="admin-settings-grid">
        <div className="admin-field">
          <label className="admin-field-label">Klucz API OpenRouter</label>
          <input type="password" value={form.ai_openrouter_api_key} onChange={e => setForm(f => ({ ...f, ai_openrouter_api_key: e.target.value }))}
            placeholder={ai?.apiKeyConfigured ? '(zapisany — wpisz aby zmienić)' : 'sk-or-v1-...'} className="admin-input" />
        </div>
        <div className="admin-field">
          <label className="admin-field-label">Temperatura (0–2)</label>
          <input type="number" min="0" max="2" step="0.1" value={form.ai_openrouter_temperature}
            onChange={e => setForm(f => ({ ...f, ai_openrouter_temperature: e.target.value }))} className="admin-input" />
        </div>
      </div>
      <div className="admin-field" style={{ marginBottom: '1rem' }}>
        <label className="admin-field-label">Model</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input type="text" value={form.ai_openrouter_model} onChange={e => setForm(f => ({ ...f, ai_openrouter_model: e.target.value }))}
            placeholder="np. google/gemini-2.5-flash" className="admin-input" style={{ flex: 1 }} />
          <button className="btn" onClick={() => refetchModels()} disabled={modelsLoading} style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
            <RefreshCw size={13} /> {modelsLoading ? 'Pobieranie…' : 'Pobierz listę'}
          </button>
        </div>
      </div>
      {(models as any[]).length > 0 && (
        <div style={{ marginBottom: '1.25rem' }}>
          <input type="text" value={modelQuery} onChange={e => setModelQuery(e.target.value)} placeholder="Filtruj modele…" className="admin-input" style={{ width: '100%', marginBottom: 8 }} />
          <div className="admin-model-list">
            {filteredModels.slice(0, 120).map((m: any) => (
              <button key={m.id} type="button" onClick={() => setForm(f => ({ ...f, ai_openrouter_model: m.id }))}
                className={`admin-model-row${form.ai_openrouter_model === m.id ? ' admin-model-row--active' : ''}`}>
                <span className="admin-model-id">{m.id}</span>
                <span className="admin-model-meta">{m.name || 'OpenRouter'}{m.inputModalities?.length ? ` · ${m.inputModalities.join(', ')}` : ''}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="admin-settings-actions">
        <button onClick={() => save.mutate()} disabled={save.isPending} className="btn btn-primary">{save.isPending ? 'Zapisywanie…' : 'Zapisz ustawienia'}</button>
      </div>
    </div>
  )
}
